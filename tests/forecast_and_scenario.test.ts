import { describe, it, expect } from 'vitest';
import { forecastMarketTrend } from '../src/tools/forecast_market_trend.js';
import '../src/data-loaders/index.js';

describe('forecast_market_trend consolidated tool', () => {
  it('returns valid forecast and demographic shift for Aichi', async () => {
    const result = await forecastMarketTrend({
      prefecture: '愛知県',
      city: '名古屋市中区',
      horizon: '3y',
      output_mode: 'compact',
    });
    expect(result.prefecture).toBe('愛知県');
    expect(result.city).toBe('名古屋市中区');
    expect(result.priceSeries.length).toBeGreaterThan(0);
    expect(['bullish', 'neutral', 'bearish']).toContain(result.priceSignal);
    expect(['active_growth', 'stable', 'moderate_decline', 'rapid_decline']).toContain(
      result.growthCategory,
    );
    expect(result.timeline.length).toBeGreaterThanOrEqual(3);
  });

  it('produces matching horizon forecast points (3y, 5y, 10y)', async () => {
    for (const [horizon, expectedForecastCount] of [
      ['3y', 3],
      ['5y', 5],
      ['10y', 10],
    ] as const) {
      const result = await forecastMarketTrend({
        prefecture: '東京都',
        city: '新宿区',
        horizon,
        output_mode: 'compact',
      });
      const forecastPoints = result.priceSeries.filter((p) => p.isForecast);
      expect(forecastPoints).toHaveLength(expectedForecastCount);
      expect(result.markdownReport).not.toContain('Premium Mode');
    }
  });

  it('handles city without local land price rows gracefully without throwing', async () => {
    const result = await forecastMarketTrend({
      prefecture: '北海道',
      city: '旭川市',
      horizon: '3y',
      output_mode: 'compact',
    });
    expect(result.summary).toBeTruthy();
    expect(result.attribution).toBeTruthy();
  });
});
