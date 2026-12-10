import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import request from 'supertest';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import type { Express } from 'express';
import { createServer } from '../src/server.js';
import { resolvePrefecture, assertSupportedPrefecture } from '../src/prefecture/resolver.js';
import { resolveLocation } from '../src/prefecture/location-normalizer.js';
import { InvalidPrefectureError } from '../src/errors.js';
import { mcpSearch } from '../src/tools/search.js';
import { mcpFetch } from '../src/tools/fetch.js';
import { resetCatalog } from '../src/search/index.js';
import { getLandPriceResource } from '../src/resources/land_price.js';
import { getFloodResource } from '../src/resources/flood.js';
import { getPopulationResource } from '../src/resources/population.js';
import { completePrefecture, completeArea } from '../src/completion/area-completion.js';
import { generateAreaReport } from '../src/tools/generate_area_report.js';
import { simulateLeveragedCashflow } from '../src/analysis/leveraged_cashflow.js';

describe('Prefecture & location normalization (EN / Romaji / districts / inference)', () => {
  it('resolves English prefecture suffixes, macrons, and compact ISO codes', () => {
    expect(resolvePrefecture('Tokyo Prefecture')).toBe('tokyo');
    expect(resolvePrefecture('Tokyo-to')).toBe('tokyo');
    expect(resolvePrefecture('Tōkyō')).toBe('tokyo');
    expect(resolvePrefecture('Osaka-fu')).toBe('osaka');
    expect(resolvePrefecture('Osaka Prefecture')).toBe('osaka');
    expect(resolvePrefecture('Aichi-ken')).toBe('aichi');
    expect(resolvePrefecture('Hokkaido Prefecture')).toBe('hokkaido');
    expect(resolvePrefecture('Hyōgo')).toBe('hyogo');
    expect(resolvePrefecture('JP13')).toBe('tokyo');
    expect(() => assertSupportedPrefecture('Okinawa Prefecture')).toThrow(InvalidPrefectureError);
  });

  it('infers prefecture when omitted/defaulted and resolves Romaji & famous districts', () => {
    const shibuya = resolveLocation('愛知県', '渋谷区');
    expect(shibuya.prefKey).toBe('tokyo');
    expect(shibuya.area).toBe('渋谷区');
    expect(shibuya.matched).toBe(true);

    const roppongi = resolveLocation('愛知県', '東京都港区六本木');
    expect(roppongi.prefKey).toBe('tokyo');
    expect(roppongi.area).toBe('港区');
    expect(roppongi.matched).toBe(true);

    const shinjukuEn = resolveLocation('Tokyo', 'Shinjuku-ku');
    expect(shinjukuEn.prefKey).toBe('tokyo');
    expect(shinjukuEn.area).toBe('新宿区');
    expect(shinjukuEn.matched).toBe(true);

    const umeda = resolveLocation('大阪府', '梅田');
    expect(umeda.prefKey).toBe('osaka');
    expect(umeda.area).toBe('北区');
    expect(umeda.matched).toBe(true);

    const sakae = resolveLocation('愛知県', '栄');
    expect(sakae.prefKey).toBe('aichi');
    expect(sakae.area).toBe('名古屋市中区');
    expect(sakae.matched).toBe(true);

    const tenjin = resolveLocation(undefined, '天神');
    expect(tenjin.prefKey).toBe('fukuoka');
    expect(tenjin.area).toBe('福岡市中央区');

    const sannomiya = resolveLocation('兵庫県', '三宮');
    expect(sannomiya.prefKey).toBe('hyogo');
    expect(sannomiya.area).toBe('神戸市中央区');

    // Umbrella designated-city query stays intact for city-wide zoning lookup
    const osakaCity = resolveLocation('大阪府', '大阪市');
    expect(osakaCity.prefKey).toBe('osaka');
    expect(osakaCity.area).toBe('大阪市');

    // Embedded unsupported prefecture still rejects cleanly (both JA and EN)
    expect(() => resolveLocation('愛知県', '沖縄県那覇市')).toThrow(InvalidPrefectureError);
    expect(() => resolveLocation(undefined, 'Naha, Okinawa')).toThrow(InvalidPrefectureError);
    expect(() => resolveLocation(undefined, 'Hiroshima, Japan')).toThrow(InvalidPrefectureError);
    expect(() => resolveLocation(undefined, 'Sendai, Miyagi')).toThrow(InvalidPrefectureError);
    expect(() => resolveLocation('愛知県', 'Okinawa Prefecture')).toThrow(InvalidPrefectureError);

    // Compound Romaji, station names, and prefecture-prefixed wards must not lose prefix tokens
    expect(resolveLocation('Osaka', 'Higashi-Osaka').area).toBe('東大阪市');
    expect(resolveLocation('Osaka', 'Shin-Osaka').area).toBe('淀川区');
    expect(resolveLocation('Osaka', 'Osaka Station').area).toBe('北区');
    expect(resolveLocation('Osaka', 'Fukushima-ku').area).toBe('福島区');
    expect(resolveLocation('Kyoto', 'Kyoto Station').area).toBe('京都市下京区');
    expect(resolveLocation('Kyoto', '岡崎').area).toBe('京都市左京区');
    expect(resolveLocation('Tokyo', 'Tokyo Station').area).toBe('千代田区');
    expect(resolveLocation('Kanagawa', 'Kanagawa-ku').area).toBe('横浜市神奈川区');
    expect(resolveLocation('Kanagawa', 'Higashi-Kanagawa').area).toBe('横浜市神奈川区');
    expect(resolveLocation('Hyogo', 'Hyogo-ku').area).toBe('神戸市兵庫区');
    expect(resolveLocation('Saitama', 'Saitama-Shintoshin').area).toBe('さいたま市中央区');
    expect(resolveLocation('Aichi', 'Nagoya Station').area).toBe('名古屋市中村区');
    expect(resolveLocation('Chiba', '海浜幕張').area).toBe('千葉市美浜区');

    // Explicit Aichi queries for Nagoya districts (丸の内, 伏見) must not be hijacked to Tokyo/Kyoto
    const aichiMarunouchi = resolveLocation('愛知県', '丸の内');
    expect(aichiMarunouchi.prefKey).toBe('aichi');
    expect(aichiMarunouchi.area).toBe('名古屋市中区');
    const aichiFushimi = resolveLocation('愛知県', '伏見');
    expect(aichiFushimi.prefKey).toBe('aichi');
    expect(aichiFushimi.area).toBe('名古屋市中区');
    const nagoyaMarunouchi = resolveLocation('愛知県', '名古屋市丸の内');
    expect(nagoyaMarunouchi.prefKey).toBe('aichi');
    expect(nagoyaMarunouchi.area).toBe('名古屋市中区');
  });
});

