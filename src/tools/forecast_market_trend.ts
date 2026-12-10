import type { ForecastMarketTrendInput, ForecastMarketTrendOutput } from '../schemas.js';
import { resolveLocation } from '../prefecture/location-normalizer.js';
import { getLoader } from '../data-loaders/index.js';
import { forecastDemographicShift } from '../analysis/demographic_forecast.js';
import { summarizeLandPrices } from '../analysis/price_trend.js';
import { buildAttribution } from '../data/attribution.js';
import { filterByCity, findByCity } from '../data/loader.js';

export async function forecastMarketTrend(
  input: ForecastMarketTrendInput,
): Promise<ForecastMarketTrendOutput> {
  const loc = resolveLocation(input.prefecture, input.city);
  const { prefKey, prefDisplay } = loc;
  const resolvedCity = loc.area || input.city;
  const loader = getLoader(prefKey);

  // 1. Constant-composition land price summary & damped compound forecast
  const cityPrices = filterByCity(loader.getLandPrices(), resolvedCity);
  const summaryPrices = summarizeLandPrices(cityPrices);
  const historicalSeries = summaryPrices.annualizedSeries;

  const latestYear =
    historicalSeries.length > 0 ? summaryPrices.latestYear : new Date().getFullYear();
  const currentPricePerSqm =
    historicalSeries.length > 0 ? summaryPrices.medianPricePerSqm : null;
  const horizonYears = input.horizon === '3y' ? 3 : input.horizon === '10y' ? 10 : 5;

  const priceSeries: ForecastMarketTrendOutput['priceSeries'] = historicalSeries.map((pt) => ({
    year: pt.year,
    price_per_sqm: pt.price,
    isForecast: false,
  }));

  let priceCagrPct: number | null = null;
  let projectedPricePerSqm: number | null = currentPricePerSqm;

  if (currentPricePerSqm !== null && currentPricePerSqm > 0) {
    let rawAnnualPct = summaryPrices.avgChangeRate;
    if (historicalSeries.length >= 2 && historicalSeries[0].price > 0) {
      const basePrice = historicalSeries[0].price;
      const endPrice = historicalSeries[historicalSeries.length - 1].price;
      const span = Math.max(1, latestYear - historicalSeries[0].year);
      rawAnnualPct = (((endPrice / basePrice) ** (1 / span)) - 1) * 100;
    }

    priceCagrPct = Math.round(rawAnnualPct * 100) / 100;
    const boundedRate = Math.max(-0.08, Math.min(0.12, rawAnnualPct / 100));
    const damping = 0.92;
    let level = currentPricePerSqm;

    for (let i = 0; i < horizonYears; i += 1) {
      level *= 1 + boundedRate * Math.pow(damping, i);
      const rounded = Math.round(level);
      const uncertainty = rounded * 0.03 * (i + 1);
      priceSeries.push({
        year: latestYear + i + 1,
        price_per_sqm: rounded,
        isForecast: true,
        confidenceInterval: {
          low: Math.round(Math.max(0, rounded - uncertainty)),
          high: Math.round(rounded + uncertainty),
        },
      });
      projectedPricePerSqm = rounded;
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
  const cityProj = findByCity(popProjs, resolvedCity);
  const pop2020 = cityProj?.pop_2020 ?? 100000;
  const pop2030 = cityProj?.pop_2030 ?? 98000;
  const pop2040 = cityProj?.pop_2040 ?? 92000;
  const pop2050 = cityProj?.pop_2050 ?? 82000;
  const declineRate2050Pct =
    cityProj?.decline_rate_2050 ??
    Math.round(((pop2020 - pop2050) / Math.max(1, pop2020)) * 1000) / 10;

  const demographic = await forecastDemographicShift({
    prefecture: prefDisplay,
    city: resolvedCity,
    neighborhood: input.neighborhood,
  });
  const year2035 = demographic.timeline.find((t) => t.year === 2035) ?? demographic.timeline[0];
  const agingRate2035 = year2035?.agingRate ?? 30.0;

  const summary = [
    `${prefDisplay} ${resolvedCity} (${input.horizon}予測):`,
    currentPricePerSqm !== null
      ? `現在地価 ¥${currentPricePerSqm.toLocaleString()}/㎡ → ${horizonYears}年後想定 ¥${(projectedPricePerSqm ?? currentPricePerSqm).toLocaleString()}/㎡ (CAGR ${priceCagrPct ?? 0}%)`
      : `地価実績データ未収録（収録例: ${loc.sampleCities.slice(0, 4).join('・')}）`,
    cityProj
      ? `人口動態「${demographic.growthCategoryJa}」(10年変化 ${demographic.tenYearPopulationChangeRate >= 0 ? '+' : ''}${demographic.tenYearPopulationChangeRate}%、2050年減少率 ${declineRate2050Pct}%)`
      : `人口動態: 該当市区町村のNIPSSR推計未収録のため全国標準推計を参照`,
  ].join(' ');

  const markdownReport = [
    `# 市場・人口将来予測レポート — ${prefDisplay} ${resolvedCity}`,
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
    city: resolvedCity,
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
    attribution: buildAttribution(prefKey),
  };
}
