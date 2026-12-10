import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Papa from 'papaparse';
import * as topojsonClient from 'topojson-client';
import type { FeatureCollection } from 'geojson';
import { resolveStaticCityAlias } from '../prefecture/location-normalizer.js';
import type {
  PrefectureLoader,
  LoaderCapabilities,
  LatLng,
  ZoningRecord,
  VacancyRecord,
  PopulationProjectionRecord,
  RosenkaRecord,
  LandPriceRecord,
  TransactionRecord,
  PopulationRecord,
  EarthquakeRecord,
  HumanFlowRecord,
  SchoolDistrictRecord,
  CorporateLocationRecord,
  CrimeStatsRecord,
  PlateauBuildingRecord,
  TransportRecord,
  CommercialFacilityRecord,
  MedicalFacilityRecord,
  NeighborhoodRecord,
} from './types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_ROOT = resolve(__dirname, '..', '..', 'data');

const cache = new Map<string, unknown>();

function memo<T>(key: string, loader: () => T): T {
  if (cache.has(key)) return cache.get(key) as T;
  const value = loader();
  cache.set(key, value);
  return value;
}

export abstract class BaseLoader implements PrefectureLoader {
  abstract readonly key: string;
  abstract readonly displayName: string;
  abstract readonly isoCode: string;
  abstract readonly capabilities: LoaderCapabilities;

  protected abstract readonly geocodeMap: Record<string, LatLng>;

  protected get dataDir(): string {
    return resolve(DATA_ROOT, this.key);
  }

  protected dataPath(filename: string): string {
    return resolve(this.dataDir, filename);
  }

  protected fileExists(filename: string): boolean {
    return existsSync(this.dataPath(filename));
  }

  protected loadCsv<T>(filename: string): T[] {
    return memo(`${this.key}:csv:${filename}`, () => {
      const path = this.dataPath(filename);
      if (!existsSync(path)) return [];
      const raw = readFileSync(path, 'utf-8').replace(/^\uFEFF/, '');
      const result = Papa.parse<T>(raw, {
        header: true,
        dynamicTyping: true,
        skipEmptyLines: true,
      });
      return result.data;
    });
  }

  protected loadJson<T>(filename: string, fallback: T): T {
    return memo(`${this.key}:json:${filename}`, () => {
      const path = this.dataPath(filename);
      if (!existsSync(path)) return fallback;
      const raw = readFileSync(path, 'utf-8').replace(/^\uFEFF/, '');
      return JSON.parse(raw) as T;
    });
  }

  protected loadGeoJson(filename: string): FeatureCollection {
    return this.loadJson<FeatureCollection>(filename, { type: 'FeatureCollection', features: [] });
  }

  protected loadTopoJson(filename: string, objectName: string): FeatureCollection {
    return memo(`${this.key}:topojson:${filename}:${objectName}`, () => {
      const path = this.dataPath(filename);
      if (!existsSync(path)) return { type: 'FeatureCollection' as const, features: [] };
      const raw = readFileSync(path, 'utf-8').replace(/^\uFEFF/, '');
      const topo = JSON.parse(raw);
      if (!topo.objects?.[objectName]) return { type: 'FeatureCollection' as const, features: [] };
      return topojsonClient.feature(topo, topo.objects[objectName]) as unknown as FeatureCollection;
    });
  }

  geocode(address: string): LatLng | undefined {
    const trimmed = address.trim();
    if (!trimmed) return undefined;

    // Match longest keys first so specific wards (e.g. "名古屋市中区") win over umbrella keys ("名古屋市")
    const entries = Object.entries(this.geocodeMap).sort(([a], [b]) => b.length - a.length);
    for (const [key, value] of entries) {
      if (key === this.displayName) continue;
      if (trimmed.includes(key)) return value;
    }

    // Fallback: resolve Romaji city names and famous districts (e.g. "Shinjuku-ku", "六本木", "栄", "梅田")
    const aliasCity = resolveStaticCityAlias(this.key, trimmed);
    if (aliasCity) {
      if (this.geocodeMap[aliasCity]) return this.geocodeMap[aliasCity];
      for (const [key, value] of entries) {
        if (key === this.displayName) continue;
        if (key.includes(aliasCity) || aliasCity.includes(key)) return value;
      }
    }

    // Umbrella city fallback (e.g. "大阪市", "札幌市", "福岡市")
    if (trimmed.endsWith('市')) {
      const prefixMatch = entries.find(([key]) => key !== this.displayName && key.startsWith(trimmed));
      if (prefixMatch) return prefixMatch[1];
    }

    // Prefecture-level fallback only if exact prefecture name was given
    if (trimmed === this.displayName && this.geocodeMap[this.displayName]) {
      return this.geocodeMap[this.displayName];
    }

    return undefined;
  }

