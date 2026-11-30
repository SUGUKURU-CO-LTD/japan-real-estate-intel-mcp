import { describe, it, expect } from 'vitest';
import { analyzeArea } from '../src/tools/analyze_area.js';
import { forecastMarketTrend } from '../src/tools/forecast_market_trend.js';
import { mcpFetch } from '../src/tools/fetch.js';
import { detectArbitrageSignals } from '../src/tools/detect_arbitrage_signals.js';
import { discoverOpportunitiesTool } from '../src/tools/discover_opportunities.js';
import { assessPropertyRisk } from '../src/tools/assess_property_risk.js';
import { checkZoning } from '../src/tools/check_zoning.js';
import { getLoader, listAvailable } from '../src/data-loaders/index.js';
import { filterByCity } from '../src/data/loader.js';

describe('Data integrity regressions & 10-prefecture consistency (v8.2.0)', () => {
  it('fixes Tokyo Shinjuku land price, YoY change rate, aging rate, projection, and attribution', async () => {
    const areaRes = await analyzeArea({
      prefecture: '東京都',
      area: '新宿区',
      propertyType: 'mixed',
      focus: 'balanced',
      timeRange: '3y',
      output_mode: 'detailed',
    });

    expect(areaRes.landPricePerSqm).toBe(3525000);
    expect(areaRes.landPricePerSqm).toBeLessThan(100_000_000);
    expect(areaRes.priceChangeRate).toBe(1.5);
    expect(areaRes.attribution).not.toContain('愛知県警察');
    expect(areaRes.attribution).not.toContain('愛知県教育委員会');

    const landAxis = areaRes.axes.find((a) => a.axis === 'landPrice');
    expect(landAxis?.rawValue).toContain('¥3,525,000/㎡');
    expect(landAxis?.rawValue).toContain('+1.5%');

    const forecastRes = await forecastMarketTrend({
      prefecture: '東京都',
      city: '新宿区',
      horizon: '5y',
      output_mode: 'detailed',
    });

    expect(forecastRes.currentPricePerSqm).toBe(3525000);
    expect(forecastRes.projectedPricePerSqm).not.toBeNull();
    expect(forecastRes.projectedPricePerSqm!).toBeGreaterThan(3525000);
    expect(forecastRes.timeline[0]?.agingRate).toBe(19.5);
    expect(forecastRes.attribution).not.toContain('愛知県');
  });

  it('aligns Nagoya Naka-ku koji price across analyze_area, fetch, and detect_arbitrage_signals without 万円 unit error', async () => {
    const areaRes = await analyzeArea({
      prefecture: '愛知県',
      area: '名古屋市中区',
      propertyType: 'mixed',
      focus: 'balanced',
      timeRange: '3y',
      output_mode: 'detailed',
    });
    expect(areaRes.landPricePerSqm).toBe(2615000);

    const fetchRes = mcpFetch({ id: 'area:aichi:名古屋市中区' });
    expect(fetchRes.text).toContain('¥2,615,000/㎡');
    expect(fetchRes.text).toMatch(/平均取引価格: ¥[0-9,]+\/㎡（約[0-9,]+万円\/㎡）/);
    expect(fetchRes.text).not.toMatch(/平均取引価格: [0-9,]+万円\/㎡、/);

    const arbRes = await detectArbitrageSignals({
      prefecture: '愛知県',
      signalType: 'all',
      limit: 20,
      includeLive: false,
      output_mode: 'detailed',
    });
    const nakaItem = arbRes.items.find((i) => i.city === '名古屋市中区');
    expect(nakaItem).toBeDefined();
    expect(nakaItem?.koji).toBe(2615000);
  });

  it('disambiguates exact city names before substring fallback', () => {
    const osakaLoader = getLoader('osaka');
    const northWard = filterByCity(osakaLoader.getLandPrices(), '北区');
    if (northWard.length > 0) {
      expect(northWard.every((r) => r.city === '北区' || r.city.endsWith('市北区'))).toBe(true);
    }

    const aichiLoader = getLoader('aichi');
    const naka = filterByCity(aichiLoader.getLandPrices(), '中区');
    expect(naka.length).toBeGreaterThan(0);
    expect(naka.every((r) => r.city === '名古屋市中区')).toBe(true);
  });

  it('normalizes population, commercial, medical, and neighborhood fields across all 10 prefectures without NaN', () => {
    const keys = listAvailable();
    expect(keys.length).toBe(10);

    for (const key of keys) {
      const loader = getLoader(key);

      for (const p of loader.getPopulation()) {
        expect(Number.isFinite(p.population_2025)).toBe(true);
        expect(Number.isFinite(p.population_2020)).toBe(true);
        expect(Number.isFinite(p.households_2025)).toBe(true);
        expect(Number.isFinite(p.density_per_sqkm)).toBe(true);
        expect(Number.isFinite(p.aging_rate)).toBe(true);
      }

      for (const c of loader.getCommercialFacilities()) {
        expect(c.facility_name.length).toBeGreaterThan(0);
        expect(Number.isFinite(c.gfa_sqm)).toBe(true);
      }

      for (const m of loader.getMedicalFacilities()) {
        expect(m.facility_name.length).toBeGreaterThan(0);
        if (m.beds !== null) {
          expect(Number.isFinite(m.beds)).toBe(true);
        }
      }

      for (const n of loader.getNeighborhoods()) {
        expect(Number.isFinite(n.elderly_ratio)).toBe(true);
        expect(Number.isFinite(n.child_ratio)).toBe(true);
        expect(n.elderly_ratio === 0 || (n.elderly_ratio >= 1 && n.elderly_ratio <= 80)).toBe(true);
      }
    }
  });

  it('runs core Free tools cleanly across all 10 prefectures within realistic bounds', async () => {
    const keys = listAvailable();
    for (const key of keys) {
      const loader = getLoader(key);
      const city = loader.getCities()[0];
      expect(city).toBeTruthy();

      const area = await analyzeArea({
        prefecture: loader.displayName,
        area: city,
        propertyType: 'mixed',
        focus: 'balanced',
        timeRange: '3y',
        output_mode: 'compact',
      });
      expect(area.landPricePerSqm).toBeGreaterThan(10_000);
      expect(area.landPricePerSqm).toBeLessThan(100_000_000);
      if (key !== 'aichi') {
        expect(area.attribution).not.toContain('愛知県警察');
      }

      const forecast = await forecastMarketTrend({
        prefecture: loader.displayName,
        city,
        horizon: '5y',
        output_mode: 'compact',
      });
      expect(forecast.projectedPricePerSqm ?? 0).toBeGreaterThan(0);
      const firstAging = forecast.timeline[0]?.agingRate ?? 0;
      expect(firstAging).toBeGreaterThanOrEqual(5);
      expect(firstAging).toBeLessThanOrEqual(60);

      const opp = await discoverOpportunitiesTool({
        prefecture: loader.displayName,
        goal: 'investment',
        limit: 3,
        includeFreshness: false,
        useGeminiNarrative: false,
        output_mode: 'compact',
      });
      expect(opp.cards.length).toBeGreaterThan(0);

      const arb = await detectArbitrageSignals({
        prefecture: loader.displayName,
        signalType: 'all',
        limit: 5,
        includeLive: false,
        output_mode: 'compact',
      });
      expect(arb.scannedCities).toBeGreaterThan(0);

      const risk = assessPropertyRisk({
        prefecture: loader.displayName,
        address: city,
        riskTypes: ['all'],
        output_mode: 'compact',
      });
      expect(Number.isFinite(risk.overallRiskScore)).toBe(true);

      const zoning = await checkZoning({
        prefecture: loader.displayName,
        city,
        proposedUse: 'residential',
        proposedHeightM: 12,
        output_mode: 'compact',
      });
      expect(zoning.primaryZoneType.length).toBeGreaterThan(0);
    }
  });

  it('prevents umbrella aliases, sparse-year spikes, mixed floor-area false discounts, and ¥0/㎡ summary labels', async () => {
    const aichiArb = await detectArbitrageSignals({
      prefecture: '愛知県',
      limit: 50,
      includeLive: false,
      output_mode: 'detailed',
    });
    expect(aichiArb.items.some((i) => i.city === '名古屋市')).toBe(false);

    const nakamura = aichiArb.items.find((i) => i.city === '名古屋市中村区');
    expect(nakamura).toBeDefined();
    expect(nakamura!.transactionKojiRatio).toBeLessThan(2.75);

    const naka = aichiArb.items.find((i) => i.city === '名古屋市中区');
    if (naka && naka.assessmentGap >= 0) {
      expect(naka.interpretation).not.toContain('路線価を下回る');
    }

    for (const pref of ['東京都', '大阪府']) {
      const res = await detectArbitrageSignals({
        prefecture: pref,
        limit: 50,
        includeLive: false,
        output_mode: 'detailed',
      });
      for (const item of res.items) {
        if (item.transactionKojiRatio < 0.45) {
          expect(item.signal).not.toBe('discount');
        }
      }
    }

    const saitamaWest = await analyzeArea({
      prefecture: '埼玉県',
      area: 'さいたま市西区',
      propertyType: 'mixed',
      focus: 'balanced',
      timeRange: '3y',
      output_mode: 'compact',
    });
    expect(saitamaWest.summary).toContain('地価 データ未収録');
    expect(saitamaWest.summary).not.toContain('地価 ¥0/㎡');
  });
});
