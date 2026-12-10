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

const PREF_PREFIX_RE = /^(?:北海道|東京都|京都府|大阪府|[^\s市区町村]{2,3}県)/;

export function filterByCity<T extends { city: string }>(records: T[], city: string): T[] {
  const target = city.trim();
  if (!target) return records;

  const cleaned = target.replace(PREF_PREFIX_RE, '').trim() || target;

  // 1. Exact match
  const exact = records.filter((r) => r.city === target || r.city === cleaned);
  if (exact.length > 0) return exact;

  // 2. Designated-city ward match:
  //    - query "中区" matches "名古屋市中区", query "北区" matches "大阪市北区"
  //    - query "大阪市北区" matches bare Osaka City ward "北区" (never strips "堺市" -> "北区")
  const osakaStripped = cleaned.startsWith('大阪市') ? cleaned.slice(3) : '';
  const suffix = records.filter(
    (r) =>
      r.city.length >= 2 &&
      (r.city.endsWith(`市${cleaned}`) ||
        r.city.endsWith(`郡${cleaned}`) ||
        (osakaStripped.length >= 2 && r.city === osakaStripped)),
  );
  if (suffix.length > 0) return suffix;

  // 3. Umbrella designated-city query (e.g. "名古屋市", "大阪市", "堺市", "福岡市"):
  //    Match wards starting with that city prefix; never match "東大阪市" for "大阪市".
  if (cleaned.endsWith('市')) {
    const prefix = records.filter((r) => r.city.startsWith(cleaned));
    if (prefix.length > 0) return prefix;
    // Osaka land_price/population CSVs list Osaka City wards without the "大阪市" prefix (e.g. "北区", "中央区")
    if (cleaned === '大阪市') {
      const osakaWards = records.filter((r) => r.city.endsWith('区') && !r.city.includes('市'));
      if (osakaWards.length > 0) return osakaWards;
    }
    return [];
  }

  // 4. Full address or ward matching a city/ward record prefix (prefer longest r.city first):
  //    - "福岡市博多区" -> city-level zoning "福岡市"
  //    - "名古屋市中区栄3丁目" -> "名古屋市中区"
  //    - "大阪市北区梅田1-1" -> bare Osaka ward "北区"
  //    - "中区栄3丁目" -> "名古屋市中区" (via ward suffix after "市")
  const prefixCandidates = records.filter((r) => {
    if (r.city.length < 2) return false;
    if (cleaned.startsWith(r.city)) return true;
    if (osakaStripped.length >= 2 && osakaStripped.startsWith(r.city)) return true;
    const shiIdx = r.city.indexOf('市');
    if (shiIdx > 0 && shiIdx < r.city.length - 1) {
      const wardPart = r.city.slice(shiIdx + 1);
      if (wardPart.length >= 2 && cleaned.startsWith(wardPart)) return true;
    }
    return false;
  });
  if (prefixCandidates.length > 0) {
    const maxLen = prefixCandidates.reduce((m, r) => Math.max(m, r.city.length), 0);
    return prefixCandidates.filter((r) => r.city.length === maxLen);
  }

  // 5. Partial prefix for short stem queries (e.g. "新宿" -> "新宿区", "豊田" -> "豊田市")
  if (cleaned.length >= 2 && !cleaned.endsWith('区')) {
    const partial = records.filter((r) => r.city.startsWith(cleaned));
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