  reverseGeocode(lat: number, lng: number): string | undefined {
    let closest: string | undefined;
    let minDist = Infinity;
    for (const [key, value] of Object.entries(this.geocodeMap)) {
      const d = Math.hypot(value.lat - lat, value.lng - lng);
      if (d < minDist) {
        minDist = d;
        closest = key;
      }
    }
    return minDist < 0.15 ? closest : undefined;
  }

  abstract getLandPrices(): LandPriceRecord[];
  abstract getTransactions(): TransactionRecord[];
  abstract getPopulation(): PopulationRecord[];
  abstract getEarthquakeData(): EarthquakeRecord[];
  abstract getFloodZones(): FeatureCollection;
  abstract getLandslideZones(): FeatureCollection;
  abstract getMunicipalities(): FeatureCollection;
  abstract getHumanFlow(): HumanFlowRecord[];
  abstract getSchoolDistricts(): SchoolDistrictRecord[];
  abstract getCorporateLocations(): CorporateLocationRecord[];
  abstract getCrimeStats(): CrimeStatsRecord[];
  abstract getPlateauBuildings(): PlateauBuildingRecord[];
  abstract getTransport(): TransportRecord[];
  abstract getCommercialFacilities(): CommercialFacilityRecord[];
  abstract getMedicalFacilities(): MedicalFacilityRecord[];

  getNeighborhoods(): NeighborhoodRecord[] {
    return this.loadNormalizedNeighborhoods();
  }

  protected normalizePercent(value: unknown): number {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return num > 0 && num < 1 ? Math.round(num * 1000) / 10 : Math.round(num * 10) / 10;
  }

  protected loadNormalizedNeighborhoods(): NeighborhoodRecord[] {
    return memo(`${this.key}:normalized_neighborhoods`, () => {
      const raw = this.loadCsv<Record<string, unknown>>('neighborhoods.csv');
      return raw.map((r) => {
        const hasRatio = r.elderly_ratio !== undefined && r.elderly_ratio !== '';
        const hasChild = r.child_ratio !== undefined && r.child_ratio !== '';
        return {
          city: String(r.city ?? ''),
          district: String(r.district ?? ''),
          neighborhood: String(r.neighborhood ?? r.district ?? ''),
          population: Number(r.population ?? 0) || 0,
          households: Number(r.households ?? 0) || 0,
          pop_density_sqkm: Number(r.pop_density_sqkm ?? 0) || 0,
          avg_age: Number(r.avg_age ?? 0) || 0,
          child_ratio: hasChild ? this.normalizePercent(r.child_ratio) : 0,
          elderly_ratio: hasRatio ? this.normalizePercent(r.elderly_ratio) : 0,
          daytime_pop_ratio: Number(r.daytime_pop_ratio ?? 1) || 1,
        };
      });
    });
  }

  protected loadNormalizedPopulation(): PopulationRecord[] {
    return memo(`${this.key}:normalized_population`, () => {
      const raw = this.loadCsv<Record<string, unknown>>('population.csv');
      return raw.map((r) => {
        const pop2025 = Number(r.population_2025 ?? r.population ?? 0) || 0;
        const changeRate = Number(r.change_rate);
        const pop2020 =
          r.population_2020 !== undefined && r.population_2020 !== ''
            ? Number(r.population_2020) || 0
            : Number.isFinite(changeRate) && changeRate !== -100
              ? Math.round(pop2025 / (1 + changeRate / 100))
              : pop2025;
        const hh2025 = Number(r.households_2025 ?? r.households ?? 0) || 0;
        const hh2020 = Number(r.households_2020 ?? r.households ?? 0) || 0;
        return {
          city: String(r.city ?? ''),
          population_2020: pop2020,
          population_2025: pop2025,
          households_2020: hh2020,
          households_2025: hh2025,
          density_per_sqkm: Number(r.density_per_sqkm ?? r.density ?? 0) || 0,
          aging_rate: Number(r.aging_rate ?? 0) || 0,
        };
      });
    });
  }

