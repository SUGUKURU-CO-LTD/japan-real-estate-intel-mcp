import type { ForecastMarketTrendInput, ForecastMarketTrendOutput } from '../schemas.js';
import { resolvePrefecture, getPrefectureDisplayName } from '../prefecture/resolver.js';
import { getLoader } from '../data-loaders/index.js';
import { forecastDemographicShift } from '../analysis/demographic_forecast.js';
import { ATTRIBUTION } from '../data/attribution.js';

function linearRegression(
  xs: number[],
  ys: number[],
): { slope: number; intercept: number } {
  const n = xs.length;
  const sumX = xs.reduce((a, b) => a + b, 0);
  const sumY = ys.reduce((a, b) => a + b, 0);
  const sumXY = xs.reduce((a, x, i) => a + x * ys[i], 0);
  const sumX2 = xs.reduce((a, x) => a + x * x, 0);
  const denom = n * sumX2 - sumX * sumX;
  const slope = denom === 0 ? 0 : (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  return { slope, intercept };
}

export async function forecastMarketTrend(
  input: ForecastMarketTrendInput,
): Promise<ForecastMarketTrendOutput> {
  const prefKey = resolvePrefecture(input.prefecture);
  const prefDisplay = getPrefectureDisplayName(prefKey);
  const loader = getLoader(prefKey);

  // 1. Land price regression & CAGR
  const cityPrices = loader
    .getLandPrices()
    .filter((r) => r.city.includes(input.city) || input.city.includes(r.city));
  const byYear = new Map<number, number[]>();
  for (const r of cityPrices) {
    if (!byYear.has(r.year)) byYear.set(r.year, []);
    byYear.get(r.year)!.push(r.price_per_sqm);
  }
  const historicalYears = [...byYear.keys()].sort((a, b) => a - b);
  const historicalPrices = historicalYears.map((y) => {
    const vals = byYear.get(y)!;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  });

  const latestYear = historicalYears.at(-1) ?? new Date().getFullYear();
  const currentPricePerSqm =
    historicalPrices.length > 0 ? Math.round(historicalPrices.at(-1)!) : null;
  const horizonYears = input.horizon === '3y' ? 3 : input.horizon === '10y' ? 10 : 5;

  const priceSeries: ForecastMarketTrendOutput['priceSeries'] = historicalYears.map((y, i) => ({
    year: y,
    price_per_sqm: Math.round(historicalPrices[i]),
    isForecast: false,
  }));

  let priceCagrPct: number | null = null;
  let projectedPricePerSqm: number | null = currentPricePerSqm;

  if (historicalPrices.length >= 2) {
    const basePrice = historicalPrices[0];
    const endPrice = historicalPrices.at(-1)!;
    const span = Math.max(1, historicalYears.at(-1)! - historicalYears[0]);
    priceCagrPct = Math.round((((endPrice / basePrice) ** (1 / span)) - 1) * 10000) / 100;

    const xs = historicalYears.map((_, i) => i);
    const reg = linearRegression(xs, historicalPrices);
    const baseX = xs.length;
    for (let i = 0; i < horizonYears; i += 1) {
      const predicted = Math.max(0, reg.slope * (baseX + i) + reg.intercept);
      const uncertainty = predicted * 0.04 * (i + 1);
      const rounded = Math.round(predicted);
      priceSeries.push({
        year: latestYear + i + 1,
        price_per_sqm: rounded,
        isForecast: true,
        confidenceInterval: {
          low: Math.round(Math.max(0, predicted - uncertainty)),
          high: Math.round(predicted + uncertainty),
        },
      });
      projectedPricePerSqm = rounded;
    }
  } else if (currentPricePerSqm !== null) {
    for (let i = 0; i < horizonYears; i += 1) {
      priceSeries.push({
        year: latestYear + i + 1,
        price_per_sqm: currentPricePerSqm,
        isForecast: true,
      });
    }
  }

  const priceSignal: ForecastMarketTrendOutput['priceSignal'] =
    priceCagrPct !== null && priceCagrPct > 1.5
      ? 'bullish'
      : priceCagrPct !== null && priceCagrPct < -1.0
        ? 'bearish'
        : 'neutral';

  // 2. NIPSSR population outlook & demographic shift
  const popProjs = loader.getPopulationProjection();
  const cityProj = popProjs.find(
    (p) => p.city.includes(input.city) || input.city.includes(p.city),
  );
  const pop2020 = cityProj?.pop_2020 ?? 100000;
  const pop2030 = cityProj?.pop_2030 ?? 98000;
  const pop2040 = cityProj?.pop_2040 ?? 92000;
  const pop2050 = cityProj?.pop_2050 ?? 82000;
  const declineRate2050Pct =
    cityProj?.decline_rate_2050 ??
    Math.round(((pop2020 - pop2050) / Math.max(1, pop2020)) * 1000) / 10;

  const demographic = await forecastDemographicShift({
    prefecture: prefDisplay,
    city: input.city,
    neighborhood: input.neighborhood,
  });
  const year2035 = demographic.timeline.find((t) => t.year === 2035) ?? demographic.timeline[0];
  const agingRate2035 = year2035?.agingRate ?? 30.0;

  const summary = [
    `${prefDisplay} ${input.city} (${input.horizon}予測):`,
    currentPricePerSqm !== null
      ? `現在地価 ¥${currentPricePerSqm.toLocaleString()}/㎡ → ${horizonYears}年後想定 ¥${(projectedPricePerSqm ?? currentPricePerSqm).toLocaleString()}/㎡ (CAGR ${priceCagrPct ?? 0}%)`
      : '地価実績データ不足',
    `人口動態「${demographic.growthCategoryJa}」(10年変化 ${demographic.tenYearPopulationChangeRate >= 0 ? '+' : ''}${demographic.tenYearPopulationChangeRate}%、2050年減少率 ${declineRate2050Pct}%)`,
  ].join(' ');

  const markdownReport = [
    `# 市場・人口将来予測レポート — ${prefDisplay} ${input.city}`,
    '',
    `- **予測ホライズン**: ${input.horizon}`,
    `- **現在地価**: ${currentPricePerSqm !== null ? `¥${currentPricePerSqm.toLocaleString()}/㎡` : 'N/A'}`,
    `- **${horizonYears}年後予測地価**: ${projectedPricePerSqm !== null ? `¥${projectedPricePerSqm.toLocaleString()}/㎡` : 'N/A'}（CAGR: ${priceCagrPct !== null ? `${priceCagrPct}%` : 'N/A'} / シグナル: ${priceSignal}）`,
    `- **2050年人口減少率 (NIPSSR基準)**: ${declineRate2050Pct}%（${pop2020.toLocaleString()}人 → ${pop2050.toLocaleString()}人）`,
    `- **人口動態分類**: ${demographic.growthCategoryJa}（2035年想定高齢化率 ${agingRate2035}%）`,
    '',
    demographic.markdownReport,
  ].join('\n');

  return {
    prefecture: prefDisplay,
    city: input.city,
    horizon: input.horizon,
    currentPricePerSqm,
    projectedPricePerSqm,
    priceCagrPct,
    priceSignal,
    pop2020,
    pop2030,
    pop2040,
    pop2050,
    declineRate2050Pct,
    tenYearPopulationChangeRate: demographic.tenYearPopulationChangeRate,
    agingRate2035,
    growthCategory: demographic.growthCategory,
    growthCategoryJa: demographic.growthCategoryJa,
    timeline: demographic.timeline,
    priceSeries,
    summary,
    markdownReport,
    attribution: ATTRIBUTION,
  };
}
