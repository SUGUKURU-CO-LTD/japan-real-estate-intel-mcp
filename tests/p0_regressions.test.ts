import { describe, it, expect, vi, afterEach } from 'vitest';
import { comparePrefectures } from '../src/tools/compare_prefectures.js';
import { MlitClient } from '../src/api-client/mlit.js';
import { reviewPurchaseRecommendation } from '../src/analysis/purchase_review.js';
import { detectArbitrageSignals } from '../src/tools/detect_arbitrage_signals.js';
import { ArbitrageScanInput, PurchaseReviewInput } from '../src/schemas.js';

describe('Stage 1 P0 Regressions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('comparePrefectures resolves non-empty representative areas for all 10 prefectures', () => {
    const batch1 = comparePrefectures({
      prefectures: ['愛知県', '東京都', '大阪府', '福岡県', '北海道'],
      propertyType: 'mixed',
      metrics: ['price', 'risk', 'investment'],
      includeMarkdown: false,
      exportFormat: 'json',
    });
    const batch2 = comparePrefectures({
      prefectures: ['神奈川県', '京都府', '兵庫県', '埼玉県', '千葉県'],
      propertyType: 'mixed',
      metrics: ['price', 'risk', 'investment'],
      includeMarkdown: false,
      exportFormat: 'json',
    });

    for (const item of [...batch1.scores, ...batch2.scores]) {
      expect(item.area.length).toBeGreaterThan(0);
      expect(item.metrics.price).not.toBeNull();
    }
  });

  it('MlitClient maps saitama (11) and chiba (12) without throwing unknown prefecture error', async () => {
    const seenUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      seenUrls.push(String(input));
      return new Response(JSON.stringify({ status: 200, data: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const client = new MlitClient('test-key');
    await client.fetchTransactions('saitama', 2025);
    await client.fetchTransactions('chiba', 2025);

    expect(seenUrls[0]).toContain('area=11');
    expect(seenUrls[1]).toContain('area=12');
  });

  it('reviewPurchaseRecommendation auto-populates loader benchmarks and checks earlyTerminationPenalty & handoverCondition', async () => {
    const input = PurchaseReviewInput.parse({
      prefecture: '愛知県',
      city: '名古屋市中区',
      askingPrice: 50_000_000,
      exclusiveAreaSqm: 60,
      annualRent: 2_600_000,
      proposedTerms: {
        earlyTerminationPenalty: true,
        handoverCondition: '現況引渡し',
      },
    });
    const result = await reviewPurchaseRecommendation(input);

    expect(result.keyNumbers.kojiPricePerSqm).not.toBeNull();
    expect(result.keyNumbers.rosenkaPerSqm).not.toBeNull();
    const joinedFlags = [...result.redFlags, ...result.negotiationPoints].join('\n');
    expect(joinedFlags).toContain('中途解約ペナルティ');
    expect(joinedFlags).toContain('現況引渡し');
  });

  it('detectArbitrageSignals includes dataMethodologyNote explaining heuristic estimation', async () => {
    const input = ArbitrageScanInput.parse({ prefecture: '愛知県', limit: 3 });
    const result = await detectArbitrageSignals(input);
    expect(result.dataMethodologyNote.length).toBeGreaterThan(20);
  });
});
