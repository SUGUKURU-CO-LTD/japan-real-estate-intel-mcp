import { getPopulation, getPopulationForCity } from '../data/loader.js';
import { ATTRIBUTION } from '../data/attribution.js';
import { assertSupportedPrefecture, getPrefectureDisplayName } from '../prefecture/resolver.js';
import { resolveCityAlias } from '../prefecture/location-normalizer.js';

export function getPopulationResource(prefecture: string, area: string): string {
  const prefKey = assertSupportedPrefecture(prefecture);
  const displayName = getPrefectureDisplayName(prefKey);
  const isAll = area === `${displayName}全体` || area === '全体' || area.toLowerCase() === 'all';

  if (isAll) {
    const all = getPopulation(prefKey);
    return JSON.stringify(
      { prefecture: displayName, recordCount: all.length, records: all, attribution: ATTRIBUTION },
      null,
      2,
    );
  }

  const resolvedArea = resolveCityAlias(prefKey, area) ?? area;
  const record = getPopulationForCity(resolvedArea, prefKey);
  if (!record) {
    return JSON.stringify({
      error: `${displayName} ${resolvedArea}の人口データが見つかりません`,
      attribution: ATTRIBUTION,
    });
  }

  return JSON.stringify({ prefecture: displayName, ...record, attribution: ATTRIBUTION }, null, 2);
}
