import { describe, it, expect } from 'vitest';
import { AnalyzeCommuteAccessibilityInput } from '../src/schemas.js';
import { analyzeCommuteAccessibility } from '../src/analysis/commute_accessibility.js';

describe('analyzeCommuteAccessibility analysis & P0 hub regressions', () => {
  it('schema validates correct input', () => {
    expect(() => AnalyzeCommuteAccessibilityInput.parse({ prefecture: '愛知県' })).not.toThrow();
    expect(() =>
      AnalyzeCommuteAccessibilityInput.parse({ prefecture: '東京都', city: '世田谷区' }),
    ).not.toThrow();
  });

  it('calculates estimated commute times to Aichi hub stations', async () => {
    const result = await analyzeCommuteAccessibility({
      prefecture: '愛知県',
      city: '名古屋市中村区',
      latitude: 35.1709,
      longitude: 136.8815,
    });

    expect(result.closestStation).toBeDefined();
    expect(result.accessibilityScore).toBeGreaterThan(0);
    expect(result.accessibilityScore).toBeLessThanOrEqual(100);
    expect(result.destinations.length).toBeGreaterThan(0);
    expect(result.destinations[0]!.name).toBe('名古屋駅');
    expect(result.markdownReport).toContain('交通・通勤アクセシビリティ評価レポート');
  });

  it('resolves Tokyo hub stations (not Nagoya) when prefecture is tokyo/東京都', async () => {
    const result = await analyzeCommuteAccessibility({
      prefecture: 'tokyo',
      city: '新宿区',
    });
    const names = result.destinations.map((d) => d.name);
    expect(names).toContain('東京駅');
    expect(names).toContain('新宿駅');
    expect(names).toContain('渋谷駅');
    expect(names).not.toContain('名古屋駅');
  });

  it('uses accurate Nishitetsu Fukuoka (Tenjin) station name for Fukuoka', async () => {
    const result = await analyzeCommuteAccessibility({
      prefecture: '福岡県',
      city: '福岡市博多区',
    });
    const names = result.destinations.map((d) => d.name);
    expect(names).toContain('博多駅');
    expect(names).toContain('西鉄福岡（天神）駅');
  });
});
