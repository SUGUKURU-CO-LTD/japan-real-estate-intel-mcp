import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { point as turfPoint } from '@turf/helpers';
import type { Feature, Geometry, MultiPolygon, Polygon } from 'geojson';
import type { TransactionRecord } from '../data-loaders/types.js';
import { getLoader } from '../data-loaders/index.js';
import { resolvePrefecture } from '../prefecture/resolver.js';

export type {
  LandPriceRecord,
  TransactionRecord,
  PopulationRecord,
  EarthquakeRecord,
  HumanFlowRecord,
  SchoolDistrictRecord,
  CorporateLocationRecord,
  CrimeStatsRecord,
  PlateauBuildingRecord,
} from '../data-loaders/types.js';

const PREF_PREFIX_RE =
  /^(?:北海道|東京都|京都府|大阪府|(?:青森|岩手|宮城|秋田|山形|福島|茨城|栃木|群馬|埼玉|千葉|神奈川|新潟|富山|石川|福井|山梨|長野|岐阜|静岡|愛知|三重|滋賀|兵庫|奈良|和歌山|鳥取|島根|岡山|広島|山口|徳島|香川|愛媛|高知|福岡|佐賀|長崎|熊本|大分|宮崎|鹿児島|沖縄)県)/;

export function stripPrefecturePrefix(city: string): string {
  const trimmed = city.trim();
  return trimmed.replace(PREF_PREFIX_RE, '').trim() || trimmed;
}

export function filterByCity<T extends { city: string }>(records: T[], city: string): T[] {
  const target = city.trim();
  if (!target) return records;

  const cleaned = stripPrefecturePrefix(target);

  // 1. Exact match (normalize record city prefix so "東京都新宿区" matches "新宿区")
  const exact = records.filter((r) => {
    const rCity = stripPrefecturePrefix(r.city);
    return r.city === target || rCity === cleaned;
  });
  if (exact.length > 0) return exact;

  // 2. Designated-city ward match:
  //    - query "中区" matches "名古屋市中区", query "北区" matches "大阪市北区"
  //    - query "大阪市北区" matches bare Osaka City ward "北区" (never strips "堺市" -> "北区")
  const osakaStripped = cleaned.startsWith('大阪市') ? cleaned.slice(3) : '';
  const suffix = records.filter((r) => {
    const rCity = stripPrefecturePrefix(r.city);
    return (
      rCity.length >= 2 &&
      (rCity.endsWith(`市${cleaned}`) ||
        rCity.endsWith(`郡${cleaned}`) ||
        (osakaStripped.length >= 2 && rCity === osakaStripped))
    );
  });
  if (suffix.length > 0) return suffix;

  // 3. Umbrella designated-city query (e.g. "名古屋市", "大阪市", "堺市", "福岡市"):
  //    Match wards starting with that city prefix; never match "東大阪市" for "大阪市".
  if (cleaned.endsWith('市')) {
    const prefix = records.filter((r) => stripPrefecturePrefix(r.city).startsWith(cleaned));
    if (prefix.length > 0) return prefix;
    // Osaka land_price/population CSVs list Osaka City wards without the "大阪市" prefix (e.g. "北区", "中央区")
    if (cleaned === '大阪市') {
      const osakaWards = records.filter((r) => {
        const rCity = stripPrefecturePrefix(r.city);
        return rCity.endsWith('区') && !rCity.includes('市');
      });
      if (osakaWards.length > 0) return osakaWards;
    }
    return [];
  }

  // 4. Full address or ward matching a city/ward record prefix (prefer longest normalized rCity first):
  //    - "福岡市博多区" -> city-level zoning "福岡市"
  //    - "名古屋市中区栄3丁目" -> "名古屋市中区"
  //    - "大阪市北区梅田1-1" -> bare Osaka ward "北区"
  //    - "中区栄3丁目" -> "名古屋市中区" (via ward suffix after "市")
  const prefixCandidates = records.filter((r) => {
    const rCity = stripPrefecturePrefix(r.city);
    if (rCity.length < 2) return false;
    if (cleaned.startsWith(rCity)) return true;
    if (osakaStripped.length >= 2 && osakaStripped.startsWith(rCity)) return true;
    const shiIdx = rCity.indexOf('市');
    if (shiIdx > 0 && shiIdx < rCity.length - 1) {
      const wardPart = rCity.slice(shiIdx + 1);
      if (wardPart.length >= 2 && cleaned.startsWith(wardPart)) return true;
    }
    return false;
  });
  if (prefixCandidates.length > 0) {
    const maxLen = prefixCandidates.reduce(
      (m, r) => Math.max(m, stripPrefecturePrefix(r.city).length),
      0,
    );
    return prefixCandidates.filter((r) => stripPrefecturePrefix(r.city).length === maxLen);
  }

  // 5. Partial prefix for short stem queries (e.g. "新宿" -> "新宿区", "豊田" -> "豊田市")
  if (cleaned.length >= 2 && !cleaned.endsWith('区')) {
    const partial = records.filter((r) => stripPrefecturePrefix(r.city).startsWith(cleaned));
    if (partial.length > 0) return partial;
  }

  return [];
}

