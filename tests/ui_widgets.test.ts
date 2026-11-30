import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createServer } from '../src/server.js';
import { getWidgetConfig } from '../ui-src/src/widgets/registry.js';
import { toneClass } from '../ui-src/src/widgets/AutoWidget.js';
import { getByPath } from '../ui-src/src/widgets/types.js';
import { mergeToolResult } from '../ui-src/src/bridge/toolResult.js';
import { safeGetItem, safeSetItem } from '../ui-src/src/utils/safeStorage.js';

const WIDGET_TOOL_NAMES = [
  'analyze_area',
  'assess_property_risk',
  'evaluate_store_location',
  'discover_opportunities',
  'get_real_estate_macro_snapshot',
  'detect_arbitrage_signals',
  'review_purchase_recommendation',
  'simulate_leveraged_cashflow',
  'compare_prefectures',
  'forecast_market_trend',
  'optimize_portfolio',
  'check_zoning',
] as const;

describe('UI widget registry (12 widget-backed tools + open_map_dashboard)', () => {
  it('returns WidgetConfig for all 12 analytical UI tools', () => {
    for (const name of WIDGET_TOOL_NAMES) {
      const cfg = getWidgetConfig(name);
      expect(cfg, `Expected widget config for ${name}`).toBeDefined();
      expect(cfg?.toolName).toBe(name);
      expect(cfg?.title.length).toBeGreaterThan(0);
      expect(cfg?.kpis.length).toBeGreaterThan(0);
    }
  });

  it('returns undefined for open_map_dashboard (mounts 2D map directly) and unknown tools', () => {
    expect(getWidgetConfig('open_map_dashboard')).toBeUndefined();
    expect(getWidgetConfig('search')).toBeUndefined();
    expect(getWidgetConfig(undefined)).toBeUndefined();
  });

  it('uses good-high tone for riskScore in review_purchase_recommendation', () => {
    const cfg = getWidgetConfig('review_purchase_recommendation')!;
    const riskKpi = cfg.kpis.find((k) => k.path === 'riskScore');
    expect(riskKpi).toBeDefined();
    expect(riskKpi?.tone).toBe('good-high');
  });
});

describe('mergeToolResult bridge helper', () => {
  it('prefers structuredContent over JSON text', () => {
    const out = mergeToolResult({
      structuredContent: { prefecture: '東京都', compositeScore: 82 },
      content: [{ type: 'text', text: '{"prefecture":"ignored"}' }],
    });
    expect(out).toEqual({ prefecture: '東京都', compositeScore: 82 });
  });

  it('falls back to parsing JSON text when structuredContent is absent', () => {
    const out = mergeToolResult({
      content: [{ type: 'text', text: '{"area":"新宿区","tier":"S"}' }],
    });
    expect(out).toEqual({ area: '新宿区', tier: 'S' });
  });

  it('returns explicit error payload when result.isError is true', () => {
    const out = mergeToolResult({
      isError: true,
      content: [{ type: 'text', text: 'この機能はProプランでのみ利用できます' }],
    });
    expect(out).toEqual({
      __isError: true,
      errorMessage: 'この機能はProプランでのみ利用できます',
    });
  });
});

describe('safeStorage sandbox fallback', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('falls back to in-memory Map without throwing when localStorage throws SecurityError', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new DOMException('Blocked', 'SecurityError');
      },
      setItem: () => {
        throw new DOMException('Blocked', 'SecurityError');
      },
    });

    expect(() => safeSetItem('rei-seen', '1')).not.toThrow();
    expect(safeGetItem('rei-seen')).toBe('1');
  });
});

describe('toneClass format-aware thresholds', () => {
  it('scores good-high / good-low on 0-100 scale', () => {
    expect(toneClass('good-high', 80, 'score')).toBe('tone-good');
    expect(toneClass('good-high', 50, 'score')).toBe('tone-mid');
    expect(toneClass('good-high', 20, 'score')).toBe('tone-bad');
    expect(toneClass('good-low', 20, 'score')).toBe('tone-good');
    expect(toneClass('good-low', 50, 'score')).toBe('tone-mid');
    expect(toneClass('good-low', 80, 'score')).toBe('tone-bad');
  });

  it('handles percent KPIs without treating +3.5% or 6.2% as bad', () => {
    expect(toneClass('good-high', 3.5, 'percent')).toBe('tone-good');
    expect(toneClass('good-high', 6.2, 'percent')).toBe('tone-good');
    expect(toneClass('good-high', 0.5, 'percent')).toBe('tone-mid');
    expect(toneClass('good-high', -2.0, 'percent')).toBe('tone-bad');
    expect(toneClass('good-low', 8.0, 'percent')).toBe('tone-good');
    expect(toneClass('good-low', 18.0, 'percent')).toBe('tone-mid');
    expect(toneClass('good-low', 32.0, 'percent')).toBe('tone-bad');
  });

  it('handles number ratios (equityMultiple) and currency-jpy', () => {
    expect(toneClass('good-high', 1.85, 'number')).toBe('tone-good');
    expect(toneClass('good-high', 1.1, 'number')).toBe('tone-mid');
    expect(toneClass('good-high', 0.8, 'number')).toBe('tone-bad');
    expect(toneClass('good-high', 250000, 'currency-jpy')).toBe('tone-good');
    expect(toneClass('good-high', -10000, 'currency-jpy')).toBe('tone-bad');
    expect(toneClass('neutral', 5, 'percent')).toBe('');
  });
});

