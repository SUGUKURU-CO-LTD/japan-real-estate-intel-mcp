/**
 * End-to-end outputSchema validation across all 16 registered tools via SDK v2 Client + InMemoryTransport.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createServer } from '../src/server.js';

let client: Client;

beforeAll(async () => {
  const server = createServer('enterprise');
  client = new Client({ name: 'test-client', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client.close();
});

const TOOL_ARGS: Record<string, Record<string, unknown>> = {
  search: { query: '名古屋' },
  fetch: { id: 'area:aichi:名古屋市中区' },
  analyze_area: {
    prefecture: '愛知県',
    area: '名古屋市中区',
    focus: 'balanced',
    propertyType: 'mixed',
  },
  assess_property_risk: { address: '名古屋市中区栄3丁目' },
  generate_area_report: { area: '名古屋市中区', purpose: 'investment' },
  open_map_dashboard: { prefecture: '愛知県', area: '名古屋市中区', layer: 'land_price' },
  compare_prefectures: { prefectures: ['愛知県', '東京都'] },
  evaluate_store_location: { city: '名古屋市中村区', storeType: 'cafe' },
  forecast_market_trend: { prefecture: '愛知県', city: '名古屋市中村区', horizon: '5y' },
  optimize_portfolio: {
    properties: [
      {
        name: 'テスト物件A',
        prefecture: '愛知県',
        city: '名古屋市中区',
        purchasePriceJpy: 30000000,
        annualRentJpy: 1800000,
        propertyType: 'residential',
      },
      {
        name: 'テスト物件B',
        prefecture: '東京都',
        city: '新宿区',
        purchasePriceJpy: 50000000,
        annualRentJpy: 2500000,
        propertyType: 'commercial',
      },
    ],
  },
  check_zoning: {
    prefecture: '愛知県',
    city: '名古屋市中区',
    proposedUse: 'residential',
    proposedHeightM: 10,
    proposedFloors: 3,
    proposedBuildingAreaSqm: 100,
    proposedTotalFloorAreaSqm: 300,
    siteAreaSqm: 150,
    frontRoadWidthM: 6,
  },
  discover_opportunities: { prefecture: '愛知県', goal: 'investment', limit: 3 },
  get_real_estate_macro_snapshot: { includeExternalSeries: false },
  detect_arbitrage_signals: { prefecture: '愛知県' },
  review_purchase_recommendation: { city: '名古屋市中区', askingPrice: 30000000 },
  simulate_leveraged_cashflow: {
    city: '名古屋市中区',
    askingPrice: 30000000,
    annualRent: 1800000,
    loan: { interestRatePct: 1.5 },
  },
};

describe('outputSchema end-to-end validation (all 16 consolidated tools)', () => {
  it('registers exact 16 tools', async () => {
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(16);
    expect(tools.map((t) => t.name).sort()).toEqual(Object.keys(TOOL_ARGS).sort());
  });

  for (const [name, args] of Object.entries(TOOL_ARGS)) {
    it(`${name}: structuredContent matches its declared outputSchema`, async () => {
      const result = await client.callTool({ name, arguments: args });
      const content = result.content as { type: string; text?: string }[] | undefined;
      const errorText = result.isError && Array.isArray(content) ? (content[0]?.text ?? '') : '';
      expect(errorText).not.toContain('Output validation error');
      expect(errorText).not.toContain('利用できません');
      expect(result.structuredContent).toBeDefined();
    });
  }

  it('output_mode=compact returns short summary text while keeping structuredContent', async () => {
    const result = await client.callTool({
      name: 'analyze_area',
      arguments: {
        prefecture: '愛知県',
        area: '名古屋市中区',
        output_mode: 'compact',
      },
    });
    const text = ((result.content as Array<{ text?: string }>) ?? [])[0]?.text ?? '';
    expect(text.length).toBeGreaterThan(10);
    expect(text.length).toBeLessThan(300);
    expect(result.structuredContent).toBeDefined();
  });
});
