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

export function filterByCity<T extends { city: string }>(records: T[], city: string): T[] {
  const target = city.trim();
  if (!target) return records;

  const exact = records.filter((r) => r.city === target);
  if (exact.length > 0) return exact;

  const suffix = records.filter(
    (r) =>
      r.city.length >= 2 &&
      (r.city.endsWith(`市${target}`) ||
        r.city.endsWith(`郡${target}`) ||
        target.endsWith(r.city)),
  );
  if (suffix.length > 0) return suffix;

  return records.filter((r) => r.city.includes(target) || target.includes(r.city));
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
