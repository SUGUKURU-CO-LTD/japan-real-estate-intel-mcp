import { describe, it, expect } from 'vitest';
import { optimizePortfolioTool } from '../src/tools/optimize_portfolio.js';
import type { OptimizePortfolioInput } from '../src/schemas.js';

const SAMPLE_PORTFOLIO: OptimizePortfolioInput = {
  properties: [
    {
      name: '物件A（東京）',
      prefecture: '東京都',
      city: '新宿区',
      purchasePriceJpy: 100_000_000,
      annualRentJpy: 5_000_000,
      propertyType: 'office',
    },
    {
      name: '物件B（大阪）',
      prefecture: '大阪府',
      city: '大阪市北区',
      purchasePriceJpy: 60_000_000,
      annualRentJpy: 3_600_000,
      propertyType: 'commercial',
    },
    {
      name: '物件C（福岡）',
      prefecture: '福岡県',
      city: '福岡市博多区',
      purchasePriceJpy: 40_000_000,
      annualRentJpy: 2_800_000,
      propertyType: 'residential',
    },
  ],
  targetGoal: 'balanced',
  exportCsv: false,
};

describe('optimize_portfolio consolidated tool', () => {
  it('returns valid metrics across multi-prefecture portfolio', async () => {
    const result = await optimizePortfolioTool(SAMPLE_PORTFOLIO);
    expect(result.totalAssetsJpy).toBe(200_000_000);
    expect(result.overallYield).toBeGreaterThan(0);
    expect(result.portfolioRiskScore).toBeGreaterThanOrEqual(0);
    expect(result.portfolioRiskScore).toBeLessThanOrEqual(100);
    expect(result.diversificationScore).toBeGreaterThanOrEqual(0);
    expect(result.diversificationScore).toBeLessThanOrEqual(100);
    expect(result.items).toHaveLength(3);
    expect(result.markdownReport).not.toContain('Premium Mode');
  });

  it('adapts strategy advice for yield_max and risk_min', async () => {
    const yieldRes = await optimizePortfolioTool({ ...SAMPLE_PORTFOLIO, targetGoal: 'yield_max' });
    const riskRes = await optimizePortfolioTool({ ...SAMPLE_PORTFOLIO, targetGoal: 'risk_min' });
    expect(yieldRes.optimizationStrategyJa).toContain('インカムゲイン');
    expect(riskRes.optimizationStrategyJa).toContain('災害リスク');
  });
});
