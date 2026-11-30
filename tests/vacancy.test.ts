import { describe, it, expect } from 'vitest';
import { getLoader } from '../src/data-loaders/index.js';
import { analyzeArea } from '../src/tools/analyze_area.js';

describe('VacancyRecord loader & analyze_area integration', () => {
  it('loads vacancy data for aichi with valid fields', () => {
    const loader = getLoader('aichi');
    const records = loader.getVacancy();
    expect(records.length).toBeGreaterThan(0);
    for (const r of records) {
      expect(r.city).toBeTruthy();
      expect(typeof r.total_housing).toBe('number');
      expect(typeof r.vacancy_rate).toBe('number');
    }
  });

  it('vacancy_rate is reasonable (0-50%) across Tokyo', () => {
    const records = getLoader('tokyo').getVacancy();
    for (const r of records) {
      expect(r.vacancy_rate).toBeGreaterThanOrEqual(0);
      expect(r.vacancy_rate).toBeLessThan(50);
    }
  });

  it('all 10 prefectures have vacancy data', () => {
    for (const pref of [
      'aichi',
      'tokyo',
      'osaka',
      'fukuoka',
      'hokkaido',
      'kanagawa',
      'kyoto',
      'hyogo',
      'chiba',
      'saitama',
    ]) {
      const loader = getLoader(pref);
      expect(loader.capabilities.vacancy).toBe(true);
      expect(loader.getVacancy().length).toBeGreaterThan(0);
    }
  });

  it('analyze_area exposes vacancyRate in its structured output', async () => {
    const res = await analyzeArea({
      prefecture: '愛知県',
      area: '名古屋市中区',
      focus: 'investment',
      propertyType: 'residential',
      output_mode: 'compact',
    });
    expect(res.vacancyRate).not.toBeNull();
    expect(res.vacancyRate).toBeGreaterThan(0);
    expect(res.attribution).toBeTruthy();
  });
});
