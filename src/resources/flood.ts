import { getFloodZones } from '../data/loader.js';
import { ATTRIBUTION } from '../data/attribution.js';
import { assertSupportedPrefecture, getPrefectureDisplayName } from '../prefecture/resolver.js';
import { resolveCityAlias } from '../prefecture/location-normalizer.js';

export function getFloodResource(prefecture: string, area: string): string {
  const prefKey = assertSupportedPrefecture(prefecture);
  const displayName = getPrefectureDisplayName(prefKey);
  const fc = getFloodZones(prefKey);
  const isAll = area === `${displayName}全体` || area === '全体' || area.toLowerCase() === 'all';
  const resolvedArea = isAll ? area : (resolveCityAlias(prefKey, area) ?? area);
  const filtered = {
    ...fc,
    features: fc.features.filter(
      (f: { properties?: Record<string, unknown> | null }) =>
        isAll ||
        (f.properties?.area_name as string)?.includes(resolvedArea) ||
        (f.properties?.name as string)?.includes(resolvedArea),
    ),
  };

  return JSON.stringify(
    {
      prefecture: displayName,
      featureCount: filtered.features.length,
      geojson: filtered,
      attribution: ATTRIBUTION,
    },
    null,
    2,
  );
}
