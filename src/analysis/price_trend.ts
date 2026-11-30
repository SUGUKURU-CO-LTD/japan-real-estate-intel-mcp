import type { PriceTrend } from '../schemas.js';
import type { LandPriceRecord, TransactionRecord } from '../data-loaders/types.js';

export interface LandPriceSummary {
  latestYear: number;
  medianPricePerSqm: number;
  meanPricePerSqm: number;
  avgChangeRate: number;
  annualizedSeries: { year: number; price: number }[];
}

export function medianValues(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Summarize land prices without composition-shift bias across years.
 * Anchors latestYear to the median spot price of that year and walks
 * backward via matched-address (or change_rate) growth factors.
 */
export function summarizeLandPrices(records: LandPriceRecord[]): LandPriceSummary {
  if (records.length === 0) {
    return {
      latestYear: 0,
      medianPricePerSqm: 0,
      meanPricePerSqm: 0,
      avgChangeRate: 0,
      annualizedSeries: [],
    };
  }

  const yearGroups = new Map<number, LandPriceRecord[]>();
  for (const r of records) {
    const arr = yearGroups.get(r.year) ?? [];
    arr.push(r);
    yearGroups.set(r.year, arr);
  }

  const years = [...yearGroups.keys()].sort((a, b) => a - b);
  const latestYear = years[years.length - 1];
  const latestRecords = yearGroups.get(latestYear) ?? [];
  const latestPrices = latestRecords.map((r) => r.price_per_sqm).filter((p) => p > 0);

  const medianPricePerSqm = Math.round(medianValues(latestPrices));
  const meanPricePerSqm =
    latestPrices.length > 0
      ? Math.round(latestPrices.reduce((s, v) => s + v, 0) / latestPrices.length)
      : 0;

  const latestRates = latestRecords
    .map((r) => r.change_rate)
    .filter((v) => Number.isFinite(v));
  const avgChangeRate =
    latestRates.length > 0
      ? Math.round((latestRates.reduce((s, v) => s + v, 0) / latestRates.length) * 10) / 10
      : 0;

  // Reconstruct constant-composition historical series backward from latestYear
  const seriesReversed: { year: number; price: number }[] = [
    { year: latestYear, price: medianPricePerSqm },
  ];

  for (let i = years.length - 1; i >= 1; i -= 1) {
    const currYear = years[i];
    const prevYear = years[i - 1];
    const currRecs = yearGroups.get(currYear) ?? [];
    const prevRecs = yearGroups.get(prevYear) ?? [];
    const currPrice = seriesReversed[seriesReversed.length - 1].price;

    // 1. Prefer matched survey spots (same address and/or land_use) present in both years
    const prevByAddr = new Map<string, number>();
    for (const r of prevRecs) {
      if (r.price_per_sqm > 0) {
        const key = `${r.address}|${r.land_use}`;
        if (!prevByAddr.has(key)) prevByAddr.set(key, r.price_per_sqm);
      }
    }

    const ratios: number[] = [];
    for (const r of currRecs) {
      const key = `${r.address}|${r.land_use}`;
      const prevVal = prevByAddr.get(key);
      if (prevVal && prevVal > 0 && r.price_per_sqm > 0) {
        ratios.push(r.price_per_sqm / prevVal);
      }
    }

    let yoyFactor = 1;
    if (ratios.length > 0) {
      yoyFactor = ratios.reduce((s, v) => s + v, 0) / ratios.length;
    } else if (currRecs.length === prevRecs.length) {
      const prevMed = medianValues(prevRecs.map((r) => r.price_per_sqm).filter((p) => p > 0));
      const currMed = medianValues(currRecs.map((r) => r.price_per_sqm).filter((p) => p > 0));
      if (prevMed > 0 && currMed > 0) {
        yoyFactor = currMed / prevMed;
      }
    } else {
      const currRates = currRecs.map((r) => r.change_rate).filter((v) => Number.isFinite(v) && v !== 0);
      if (currRates.length > 0) {
        const meanRate = currRates.reduce((s, v) => s + v, 0) / currRates.length;
        const yearDiff = Math.max(1, currYear - prevYear);
        yoyFactor = Math.pow(1 + meanRate / 100, yearDiff);
      }
    }

    const safeFactor = yoyFactor > 0.2 && yoyFactor < 5 ? yoyFactor : 1;
    seriesReversed.push({
      year: prevYear,
      price: Math.round(currPrice / safeFactor),
    });
  }

  return {
    latestYear,
    medianPricePerSqm,
    meanPricePerSqm,
    avgChangeRate,
    annualizedSeries: seriesReversed.reverse(),
  };
}

export function computePriceTrend(
  landPrices: LandPriceRecord[],
  transactions: TransactionRecord[],
): PriceTrend {
  if (landPrices.length === 0 && transactions.length === 0) {
    return { current: 0, changeRate: 0, forecast: 'データ不足のため予測不可' };
  }

  let current = 0;
  let changeRate = 0;
  let annualChange = 0;

  if (landPrices.length > 0) {
    const summary = summarizeLandPrices(landPrices);
    current = summary.medianPricePerSqm;

    const latestRecs = landPrices.filter((r) => r.year === summary.latestYear);
    const hasExplicitRates = latestRecs.some(
      (r) => Number.isFinite(r.change_rate) && r.change_rate !== 0,
    );

    if (hasExplicitRates) {
      changeRate = summary.avgChangeRate;
      annualChange = summary.avgChangeRate;
    } else if (summary.annualizedSeries.length >= 2) {
      const first = summary.annualizedSeries[0];
      const last = summary.annualizedSeries[summary.annualizedSeries.length - 1];
      const years = last.year - first.year;
      if (first.price > 0 && years > 0) {
        changeRate = ((last.price - first.price) / first.price) * 100;
        annualChange = changeRate / years;
      }
    }
  } else {
    const yearGroups = new Map<number, number[]>();
    for (const r of transactions) {
      const arr = yearGroups.get(r.year) ?? [];
      arr.push(r.price_per_sqm);
      yearGroups.set(r.year, arr);
    }
    const yearMedians = [...yearGroups.entries()]
      .map(([year, vals]) => ({ year, price: medianValues(vals) }))
      .sort((a, b) => a.year - b.year);
    current = yearMedians[yearMedians.length - 1]?.price ?? 0;
    if (yearMedians.length >= 2 && yearMedians[0].price > 0) {
      const first = yearMedians[0];
      const last = yearMedians[yearMedians.length - 1];
      const years = last.year - first.year;
      if (years > 0) {
        changeRate = ((last.price - first.price) / first.price) * 100;
        annualChange = changeRate / years;
      }
    }
  }

  let forecast: string;
  if (annualChange > 2) {
    forecast = `上昇傾向（年率約${annualChange.toFixed(1)}%）が続く見込み。駅近・再開発エリアが牽引。`;
  } else if (annualChange > 0) {
    forecast = `緩やかな上昇（年率約${annualChange.toFixed(1)}%）。安定的な市場環境。`;
  } else if (annualChange > -2) {
    forecast = `横ばいから微減傾向（年率約${annualChange.toFixed(1)}%）。需要動向に注視が必要。`;
  } else {
    forecast = `下落傾向（年率約${annualChange.toFixed(1)}%）。構造的な供給過剰や人口減少の影響。`;
  }

  return {
    current: Math.round(current),
    changeRate: Math.round(changeRate * 10) / 10,
    forecast,
  };
}

export function computePriceHistory(
  landPrices: LandPriceRecord[],
): { year: number; price: number }[] {
  return summarizeLandPrices(landPrices).annualizedSeries;
}
