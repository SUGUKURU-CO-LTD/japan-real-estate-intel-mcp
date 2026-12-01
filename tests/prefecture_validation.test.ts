import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createServer } from '../src/server.js';
import { assertSupportedPrefecture } from '../src/prefecture/resolver.js';
import { InvalidPrefectureError } from '../src/errors.js';
import { analyzeCommuteAccessibility } from '../src/analysis/commute_accessibility.js';

const EXPECTED_SUPPORTED_TEXT =
  '愛知県, 東京都, 大阪府, 福岡県, 北海道, 神奈川県, 京都府, 兵庫県, 埼玉県, 千葉県';

describe('assertSupportedPrefecture', () => {
  it('accepts all 10 supported prefectures and default undefined input', () => {
    expect(assertSupportedPrefecture(undefined)).toBe('aichi');
    expect(assertSupportedPrefecture('愛知県')).toBe('aichi');
    expect(assertSupportedPrefecture('東京')).toBe('tokyo');
    expect(assertSupportedPrefecture('osaka')).toBe('osaka');
    expect(assertSupportedPrefecture('JP-40')).toBe('fukuoka');
    expect(assertSupportedPrefecture('北海道')).toBe('hokkaido');
    expect(assertSupportedPrefecture('神奈川県')).toBe('kanagawa');
    expect(assertSupportedPrefecture('京都府')).toBe('kyoto');
    expect(assertSupportedPrefecture('兵庫県')).toBe('hyogo');
    expect(assertSupportedPrefecture('埼玉県')).toBe('saitama');
    expect(assertSupportedPrefecture('千葉県')).toBe('chiba');
  });

  it('throws InvalidPrefectureError for unsupported prefectures', () => {
    for (const invalid of ['沖縄県', 'okinawa', '宮城県', 'JP-47']) {
      expect(() => assertSupportedPrefecture(invalid)).toThrow(InvalidPrefectureError);
    }
  });

  it('rejects unsupported prefecture in analyzeCommuteAccessibility without falling back to Nagoya', async () => {
    await expect(
      analyzeCommuteAccessibility({ prefecture: '沖縄県', city: '那覇市' }),
    ).rejects.toThrow(InvalidPrefectureError);
  });
});

describe('MCP tool unsupported-prefecture guard (Negative Test Case #1)', () => {
  let client: Client;

  beforeAll(async () => {
    const server = createServer('enterprise');
    client = new Client({ name: 'prefecture-guard-test', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  });

  afterAll(async () => {
    await client.close();
  });

  const negativeCases: { name: string; args: Record<string, unknown> }[] = [
    { name: 'analyze_area', args: { prefecture: '沖縄県', area: '那覇市' } },
    { name: 'forecast_market_trend', args: { prefecture: '沖縄県', city: '那覇市' } },
    { name: 'check_zoning', args: { prefecture: '沖縄県', city: '那覇市' } },
    { name: 'assess_property_risk', args: { prefecture: '沖縄県', address: '沖縄県那覇市' } },
    { name: 'discover_opportunities', args: { prefecture: '沖縄県' } },
    { name: 'detect_arbitrage_signals', args: { prefecture: '沖縄県' } },
    { name: 'open_map_dashboard', args: { prefecture: '沖縄県', area: '那覇市' } },
  ];

  it.each(negativeCases)(
    '$name returns isError: true and lists supported prefectures without fabricating fallback data',
    async ({ name, args }) => {
      const result = await client.callTool({ name, arguments: args });
      expect(result.isError).toBe(true);
      const text = result.content
        .filter((c): c is { type: 'text'; text: string } => c.type === 'text')
        .map((c) => c.text)
        .join('\n');
      expect(text).toContain('未対応の都道府県です');
      expect(text).toContain('沖縄県');
      expect(text).toContain(EXPECTED_SUPPORTED_TEXT);
      expect(text).not.toContain('名古屋駅');
      expect(text).not.toContain('Tier C');
      expect(text).not.toContain('第一種中高層住居専用地域');
    },
  );
});
