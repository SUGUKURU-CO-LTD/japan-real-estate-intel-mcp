import { getLandPricesForCity } from '../data/loader.js';
import { ATTRIBUTION } from '../data/attribution.js';
import { assertSupportedPrefecture, getPrefectureDisplayName } from '../prefecture/resolver.js';
import { resolveCityAlias } from '../prefecture/location-normalizer.js';

export function getLandPriceResource(prefecture: string, city: string): string {
  const prefKey = assertSupportedPrefecture(prefecture);
  const resolvedCity = resolveCityAlias(prefKey, city) ?? city;
  const records = getLandPricesForCity(resolvedCity, prefKey);
  if (records.length === 0) {
    return JSON.stringify({
      error: `${getPrefectureDisplayName(prefKey)} ${resolvedCity}の地価公示データが見つかりません`,
      attribution: ATTRIBUTION,
    });
  }

  const summary = {
    prefecture: getPrefectureDisplayName(prefKey),
    city: resolvedCity,
    recordCount: records.length,
    years: [...new Set(records.map((r) => r.year))].sort(),
    averagePrice: Math.round(records.reduce((s, r) => s + r.price_per_sqm, 0) / records.length),
    records: records.slice(0, 50),
    attribution: ATTRIBUTION,
  };

  return JSON.stringify(summary, null, 2);
}