describe('Widget config path alignment across all 12 tools', () => {
  let client: Client;

  beforeAll(async () => {
    const server = createServer('enterprise');
    client = new Client({ name: 'widget-test-client', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  });

  afterAll(async () => {
    await client.close();
  });

  const sampleCalls: Record<(typeof WIDGET_TOOL_NAMES)[number], Record<string, unknown>> = {
    analyze_area: { prefecture: '愛知県', area: '名古屋市中区' },
    assess_property_risk: { prefecture: '愛知県', address: '名古屋市中区栄3丁目' },
    evaluate_store_location: {
      prefecture: '愛知県',
      city: '名古屋市中村区',
      storeType: 'convenience',
      includeMarkdown: false,
    },
    discover_opportunities: { prefecture: '愛知県', goal: 'investment', limit: 3 },
    get_real_estate_macro_snapshot: { prefecture: '愛知県', includeExternalSeries: false },
    detect_arbitrage_signals: { prefecture: '愛知県', limit: 5 },
    review_purchase_recommendation: {
      prefecture: '愛知県',
      city: '名古屋市中区',
      askingPrice: 50000000,
      currentAnnualRent: 3200000,
    },
    simulate_leveraged_cashflow: {
      prefecture: '愛知県',
      city: '名古屋市中区',
      askingPrice: 50000000,
      annualRent: 3600000,
      loan: {
        ltvPct: 75,
        interestRatePct: 2.0,
        termYears: 25,
      },
      assumptions: {
        simulationYears: 10,
        exitCapRatePct: 5.5,
      },
    },
    compare_prefectures: { prefectures: ['愛知県', '東京都'] },
    forecast_market_trend: { prefecture: '愛知県', city: '名古屋市中区' },
    optimize_portfolio: {
      properties: [
        {
          name: '栄テストマンション',
          prefecture: '愛知県',
          city: '名古屋市中区',
          purchasePriceJpy: 35000000,
          annualRentJpy: 2100000,
          propertyType: 'residential',
        },
        {
          name: '新宿テストオフィス',
          prefecture: '東京都',
          city: '新宿区',
          purchasePriceJpy: 80000000,
          annualRentJpy: 4800000,
          propertyType: 'office',
        },
      ],
    },
    check_zoning: { prefecture: '愛知県', city: '名古屋市中区', district: '栄' },
  };

  for (const name of WIDGET_TOOL_NAMES) {
    it(`${name} returns structuredContent matching its widget config paths`, async () => {
      const cfg = getWidgetConfig(name)!;
      const result = await client.callTool({ name, arguments: sampleCalls[name] });
      expect(result.isError).not.toBe(true);
      const sc = result.structuredContent as Record<string, unknown> | undefined;
      expect(sc, `${name} should emit structuredContent`).toBeDefined();

      // At least 1 KPI path must resolve to a defined non-null value
      const resolvedKpis = cfg.kpis.filter((k) => {
        const v = getByPath(sc!, k.path);
        return v !== undefined && v !== null;
      });
      expect(
        resolvedKpis.length,
        `${name} KPI paths should resolve against structuredContent`,
      ).toBeGreaterThan(0);

      if (cfg.summaryPath) {
        expect(
          typeof getByPath(sc!, cfg.summaryPath),
          `${name} summaryPath (${cfg.summaryPath}) should resolve to a string`,
        ).toBe('string');
      }
      if (cfg.badgePath) {
        expect(
          getByPath(sc!, cfg.badgePath),
          `${name} badgePath (${cfg.badgePath}) should be defined`,
        ).toBeDefined();
      }
      if (cfg.lists && cfg.lists.length > 0) {
        expect(
          Array.isArray(getByPath(sc!, cfg.lists[0].path)),
          `${name} list path (${cfg.lists[0].path}) should resolve to an array`,
        ).toBe(true);
      }
    });
  }
});
