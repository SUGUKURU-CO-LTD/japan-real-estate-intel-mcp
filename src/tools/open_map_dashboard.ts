import type { OpenMapDashboardInput, OpenMapDashboardOutput } from '../schemas.js';
import { assertSupportedPrefecture, getPrefectureDisplayName } from '../prefecture/resolver.js';
import { geocode } from '../data/geocode.js';
import { getLoader } from '../data-loaders/index.js';
import { ATTRIBUTION } from '../data/attribution.js';

const PREF_DEFAULTS: Record<string, { area: string; lat: number; lng: number }> = {
  aichi: { area: '名古屋市中区', lat: 35.1709, lng: 136.9066 },
  tokyo: { area: '千代田区', lat: 35.694, lng: 139.7536 },
  osaka: { area: '大阪市北区', lat: 34.7055, lng: 135.4983 },
  fukuoka: { area: '福岡市博多区', lat: 33.5902, lng: 130.4207 },
  hokkaido: { area: '札幌市中央区', lat: 43.0618, lng: 141.3545 },
  kanagawa: { area: '横浜市西区', lat: 35.4658, lng: 139.6223 },
  kyoto: { area: '京都市中京区', lat: 35.0116, lng: 135.7681 },
  hyogo: { area: '神戸市中央区', lat: 34.6901, lng: 135.1955 },
  saitama: { area: 'さいたま市大宮区', lat: 35.9063, lng: 139.624 },
  chiba: { area: '千葉市中央区', lat: 35.6074, lng: 140.1065 },
};

export function openMapDashboard(input: OpenMapDashboardInput): OpenMapDashboardOutput {
  const prefKey = assertSupportedPrefecture(input.prefecture ?? '愛知県');
  const prefDisplay = getPrefectureDisplayName(prefKey);
  const fallback = PREF_DEFAULTS[prefKey] ?? PREF_DEFAULTS.aichi;
  const area = input.area?.trim() || fallback.area;
  const layer = input.layer ?? 'land_price';

  const coords = geocode(area, prefKey);
  const center = coords
    ? { lat: coords.lat, lng: coords.lng }
    : { lat: fallback.lat, lng: fallback.lng };

  const loader = getLoader(prefKey);
  const landCount = loader.getLandPrices().length;

  return {
    prefecture: prefDisplay,
    prefKey,
    area,
    layer,
    center,
    summary: `${prefDisplay} ${area}（${layer}レイヤー、地価データ${landCount}地点）のインタラクティブ地図を表示します。`,
    attribution: ATTRIBUTION,
  };
}
