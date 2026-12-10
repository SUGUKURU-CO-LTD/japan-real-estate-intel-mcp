import type { AnalyzeAreaInput, AnalyzeAreaOutput } from '../schemas.js';
import { resolveLocation } from '../prefecture/location-normalizer.js';
import { getLoader } from '../data-loaders/index.js';
import { crossAnalyze } from '../analysis/cross_analyze.js';
import { computeCompositeValueScore } from '../analysis/composite_value.js';
import { analyzeCommuteAccessibility } from '../analysis/commute_accessibility.js';
import { computeFamilyFriendlyScore } from '../analysis/family_friendly.js';
import { computeCorporateDemand } from '../analysis/corporate_demand.js';
import { buildLocalDrillDown } from '../analysis/local_drilldown.js';
import {
  getSchoolDistrictsForCity,
  getCrimeStatsForCity,
  getPopulationForCity,
  getCorporateForCity,
  getHumanFlowForCity,
  findByCity,
} from '../data/loader.js';
import { buildAttribution } from '../data/attribution.js';

const FOCUS_WEIGHTS: Record<
  AnalyzeAreaInput['focus'],
  { landPrice: number; education: number; transport: number; futurePlan: number; riskSafety: number }
> = {
  balanced: { landPrice: 0.25, education: 0.2, transport: 0.2, futurePlan: 0.2, riskSafety: 0.15 },
  investment: { landPrice: 0.35, education: 0.05, transport: 0.2, futurePlan: 0.25, riskSafety: 0.15 },
  family: { landPrice: 0.15, education: 0.35, transport: 0.2, futurePlan: 0.1, riskSafety: 0.2 },
  corporate: { landPrice: 0.2, education: 0.05, transport: 0.35, futurePlan: 0.3, riskSafety: 0.1 },
};

