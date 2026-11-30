import { describe, it, expect } from 'vitest';
import { getLoader } from '../src/data-loaders/index.js';
import { forecastMarketTrend } from '../src/tools/forecast_market_trend.js';

describe('PopulationProjectionRecord loader & forecast_market_trend', () => {
  it('loads population projection for aichi with valid fields', () => {
    const loader = getLoader('aichi');
    const records = loader.getPopulationProjection();
    expect(records.length).toBeGreaterThan(0);
    for (const r of records) {
      expect(r.city).toBeTruthy();
      expect(typeof r.pop_2020).toBe('number');
      expect(typeof r.pop_2050).toBe('number');
      expect(typeof r.decline_rate_2050).toBe('number');
    }
  });

  it('major prefectures have projection data', () => {
    for (const pref of ['aichi', 'tokyo', 'osaka', 'kanagawa', 'fukuoka']) {
      expect(getLoader(pref).getPopulationProjection().length).toBeGreaterThan(0);
    }
  });

  it('forecastMarketTrend combines NIPSSR long-term projection with land price CAGR', async () => {
    const result = await forecastMarketTrend({
      prefecture: '東京都',
      city: '新宿区',
      horizon: '5y',
      output_mode: 'compact',
    });
    expect(result.pop2020).toBeGreaterThan(0);
    expect(result.pop2050).toBeGreaterThan(0);
    expect(result.timeline.length).toBeGreaterThanOrEqual(3);
    expect(result.markdownReport).not.toContain('Premium Mode');
    expect(result.attribution).toBeTruthy();
  });
});