describe('Bilingual search, guarded fetch, resources, and completions', () => {
  it('finds Japanese areas from Romaji, compound station names, and famous district queries', () => {
    resetCatalog();
    const shibuya = mcpSearch({ query: 'Shibuya' });
    expect(shibuya.results.some((r) => r.id === 'area:tokyo:渋谷区')).toBe(true);

    const umeda = mcpSearch({ query: 'Umeda' });
    expect(umeda.results.some((r) => r.id === 'area:osaka:北区')).toBe(true);

    const roppongi = mcpSearch({ query: '六本木' });
    expect(roppongi.results.some((r) => r.id === 'area:tokyo:港区')).toBe(true);

    const shinOsaka = mcpSearch({ query: 'Shin-Osaka' });
    expect(shinOsaka.results[0]?.id).toBe('area:osaka:淀川区');

    const tokyoStation = mcpSearch({ query: 'Tokyo Station' });
    expect(tokyoStation.results[0]?.id).toBe('area:tokyo:千代田区');

    const flood = mcpSearch({ query: 'flood risk' });
    expect(flood.results.some((r) => r.id === 'tool:assess_property_risk')).toBe(true);
  });

  it('rejects unsupported prefectures in mcpFetch & resources, and supports Romaji in resources & completions', () => {
    expect(() => mcpFetch({ id: 'area:okinawa:那覇市' })).toThrow(InvalidPrefectureError);
    expect(() => mcpFetch({ id: 'pref:okinawa' })).toThrow(InvalidPrefectureError);
    expect(() => mcpFetch({ id: 'data:land_price:okinawa' })).toThrow(InvalidPrefectureError);
    expect(mcpFetch({ id: 'area:tokyo' }).metadata.prefecture).toBe('tokyo');

    expect(() => getLandPriceResource('okinawa', '那覇市')).toThrow(InvalidPrefectureError);
    expect(() => getFloodResource('okinawa', '全体')).toThrow(InvalidPrefectureError);
    expect(() => getPopulationResource('okinawa', '全体')).toThrow(InvalidPrefectureError);

    const lpTokyo = JSON.parse(getLandPriceResource('tokyo', 'Shinjuku')) as {
      city?: string;
      recordCount?: number;
    };
    expect(lpTokyo.city).toBe('新宿区');
    expect(lpTokyo.recordCount).toBeGreaterThan(0);

    const popTokyo = JSON.parse(getPopulationResource('tokyo', 'Shinjuku')) as {
      city?: string;
      population_2025?: number;
    };
    expect(popTokyo.city).toBe('新宿区');
    expect(popTokyo.population_2025).toBeGreaterThan(0);

    expect(completePrefecture('tok')).toContain('東京都');
    expect(completePrefecture('osa')).toContain('大阪府');
    expect(completeArea('Umeda', { arguments: { prefecture: 'Osaka' } })).toContain('北区');
    expect(completeArea('Tenjin', { arguments: { prefecture: 'Fukuoka' } })).toContain('福岡市中央区');
  });
});

