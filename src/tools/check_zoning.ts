import type { CheckZoningInput, CheckZoningOutput } from '../schemas.js';
import { resolveLocation } from '../prefecture/location-normalizer.js';
import { getLoader } from '../data-loaders/index.js';
import { filterByCity } from '../data/loader.js';
import { auditZoningCompliance } from '../analysis/zoning_compliance.js';
import { ATTRIBUTION } from '../data/attribution.js';

export async function checkZoning(input: CheckZoningInput): Promise<CheckZoningOutput> {
  const loc = resolveLocation(input.prefecture, input.city);
  const { prefKey, prefDisplay } = loc;
  const resolvedCity = loc.area || input.city;
  const loader = getLoader(prefKey);

  const allZoning = loader.getZoning();
  let records = filterByCity(allZoning, resolvedCity);
  if (input.district) {
    records = records.filter((r) => r.district.includes(input.district!));
  }

  const zoneDistribution: Record<string, number> = {};
  for (const r of records) {
    zoneDistribution[r.zone_type] = (zoneDistribution[r.zone_type] ?? 0) + 1;
  }

  const topEntry = Object.entries(zoneDistribution).sort(([, a], [, b]) => b - a)[0];
  const primaryRecord = records[0];
  const primaryZoneType = topEntry?.[0] ?? primaryRecord?.zone_type ?? '第一種中高層住居専用地域';
  const legalMaxCoverageRatio = primaryRecord?.coverage_ratio ?? 60;
  const legalMaxFloorAreaRatio = primaryRecord?.floor_area_ratio ?? 200;
  const legalHeightLimit = primaryRecord?.height_limit ?? null;

  let complianceAudit: CheckZoningOutput['complianceAudit'];
  if (input.siteAreaSqm !== undefined && input.proposedTotalFloorAreaSqm !== undefined) {
    const audit = await auditZoningCompliance({
      prefecture: prefDisplay,
      city: resolvedCity,
      address: input.district,
      proposedUse: input.proposedUse ?? 'residential',
      proposedHeightM: input.proposedHeightM ?? 12,
      proposedFloors: input.proposedFloors ?? 3,
      proposedBuildingAreaSqm:
        input.proposedBuildingAreaSqm ?? Math.round(input.siteAreaSqm * 0.5),
      proposedTotalFloorAreaSqm: input.proposedTotalFloorAreaSqm,
      siteAreaSqm: input.siteAreaSqm,
      frontRoadWidthM: input.frontRoadWidthM ?? 6,
    });
    complianceAudit = {
      isFullyCompliant: audit.isFullyCompliant,
      useCompliant: audit.useCompliant,
      coverageRatioCompliant: audit.coverageRatioCompliant,
      floorAreaRatioCompliant: audit.floorAreaRatioCompliant,
      slantLineCompliant: audit.slantLineCompliant,
      heightLimitCompliant: audit.heightLimitCompliant,
      proposedCoverageRatio: audit.proposedCoverageRatio,
      proposedFloorAreaRatio: audit.proposedFloorAreaRatio,
      complianceSummaryJa: audit.complianceSummaryJa,
      optimizationTipsJa: audit.optimizationTipsJa,
    };
  }

  const coveredCities = [...new Set(allZoning.map((r) => r.city))].slice(0, 5);
  const summary = complianceAudit
    ? `${prefDisplay} ${resolvedCity}: 主な用途地域「${primaryZoneType}」(建蔽率${legalMaxCoverageRatio}%/容積率${legalMaxFloorAreaRatio}%) — ${complianceAudit.isFullyCompliant ? '建築計画適合' : '要修正'}${records.length === 0 ? '（※対象地区データ未収録のため住居系標準基準で試算）' : ''}`
    : records.length > 0
      ? `${prefDisplay} ${resolvedCity}: ${records.length}地区の用途地域データ（最多: ${primaryZoneType}、建蔽率${legalMaxCoverageRatio}%/容積率${legalMaxFloorAreaRatio}%）。`
      : `${prefDisplay} ${resolvedCity}: 用途地域データ未収録（参考標準値: ${primaryZoneType} 建蔽率${legalMaxCoverageRatio}%/容積率${legalMaxFloorAreaRatio}%。収録例: ${coveredCities.join('・')}）。`;

  return {
    prefecture: prefDisplay,
    city: resolvedCity,
    records: records.map((r) => ({
      city: r.city,
      district: r.district,
      zone_type: r.zone_type,
      coverage_ratio: r.coverage_ratio,
      floor_area_ratio: r.floor_area_ratio,
      height_limit: r.height_limit,
    })),
    zoneDistribution,
    primaryZoneType,
    legalMaxCoverageRatio,
    legalMaxFloorAreaRatio,
    legalHeightLimit,
    ...(complianceAudit ? { complianceAudit } : {}),
    summary,
    attribution: ATTRIBUTION,
  };
}