  protected loadNormalizedCommercial(): CommercialFacilityRecord[] {
    return memo(`${this.key}:normalized_commercial`, () => {
      const typeMap: Record<string, CommercialFacilityRecord['type']> = {
        mall: 'mall',
        shopping_mall: 'mall',
        sc: 'sc',
        cvs: 'cvs',
        convenience_store: 'cvs',
        drugstore: 'drugstore',
        fast_food: 'fast_food',
        cafe: 'cafe',
        supermarket: 'supermarket',
      };
      const raw = this.loadCsv<Record<string, unknown>>('commercial_facilities.csv');
      return raw.map((r) => {
        const rawType = String(r.type ?? r.facility_type ?? 'mall').toLowerCase();
        return {
          city: String(r.city ?? ''),
          district: String(r.district ?? ''),
          facility_name: String(r.facility_name ?? ''),
          type: typeMap[rawType] ?? 'mall',
          chain_brand: String(r.chain_brand ?? ''),
          lat: Number(r.lat ?? 0) || 0,
          lng: Number(r.lng ?? 0) || 0,
          gfa_sqm: Number(r.gfa_sqm ?? r.floor_area_sqm ?? 0) || 0,
        };
      });
    });
  }

  protected loadNormalizedMedical(): MedicalFacilityRecord[] {
    return memo(`${this.key}:normalized_medical`, () => {
      const validTypes = new Set<MedicalFacilityRecord['type']>([
        'hospital',
        'clinic',
        'pharmacy',
        'dental',
        'elderly_care',
      ]);
      const raw = this.loadCsv<Record<string, unknown>>('medical_facilities.csv');
      return raw.map((r) => {
        const bedsRaw = r.beds ?? r.bed_count;
        const beds =
          bedsRaw !== undefined && bedsRaw !== null && bedsRaw !== '' && Number.isFinite(Number(bedsRaw))
            ? Number(bedsRaw)
            : null;
        const name = String(r.facility_name ?? r.hospital_name ?? '');
        const rawType = String(r.type ?? '').toLowerCase() as MedicalFacilityRecord['type'];
        const inferredType: MedicalFacilityRecord['type'] = validTypes.has(rawType)
          ? rawType
          : (beds !== null && beds >= 20) || name.includes('病院') || name.includes('センター')
            ? 'hospital'
            : 'clinic';
        return {
          city: String(r.city ?? ''),
          district: String(r.district ?? ''),
          facility_name: name,
          type: inferredType,
          lat: Number(r.lat ?? 0) || 0,
          lng: Number(r.lng ?? 0) || 0,
          beds,
        };
      });
    });
  }

  getZoning(): ZoningRecord[] {
    return this.loadCsv('zoning.csv');
  }
  getVacancy(): VacancyRecord[] {
    return this.loadCsv('vacancy.csv');
  }
  getPopulationProjection(): PopulationProjectionRecord[] {
    return this.loadCsv('population_projection.csv');
  }
  getRosenka(): RosenkaRecord[] {
    return this.loadCsv('rosenka.csv');
  }

  getCities(): string[] {
    return Object.keys(this.geocodeMap).filter((k) => k !== this.displayName);
  }

  getMunicipalityPins(): Record<string, [number, number]> {
    const m: Record<string, [number, number]> = {};
    for (const [name, ll] of Object.entries(this.geocodeMap)) {
      if (name === this.displayName) continue;
      m[name] = [ll.lat, ll.lng];
    }
    return m;
  }

  getDefaultMapView(): { center: [number, number]; zoom: number } {
    const coords = Object.entries(this.geocodeMap)
      .filter(([k]) => k !== this.displayName)
      .map(([, ll]) => ll);
    if (coords.length === 0) return { center: [35.6812, 139.7671], zoom: 10 };
    let lat = 0;
    let lng = 0;
    for (const ll of coords) {
      lat += ll.lat;
      lng += ll.lng;
    }
    lat /= coords.length;
    lng /= coords.length;
    let maxSpan = 0;
    for (const ll of coords) {
      const span = Math.abs(ll.lat - lat) + Math.abs(ll.lng - lng);
      if (span > maxSpan) maxSpan = span;
    }
    const zoom =
      maxSpan > 0.55 ? 9 : maxSpan > 0.38 ? 10 : maxSpan > 0.24 ? 11 : maxSpan > 0.14 ? 12 : 13;
    return { center: [lat, lng], zoom };
  }
}