describe('End-to-end tool usability, schema completeness, and Free-tier guidance', () => {
  let freeClient: Client;
  let proClient: Client;

  beforeAll(async () => {
    const freeServer = createServer('free', 'ephemeral:usability-free-test');
    freeClient = new Client({ name: 'free-usability-test', version: '1.0.0' });
    const [fct, fst] = InMemoryTransport.createLinkedPair();

    const proServer = createServer('enterprise');
    proClient = new Client({ name: 'pro-usability-test', version: '1.0.0' });
    const [pct, pst] = InMemoryTransport.createLinkedPair();

    await Promise.all([
      freeServer.connect(fst),
      freeClient.connect(fct),
      proServer.connect(pst),
      proClient.connect(pct),
    ]);
  });

  afterAll(async () => {
    await Promise.all([freeClient.close(), proClient.close()]);
  });

  it('every inputSchema property (including nested objects and array items) across all 16 tools has a non-empty description', async () => {
    const { tools } = await freeClient.listTools();
    expect(tools).toHaveLength(16);
    function assertDescribed(toolName: string, schema: Record<string, unknown>, path: string) {
      if (path) {
        expect(
          typeof schema.description === 'string' && schema.description.trim().length > 0,
          `Tool "${toolName}" schema path "${path}" is missing a description`,
        ).toBe(true);
      }
      const props = schema.properties as Record<string, Record<string, unknown>> | undefined;
      if (props) {
        for (const [paramName, sub] of Object.entries(props)) {
          assertDescribed(toolName, sub, path ? `${path}.${paramName}` : paramName);
        }
      }
      const items = schema.items as Record<string, unknown> | undefined;
      if (items) {
        assertDescribed(toolName, items, `${path}[]`);
      }
    }
    for (const tool of tools) {
      assertDescribed(tool.name, (tool.inputSchema ?? {}) as Record<string, unknown>, '');
    }
  });

  it('tools/list JSON payload is compact (<= 48,000 bytes) and Smart Freemium allows all 16 tools & 6 prompts on Free while gating Pro exports', async () => {
    const list = await freeClient.listTools();
    const listBytes = Buffer.byteLength(JSON.stringify(list), 'utf8');
    expect(listBytes).toBeLessThanOrEqual(48_000);

    const { tools } = list;
    // None of the tools should carry misleading hard-block "[Pro tier" or "(Pro)" prefixes
    for (const t of tools) {
      expect(t.title).not.toContain('(Pro)');
      expect(t.description).not.toContain('[Pro tier');
    }
    // Export-capable tools disclose that PDF/XLSX/CSV export requires Pro
    expect(tools.find((x) => x.name === 'generate_area_report')?.description).toContain('Pro');
    expect(tools.find((x) => x.name === 'compare_prefectures')?.description).toContain('Pro');
    expect(tools.find((x) => x.name === 'optimize_portfolio')?.description).toContain('Pro');

    // All 6 prompts work on Free tier
    const { prompts } = await freeClient.listPrompts();
    expect(prompts).toHaveLength(6);
    for (const p of prompts) {
      const res = await freeClient.getPrompt({ name: p.name, arguments: {} });
      expect(res.messages.length).toBeGreaterThan(0);
    }

    // On-screen analysis for compare_prefectures works on Free
    const freeCompare = await freeClient.callTool({
      name: 'compare_prefectures',
      arguments: { prefectures: ['Tokyo', 'Osaka'] },
    });
    expect(freeCompare.isError).not.toBe(true);
    expect(freeCompare.structuredContent).toBeDefined();

    // Pro export (xlsx) is gated with bilingual Free alternative
    const blocked = await freeClient.callTool({
      name: 'compare_prefectures',
      arguments: { prefectures: ['Tokyo', 'Osaka'], exportFormat: 'xlsx' },
    });
    expect(blocked.isError).toBe(true);
    const text = (blocked.content as Array<{ text?: string }>)[0]?.text ?? '';
    expect(text).toContain('利用できません');
    expect(text).toContain('exportFormat');
    expect(text).toContain('https://realestate-mcp.jp');
  });

  it('generate_area_report uses filterByCity and resolvedArea for Romaji/PDF, and leveraged_cashflow warns on balloon repayment', async () => {
    const shinjukuPdf = await generateAreaReport({
      prefecture: 'Tokyo',
      area: 'Shinjuku',
      purpose: 'investment',
      includeCharts: true,
      format: 'pdf',
      includeTransactionComparables: true,
      includeLinearImpact: false,
    });
    expect(shinjukuPdf.markdownReport).toContain('新宿区');
    expect(shinjukuPdf.pdfBase64).toBeTruthy();
    const pdfBuf = Buffer.from(shinjukuPdf.pdfBase64!, 'base64');
    expect(pdfBuf.subarray(0, 5).toString('latin1')).toBe('%PDF-');

    // Balloon repayment: interestOnlyYears >= termYears with debt -> red flag + recommendation
    const balloon = await simulateLeveragedCashflow({
      prefecture: '東京都',
      city: '新宿区',
      propertyType: 'mansion',
      askingPrice: 50_000_000,
      purchaseCost: 0,
      renovationCost: 0,
      landValueRatio: 0.4,
      annualRent: 3_600_000,
      otherIncomeAnnual: 0,
      vacancyRate: 0.05,
      operatingExpenseAnnual: 300_000,
      propertyTaxAnnual: 150_000,
      annualCapex: 0,
      loan: {
        ltvPct: 70,
        interestRatePct: 2.0,
        termYears: 10,
        paymentType: 'equal_payment',
        interestOnlyYears: 10,
      },
      assumptions: {
        simulationYears: 10,
        rentGrowthPct: 0,
        expenseGrowthPct: 0,
        exitCostPct: 3,
        marginalTaxRatePct: 20,
      },
      output_mode: 'compact',
    });
    expect(balloon.yearlyRows.every((r) => r.principalPayment === 0)).toBe(true);
    expect(balloon.redFlags.some((f) => f.includes('バルーン'))).toBe(true);
    expect(balloon.recommendations.some((r) => r.includes('元金据置'))).toBe(true);

    // 100% cash purchase (ltvPct: 0) must NOT emit a false-positive balloon red flag
    const allCash = await simulateLeveragedCashflow({
      prefecture: '東京都',
      city: '新宿区',
      propertyType: 'mansion',
      askingPrice: 50_000_000,
      purchaseCost: 0,
      renovationCost: 0,
      landValueRatio: 0.4,
      annualRent: 3_600_000,
      otherIncomeAnnual: 0,
      vacancyRate: 0.05,
      operatingExpenseAnnual: 300_000,
      propertyTaxAnnual: 150_000,
      annualCapex: 0,
      loan: {
        ltvPct: 0,
        interestRatePct: 2.0,
        termYears: 10,
        paymentType: 'equal_payment',
        interestOnlyYears: 10,
      },
      assumptions: {
        simulationYears: 10,
        rentGrowthPct: 0,
        expenseGrowthPct: 0,
        exitCostPct: 3,
        marginalTaxRatePct: 20,
      },
      output_mode: 'compact',
    });
    expect(allCash.redFlags.some((f) => f.includes('バルーン'))).toBe(false);
  });

  it('analyze_area works seamlessly for English/Romaji, omitted prefecture, and famous districts', async () => {
    const enRes = await freeClient.callTool({
      name: 'analyze_area',
      arguments: { prefecture: 'Tokyo Prefecture', area: 'Shinjuku' },
    });
    expect(enRes.isError).not.toBe(true);
    const enSc = enRes.structuredContent as {
      prefecture: string;
      area: string;
      compositeScore: number;
      landPricePerSqm: number;
    };
    expect(enSc.prefecture).toBe('東京都');
    expect(enSc.area).toBe('新宿区');
    expect(enSc.compositeScore).toBeGreaterThan(50);
    expect(enSc.landPricePerSqm).toBeGreaterThan(0);

    const noPrefRes = await freeClient.callTool({
      name: 'analyze_area',
      arguments: { area: '渋谷区' },
    });
    const noPrefSc = noPrefRes.structuredContent as {
      prefecture: string;
      area: string;
      landPricePerSqm: number;
    };
    expect(noPrefSc.prefecture).toBe('東京都');
    expect(noPrefSc.area).toBe('渋谷区');
    expect(noPrefSc.landPricePerSqm).toBeGreaterThan(0);

    const umedaRes = await freeClient.callTool({
      name: 'analyze_area',
      arguments: { prefecture: '大阪府', area: '梅田' },
    });
    const umedaSc = umedaRes.structuredContent as {
      prefecture: string;
      area: string;
      landPricePerSqm: number;
    };
    expect(umedaSc.prefecture).toBe('大阪府');
    expect(umedaSc.area).toBe('北区');
    expect(umedaSc.landPricePerSqm).toBeGreaterThan(0);

    // "大阪市" must aggregate Osaka City wards rather than colliding with "東大阪市" (both price and composite score)
    const osakaCityRes = await freeClient.callTool({
      name: 'analyze_area',
      arguments: { prefecture: '大阪府', area: '大阪市' },
    });
    const higashiOsakaRes = await freeClient.callTool({
      name: 'analyze_area',
      arguments: { prefecture: '大阪府', area: '東大阪市' },
    });
    const osakaCitySc = osakaCityRes.structuredContent as {
      landPricePerSqm: number;
      axes: Array<{ rawValue: string }>;
    };
    const higashiOsakaSc = higashiOsakaRes.structuredContent as {
      landPricePerSqm: number;
      axes: Array<{ rawValue: string }>;
    };
    expect(osakaCitySc.landPricePerSqm).toBeGreaterThan(higashiOsakaSc.landPricePerSqm);
    expect(osakaCitySc.axes[0]?.rawValue).not.toBe(higashiOsakaSc.axes[0]?.rawValue);

    // "堺市北区" must NOT falsely inherit Osaka City "北区" (Umeda ¥12M+/sqm)
    const sakaiKitaRes = await freeClient.callTool({
      name: 'analyze_area',
      arguments: { prefecture: '大阪府', area: '堺市北区' },
    });
    const sakaiKitaSc = sakaiKitaRes.structuredContent as { landPricePerSqm: number };
    expect(sakaiKitaSc.landPricePerSqm).toBeLessThan(1_000_000);

    // Whitespace-only area must not fabricate prefecture-wide land price
    const blankRes = await freeClient.callTool({
      name: 'analyze_area',
      arguments: { prefecture: '東京都', area: '   ' },
    });
    const blankSc = blankRes.structuredContent as { landPricePerSqm: number; compositeScore: number };
    expect(blankSc.landPricePerSqm).toBe(0);
    expect(blankSc.compositeScore).toBe(0);

    const unknownRes = await freeClient.callTool({
      name: 'analyze_area',
      arguments: { prefecture: '東京都', area: '架空市' },
    });
    const unknownSc = unknownRes.structuredContent as { summary: string };
    expect(unknownSc.summary).toContain('未一致');
    expect(unknownSc.summary).toContain('search');
  });

  it('prevents Osaka collision in macro/purchase review, fixes Fukuoka zoning compliance & compare_prefectures', async () => {
    const macroOsaka = await proClient.callTool({
      name: 'get_real_estate_macro_snapshot',
      arguments: { prefecture: '大阪府', area: '大阪市', includeExternalSeries: false },
    });
    const macroHigashi = await proClient.callTool({
      name: 'get_real_estate_macro_snapshot',
      arguments: { prefecture: '大阪府', area: '東大阪市', includeExternalSeries: false },
    });
    const moSc = macroOsaka.structuredContent as { landPrice: { medianLatestPerSqm: number } };
    const mhSc = macroHigashi.structuredContent as { landPrice: { medianLatestPerSqm: number } };
    expect(moSc.landPrice.medianLatestPerSqm).toBeGreaterThan(mhSc.landPrice.medianLatestPerSqm);

    const prOsaka = await proClient.callTool({
      name: 'review_purchase_recommendation',
      arguments: {
        prefecture: '大阪府',
        city: '大阪市',
        askingPrice: 50_000_000,
        exclusiveAreaSqm: 60,
      },
    });
    const prSc = prOsaka.structuredContent as { keyNumbers: { kojiPricePerSqm: number } };
    expect(prSc.keyNumbers.kojiPricePerSqm).toBeGreaterThan(1_000_000);

    // Fukuoka Hakata compliance audit must match Fukuoka's zoning record (準住居地域 80%/300%), not residential fallback
    const fukuokaZoning = await freeClient.callTool({
      name: 'check_zoning',
      arguments: {
        prefecture: '福岡県',
        city: '福岡市博多区',
        proposedUse: 'commercial',
        siteAreaSqm: 200,
        proposedBuildingAreaSqm: 140,
        proposedTotalFloorAreaSqm: 600,
        proposedHeightM: 20,
        proposedFloors: 6,
        frontRoadWidthM: 12,
      },
    });
    const fzSc = fukuokaZoning.structuredContent as {
      primaryZoneType: string;
      complianceAudit?: { useCompliant: boolean; coverageRatioCompliant: boolean; floorAreaRatioCompliant: boolean };
    };
    expect(fzSc.primaryZoneType).toBe('準住居地域');
    expect(fzSc.complianceAudit?.useCompliant).toBe(true);
    expect(fzSc.complianceAudit?.coverageRatioCompliant).toBe(true);
    expect(fzSc.complianceAudit?.floorAreaRatioCompliant).toBe(true);

    // Kaihin-Makuhari maps to Mihama-ku (商業地域)
    const makuhariZoning = await freeClient.callTool({
      name: 'check_zoning',
      arguments: { prefecture: '千葉県', city: '海浜幕張' },
    });
    const mzSc = makuhariZoning.structuredContent as { city: string; primaryZoneType: string };
    expect(mzSc.city).toBe('千葉市美浜区');
    expect(mzSc.primaryZoneType).toBe('商業地域');

    // compare_prefectures normalizes Romaji area and rejects duplicate-only prefecture list
    const cmpRomaji = await proClient.callTool({
      name: 'compare_prefectures',
      arguments: { prefectures: ['Tokyo', 'Osaka'], area: 'Shinjuku' },
    });
    const cmpSc = cmpRomaji.structuredContent as {
      scores: Array<{ prefecture: string; area: string; metrics: { price: number | null } }>;
    };
    const tokyoRow = cmpSc.scores.find((s) => s.prefecture === '東京都');
    expect(tokyoRow?.area).toBe('新宿区');
    expect(tokyoRow?.metrics.price).toBeGreaterThan(1_000_000);

    const cmpDup = await proClient.callTool({
      name: 'compare_prefectures',
      arguments: { prefectures: ['Tokyo', '東京都'] },
    });
    const cmpDupSc = cmpDup.structuredContent as {
      scores: unknown[];
      unsupportedNotes: string[];
    };
    expect(cmpDupSc.scores).toHaveLength(1);
    expect(cmpDupSc.unsupportedNotes.some((n) => n.includes('重複'))).toBe(true);
  });

  it('assess_property_risk, check_zoning, forecast_market_trend, and simulate_leveraged_cashflow handle omitted prefecture & Romaji', async () => {
    const riskRes = await freeClient.callTool({
      name: 'assess_property_risk',
      arguments: { address: '東京都港区六本木' },
    });
    const riskSc = riskRes.structuredContent as { overallRiskScore: number };
    expect(riskSc.overallRiskScore).toBeGreaterThan(0);

    const riskEn = await freeClient.callTool({
      name: 'assess_property_risk',
      arguments: { prefecture: 'Tokyo', address: 'Shinjuku-ku' },
    });
    const riskEnSc = riskEn.structuredContent as { overallRiskScore: number };
    expect(riskEnSc.overallRiskScore).toBeGreaterThan(0);

    const zoningOsaka = await freeClient.callTool({
      name: 'check_zoning',
      arguments: { prefecture: '大阪府', city: '大阪市' },
    });
    const zoningOsakaSc = zoningOsaka.structuredContent as { records: unknown[] };
    expect(zoningOsakaSc.records.length).toBeGreaterThanOrEqual(10);

    const zoningInferred = await freeClient.callTool({
      name: 'check_zoning',
      arguments: { city: '新宿区' },
    });
    const zoningInfSc = zoningInferred.structuredContent as { prefecture: string; records: unknown[] };
    expect(zoningInfSc.prefecture).toBe('東京都');
    expect(zoningInfSc.records.length).toBeGreaterThan(0);

    const forecastEn = await freeClient.callTool({
      name: 'forecast_market_trend',
      arguments: { prefecture: 'Tokyo', city: 'Shinjuku' },
    });
    const forecastSc = forecastEn.structuredContent as {
      prefecture: string;
      city: string;
      currentPricePerSqm: number | null;
    };
    expect(forecastSc.prefecture).toBe('東京都');
    expect(forecastSc.city).toBe('新宿区');
    expect(forecastSc.currentPricePerSqm).toBeGreaterThan(0);

    const cfRes = await freeClient.callTool({
      name: 'simulate_leveraged_cashflow',
      arguments: {
        city: '福岡市博多区',
        askingPrice: 50_000_000,
        annualRent: 3_600_000,
        loan: { ltvPct: 75, interestRatePct: 2, termYears: 25 },
      },
    });
    const cfText = (cfRes.content as Array<{ text?: string }>)[0]?.text ?? '';
    const cfSc = cfRes.structuredContent as { prefecture: string; city: string };
    expect(cfSc.prefecture).toBe('福岡県');
    expect(cfText).not.toContain('福岡市博多区: 福岡市博多区:');
  });

  it('discover_opportunities uiActions include prefecture & purpose, and compact TL;DR lists top candidates', async () => {
    const res = await freeClient.callTool({
      name: 'discover_opportunities',
      arguments: { prefecture: '東京都', goal: 'investment', limit: 3 },
    });
    const text = (res.content as Array<{ text?: string }>)[0]?.text ?? '';
    const sc = res.structuredContent as {
      cards: Array<{
        city: string;
        uiActions: Array<{ tool: string; args: Record<string, unknown> }>;
      }>;
    };
    expect(sc.cards.length).toBe(3);
    expect(text).toContain(`1.${sc.cards[0].city}`);
    expect(text).toContain(`2.${sc.cards[1].city}`);
    for (const action of sc.cards[0].uiActions) {
      expect(action.args.prefecture).toBe('東京都');
      if (action.tool === 'generate_area_report') {
        expect(action.args.purpose).toBe('investment');
      }
    }
  });
});