export async function analyzeArea(input: AnalyzeAreaInput): Promise<AnalyzeAreaOutput> {
  const loc = resolveLocation(input.prefecture, input.area);
  const { prefKey, prefDisplay } = loc;
  const resolvedArea = (loc.area || input.area).trim();
  const loader = getLoader(prefKey);

  if (!resolvedArea) {
    const commute = await analyzeCommuteAccessibility({ prefecture: prefDisplay });
    const primaryHub = commute.destinations[0];
    const hint = `${prefDisplay}: 対象エリア名が空です（対応例: ${loc.sampleCities.slice(0, 4).join('・')}）。search ツールで対象エリアIDを確認してください。`;
    return {
      prefecture: prefDisplay,
      area: '',
      ...(input.neighborhood ? { neighborhood: input.neighborhood } : {}),
      focus: input.focus,
      compositeScore: 0,
      tier: 'C',
      investmentScore: 0,
      riskScore: 0,
      landPricePerSqm: 0,
      priceChangeRate: 0,
      vacancyRate: null,
      commuteHubStation: primaryHub?.name ?? commute.closestStation,
      commuteMinutes: primaryHub?.estimatedTimeMin ?? commute.closestStationWalkMin,
      axes: [],
      keyInsights: [hint],
      commuteDestinations: commute.destinations,
      summary: hint,
      attribution: buildAttribution(prefKey),
    };
  }

  const cross = crossAnalyze({
    prefecture: prefDisplay,
    area: resolvedArea,
    neighborhood: input.neighborhood,
    propertyType: input.propertyType,
    timeRange: '3y',
    includeRisk: true,
    includeHumanFlow: true,
    includeEducation: input.focus === 'family' || input.focus === 'balanced',
    includeCorporate: input.focus === 'corporate' || input.focus === 'balanced',
    includeTransport: true,
    includeCommercial: true,
    includeMedical: true,
    output_mode: input.output_mode ?? 'compact',
  });

  const composite = computeCompositeValueScore(prefKey, resolvedArea, FOCUS_WEIGHTS[input.focus]);
  const commute = await analyzeCommuteAccessibility({
    prefecture: prefDisplay,
    city: resolvedArea,
  });

  const vacancyMatch = findByCity(loader.getVacancy(), resolvedArea);
  const vacancyRate = vacancyMatch ? Math.round(vacancyMatch.vacancy_rate * 10) / 10 : null;

  const insights = [...cross.keyInsights];

  if (!loc.matched && composite.axes.length === 0) {
    insights.unshift(
      `${prefDisplay}内で「${input.area}」に一致する収録市区町村が見つかりませんでした。収録例: ${loc.sampleCities.join('・')} (Municipality "${input.area}" not found in ${prefDisplay}; examples: ${loc.sampleCities.slice(0, 4).join(', ')}).`,
    );
  }

  if (input.focus === 'family') {
    const fam = computeFamilyFriendlyScore(
      getSchoolDistrictsForCity(resolvedArea, prefKey),
      getCrimeStatsForCity(resolvedArea, prefKey),
      getPopulationForCity(resolvedArea, prefKey),
      cross.riskScore,
      cross.priceTrend.current,
      resolvedArea,
    );
    insights.push(...fam.insights.slice(0, 2));
  } else if (input.focus === 'corporate') {
    const corp = computeCorporateDemand(
      getCorporateForCity(resolvedArea, prefKey),
      getHumanFlowForCity(resolvedArea, prefKey),
      input.propertyType,
      resolvedArea,
    );
    insights.push(...corp.insights.slice(0, 2));
  }

  if (vacancyRate !== null) {
    insights.push(
      `空き家率: ${vacancyRate}%（全国平均 13.6%比 ${vacancyRate <= 13.6 ? '良好' : '高め'}）。`,
    );
  }

  let neighborhoodSummary: string | undefined;
  if (input.neighborhood) {
    const drill = buildLocalDrillDown({
      prefecture: prefDisplay,
      city: resolvedArea,
      neighborhood: input.neighborhood,
      focus: 'all',
      exportFormat: 'json',
    });
    neighborhoodSummary = drill.localPitch;
  }

  const primaryHub = commute.destinations[0];
  const commuteHubStation = primaryHub?.name ?? commute.closestStation;
  const commuteMinutes = primaryHub?.estimatedTimeMin ?? commute.closestStationWalkMin;

  const summary =
    !loc.matched && composite.axes.length === 0
      ? `${prefDisplay} ${input.area}: 収録市区町村に未一致（対応例: ${loc.sampleCities.slice(0, 4).join('・')}）。search ツールで対象エリアIDを確認してください。`
      : [
          `${prefDisplay} ${resolvedArea}${input.neighborhood ? ` (${input.neighborhood})` : ''}`,
          `総合スコア ${composite.compositeScore}/100 (Tier ${composite.tier})`,
          cross.priceTrend.current > 0
            ? `地価 ¥${cross.priceTrend.current.toLocaleString()}/㎡ (${cross.priceTrend.changeRate >= 0 ? '+' : ''}${cross.priceTrend.changeRate}%)`
            : '地価 データ未収録',
          `災害リスク ${cross.riskScore}/100（低いほど安全）`,
          vacancyRate !== null ? `空き家率 ${vacancyRate}%` : '',
          `${commuteHubStation}まで約${commuteMinutes}分`,
        ]
          .filter(Boolean)
          .join(' / ');

  return {
    prefecture: prefDisplay,
    area: resolvedArea,
    ...(input.neighborhood ? { neighborhood: input.neighborhood } : {}),
    focus: input.focus,
    compositeScore: composite.compositeScore,
    tier: composite.tier,
    investmentScore: cross.investmentScore,
    riskScore: cross.riskScore,
    landPricePerSqm: Math.round(cross.priceTrend.current),
    priceChangeRate: cross.priceTrend.changeRate,
    vacancyRate,
    commuteHubStation,
    commuteMinutes,
    axes: composite.axes.map((a) => ({
      axis: a.axis,
      label: a.label,
      score: a.score,
      rawValue: a.rawValue,
    })),
    keyInsights: [...new Set(insights)].slice(0, 8),
    commuteDestinations: commute.destinations,
    ...(neighborhoodSummary ? { neighborhoodSummary } : {}),
    summary,
    attribution: buildAttribution(prefKey),
  };
}
