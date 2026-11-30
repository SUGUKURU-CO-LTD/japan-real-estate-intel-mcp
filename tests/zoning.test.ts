import { describe, it, expect } from 'vitest';
import { getLoader } from '../src/data-loaders/index.js';
import { CheckZoningInput } from '../src/schemas.js';
import { checkZoning } from '../src/tools/check_zoning.js';
import { auditZoningCompliance } from '../src/analysis/zoning_compliance.js';

describe('ZoningRecord loader', () => {
  it('loads zoning data for aichi', () => {
    const loader = getLoader('aichi');
    const records = loader.getZoning();
    expect(records.length).toBeGreaterThan(0);
  });

  it('each record has required fields', () => {
    const loader = getLoader('aichi');
    for (const r of loader.getZoning()) {
      expect(r.city).toBeTruthy();
      expect(r.district).toBeTruthy();
      expect(r.zone_type).toBeTruthy();
      expect(typeof r.coverage_ratio).toBe('number');
      expect(typeof r.floor_area_ratio).toBe('number');
    }
  });

  it('all 10 prefectures have zoning data', () => {
    for (const pref of [
      'aichi',
      'tokyo',
      'osaka',
      'fukuoka',
      'hokkaido',
      'kanagawa',
      'kyoto',
      'hyogo',
      'chiba',
      'saitama',
    ]) {
      expect(getLoader(pref).getZoning().length).toBeGreaterThan(0);
    }
  });
});

describe('check_zoning consolidated tool & P0 regressions', () => {
  it('returns zoning breakdown for aichi', async () => {
    const result = await checkZoning({ prefecture: '愛知県', city: '名古屋市中区' });
    expect(result.records.length).toBeGreaterThan(0);
    expect(result.primaryZoneType).toBeTruthy();
    expect(result.attribution).toBeTruthy();
  });

  it('filters by district', async () => {
    const result = await checkZoning({
      prefecture: '愛知県',
      city: '名古屋市中区',
      district: '栄',
    });
    for (const r of result.records) {
      expect(r.district).toContain('栄');
    }
  });

  it('resolves non-Aichi prefecture (東京都) and removes Premium Mode banner', async () => {
    const result = await checkZoning({
      prefecture: '東京都',
      city: '世田谷区',
      proposedUse: 'commercial',
      siteAreaSqm: 200,
      proposedBuildingAreaSqm: 100,
      proposedTotalFloorAreaSqm: 300,
      proposedHeightM: 10,
      proposedFloors: 3,
      frontRoadWidthM: 6,
    });
    expect(result.prefecture).toBe('東京都');
    expect(result.complianceAudit).toBeDefined();
    expect(result.complianceAudit!.useCompliant).toBe(false);
    expect(result.complianceAudit!.isFullyCompliant).toBe(false);
  });

  it('auditZoningCompliance contains no Premium Mode banner', async () => {
    const audit = await auditZoningCompliance({
      prefecture: '東京都',
      city: '世田谷区',
      proposedUse: 'industrial',
      proposedHeightM: 12,
      proposedFloors: 3,
      proposedBuildingAreaSqm: 80,
      proposedTotalFloorAreaSqm: 160,
      siteAreaSqm: 200,
      frontRoadWidthM: 6,
    });
    expect(audit.useCompliant).toBe(false);
    expect(audit.markdownReport).not.toContain('Premium Mode');
  });

  it('CheckZoningInput validates input', () => {
    expect(() => CheckZoningInput.parse({ prefecture: '東京都', city: '新宿区' })).not.toThrow();
  });
});