describe('HTTP transport resilience: zero session leak, clean JSON parse errors, well-known endpoints', () => {
  let app: Express;
  let sessions: Map<string, unknown>;

  beforeAll(async () => {
    delete process.env.API_KEY;
    const mod = await import('../src/http.js');
    if (mod.httpServer) mod.httpServer.close();
    app = mod.app;
    sessions = mod.sessions;
  }, 30000);

  it('does not leak sessions on non-initialize POST /mcp or 406 Accept rejection', async () => {
    const before = sessions.size;

    const r1 = await request(app)
      .post('/mcp')
      .set('Host', 'localhost')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
    expect(r1.status).toBe(400);
    expect(r1.body.error?.code).toBe(-32000);
    expect(sessions.size).toBe(before);

    const r2 = await request(app)
      .post('/mcp')
      .set('Host', 'localhost')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .send({
        jsonrpc: '2.0',
        id: 2,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          clientInfo: { name: 'bad-accept', version: '1.0' },
          capabilities: {},
        },
      });
    expect(r2.status).toBe(406);
    expect(sessions.size).toBe(before);

    // Multi-message batch containing initialize must reject cleanly without leaking a session
    const r3 = await request(app)
      .post('/mcp')
      .set('Host', 'localhost')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send([
        {
          jsonrpc: '2.0',
          id: 3,
          method: 'initialize',
          params: {
            protocolVersion: '2025-11-25',
            clientInfo: { name: 'batch', version: '1.0' },
            capabilities: {},
          },
        },
        { jsonrpc: '2.0', id: 4, method: 'tools/list', params: {} },
      ]);
    expect(r3.status).toBe(400);
    expect(sessions.size).toBe(before);
  });

  it('handles Japanese artifact filenames without ERR_INVALID_CHAR and returns clean JSON on invalid /r/:id', async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), 'http-jp-artifact-'));
    const prevDir = process.env.ARTIFACT_DIR;
    const prevDb = process.env.ARTIFACT_DB_PATH;
    process.env.ARTIFACT_DIR = join(tmpDir, 'artifacts');
    process.env.ARTIFACT_DB_PATH = join(tmpDir, 'artifacts.sqlite');
    const { saveArtifact, closeDb } = await import('../src/artifacts.js');
    closeDb();
    try {
      const meta = saveArtifact(
        Buffer.from('%PDF-1.4\n%test'),
        '名古屋市中区_report.pdf',
        'application/pdf',
      );
      const pdfRes = await request(app)
        .get(`/artifacts/${meta.id}/${encodeURIComponent(meta.filename)}`)
        .set('Host', 'localhost');
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers['content-type']).toMatch(/application\/pdf/);
      expect(pdfRes.headers['content-disposition']).toContain('filename*=UTF-8\'\'');
    } finally {
      closeDb();
      if (prevDir === undefined) delete process.env.ARTIFACT_DIR;
      else process.env.ARTIFACT_DIR = prevDir;
      if (prevDb === undefined) delete process.env.ARTIFACT_DB_PATH;
      else process.env.ARTIFACT_DB_PATH = prevDb;
      rmSync(tmpDir, { recursive: true, force: true });
    }

    const rInvalidPref = await request(app)
      .get(`/r/${encodeURIComponent('area:okinawa:那覇市')}`)
      .set('Host', 'localhost');
    expect(rInvalidPref.status).toBe(400);
    expect(rInvalidPref.headers['content-type']).toMatch(/application\/json/);
    expect(rInvalidPref.body.error).toContain('Unsupported prefecture');

    const rBadUri = await request(app).get('/r/%E0%A4%A').set('Host', 'localhost');
    expect(rBadUri.status).toBe(400);
    expect(rBadUri.headers['content-type']).toMatch(/application\/json/);
    expect(rBadUri.body.error).toBeDefined();
  });

  it('returns clean JSON-RPC -32700 Parse error on malformed JSON body instead of Express HTML', async () => {
    const res = await request(app)
      .post('/mcp')
      .set('Host', 'localhost')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send('{"jsonrpc":"2.0", broken_json}');
    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body.jsonrpc).toBe('2.0');
    expect(res.body.error?.code).toBe(-32700);
  });

  it('serves /.well-known/glama.json, /robots.txt, and updated privacy-policy.html', async () => {
    const glama = await request(app).get('/.well-known/glama.json').set('Host', 'localhost');
    expect(glama.status).toBe(200);
    expect(glama.body.maintainers).toContain('sugukurukabe');

    const robots = await request(app).get('/robots.txt').set('Host', 'localhost');
    expect(robots.status).toBe(200);
    expect(robots.text).toContain('User-agent: *');

    const privacy = await request(app).get('/privacy-policy.html').set('Host', 'localhost');
    expect(privacy.status).toBe(200);
    expect(privacy.text).not.toContain('analyze_commute_accessibility');
  });
});