export function findByCity<T extends { city: string }>(
  records: T[],
  city: string,
): T | undefined {
  return filterByCity(records, city)[0];
}

export function getLandPricesForCity(city: string, prefecture = 'aichi') {
  const loader = getLoader(resolvePrefecture(prefecture));
  return filterByCity(loader.getLandPrices(), city);
}

export function getTransactionsForCity(city: string, prefecture = 'aichi') {
  const loader = getLoader(resolvePrefecture(prefecture));
  return filterByCity(loader.getTransactions(), city);
}

export function getPopulationForCity(city: string, prefecture = 'aichi') {
  const loader = getLoader(resolvePrefecture(prefecture));
  return findByCity(loader.getPopulation(), city);
}

export function getPopulation(prefecture = 'aichi') {
  return getLoader(resolvePrefecture(prefecture)).getPopulation();
}

export function getEarthquakeForCity(city: string, prefecture = 'aichi') {
  const loader = getLoader(resolvePrefecture(prefecture));
  return findByCity(loader.getEarthquakeData(), city);
}

export function getFloodZones(prefecture = 'aichi') {
  return getLoader(resolvePrefecture(prefecture)).getFloodZones();
}

export function getLandslideZones(prefecture = 'aichi') {
  return getLoader(resolvePrefecture(prefecture)).getLandslideZones();
}

export function getMunicipalities(prefecture = 'aichi') {
  return getLoader(resolvePrefecture(prefecture)).getMunicipalities();
}

export function getLandPrices(prefecture = 'aichi') {
  return getLoader(resolvePrefecture(prefecture)).getLandPrices();
}

export function getTransactions(prefecture = 'aichi') {
  return getLoader(resolvePrefecture(prefecture)).getTransactions();
}

export function filterByPropertyType(
  records: TransactionRecord[],
  propertyType: string,
) {
  if (propertyType === 'mixed') return records;
  return records.filter((r) => r.property_type === propertyType);
}

export function filterByTimeRange<T extends { year: number }>(
  records: T[],
  timeRange: '1y' | '3y' | '5y',
): T[] {
  if (records.length === 0) return records;
  const maxYear = records.reduce((max, r) => (r.year > max ? r.year : max), -Infinity);
  const yearsBack = timeRange === '1y' ? 1 : timeRange === '3y' ? 3 : 5;
  const cutoff = maxYear - yearsBack;
  return records.filter((r) => r.year >= cutoff);
}

function isPointInPolygonFeature(pt: ReturnType<typeof turfPoint>, f: Feature<Geometry>): boolean {
  const g = f.geometry;
  if (g.type !== 'Polygon' && g.type !== 'MultiPolygon') return false;
  return booleanPointInPolygon(pt, f as Feature<Polygon | MultiPolygon>);
}

export function getFloodFeatureAtPoint(
  lat: number,
  lng: number,
  prefecture = 'aichi',
): Feature<Geometry> | undefined {
  const fc = getFloodZones(prefecture);
  const pt = turfPoint([lng, lat]);
  return fc.features.find((f: Feature<Geometry>) => {
    try {
      return isPointInPolygonFeature(pt, f);
    } catch {
      return false;
    }
  });
}

export function getLandslideFeatureAtPoint(
  lat: number,
  lng: number,
  prefecture = 'aichi',
): Feature<Geometry> | undefined {
  const fc = getLandslideZones(prefecture);
  const pt = turfPoint([lng, lat]);
  return fc.features.find((f: Feature<Geometry>) => {
    try {
      return isPointInPolygonFeature(pt, f);
    } catch {
      return false;
    }
  });
}

export function getHumanFlow(prefecture = 'aichi') {
  return getLoader(resolvePrefecture(prefecture)).getHumanFlow();
}

export function getHumanFlowForCity(city: string, prefecture = 'aichi') {
  return filterByCity(getHumanFlow(prefecture), city);
}

export function getSchoolDistricts(prefecture = 'aichi') {
  return getLoader(resolvePrefecture(prefecture)).getSchoolDistricts();
}

export function getSchoolDistrictsForCity(city: string, prefecture = 'aichi') {
  return filterByCity(getSchoolDistricts(prefecture), city);
}

export function getCorporateLocations(prefecture = 'aichi') {
  return getLoader(resolvePrefecture(prefecture)).getCorporateLocations();
}

export function getCorporateForCity(city: string, prefecture = 'aichi') {
  return filterByCity(getCorporateLocations(prefecture), city);
}

export function getCrimeStats(prefecture = 'aichi') {
  return getLoader(resolvePrefecture(prefecture)).getCrimeStats();
}

export function getCrimeStatsForCity(city: string, prefecture = 'aichi') {
  return findByCity(getCrimeStats(prefecture), city);
}

export function getPlateauBuildings(prefecture = 'aichi') {
  return getLoader(resolvePrefecture(prefecture)).getPlateauBuildings();
}

export function getPlateauBuildingsForCity(city: string, prefecture = 'aichi') {
  return filterByCity(getPlateauBuildings(prefecture), city);
}
