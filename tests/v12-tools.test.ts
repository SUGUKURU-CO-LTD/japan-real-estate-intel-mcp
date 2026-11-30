import { describe, it, expect } from 'vitest';
import { computeFamilyFriendlyScore } from '../src/analysis/family_friendly.js';
import { computeCorporateDemand } from '../src/analysis/corporate_demand.js';
import { analyzeArea } from '../src/tools/analyze_area.js';
import { getLoader } from '../src/data-loaders/index.js';

describe('family-friendly & corporate demand analysis (Aichi)', () => {
  it('computeFamilyFriendlyScore returns high score for education-strong area (名古屋市千種区)', () => {
    const loader = getLoader('aichi');
    const schools = loader.getSchoolDistricts().filter((r) => r.city.includes('千種区'));
    const crime = loader.getCrimeStats().find((r) => r.city.includes('千種区'));
    const pop = loader.getPopulation().find((r) => r.city.includes('千種区'));
    const result = computeFamilyFriendlyScore(schools, crime, pop, 25, 250000, '名古屋市千種区');

    expect(result.overallScore).toBeGreaterThan(50);
    expect(result.educationScore).toBeGreaterThanOrEqual(0);
    expect(result.safetyScore).toBeGreaterThanOrEqual(0);
    expect(result.insights.length).toBeGreaterThan(0);
    expect(result.recommendations.length).toBeGreaterThan(0);
  });

  it('computeFamilyFriendlyScore scores lower for lower-education area', () => {
    const loader = getLoader('aichi');
    const highSchools = loader.getSchoolDistricts().filter((r) => r.city.includes('千種区'));
    const lowSchools = loader.getSchoolDistricts().filter((r) => r.city.includes('港区'));
    const highResult = computeFamilyFriendlyScore(highSchools, undefined, undefined, 25, 250000, '名古屋市千種区');
    const lowResult = computeFamilyFriendlyScore(lowSchools, undefined, undefined, 60, 150000, '名古屋市港区');

    expect(highResult.educationScore).toBeGreaterThan(lowResult.educationScore);
  });

  it('computeCorporateDemand returns high demand for 名古屋市中区', () => {
    const loader = getLoader('aichi');
    const corps = loader.getCorporateLocations().filter((r) => r.city.includes('中区'));
    const flow = loader.getHumanFlow().filter((r) => r.city.includes('中区'));
    const result = computeCorporateDemand(corps, flow, 'office', '名古屋市中区');

    expect(result.totalEstablishments).toBeGreaterThan(0);
    expect(result.demandScore).toBeGreaterThan(30);
    expect(result.rentabilityScore).toBeGreaterThanOrEqual(0);
    expect(result.insights.length).toBeGreaterThan(0);
  });

  it('analyzeArea works for family and corporate focus options', async () => {
    const family = await analyzeArea({
      prefecture: '愛知県',
      area: '名古屋市千種区',
      focus: 'family',
      propertyType: 'residential',
      output_mode: 'compact',
    });
    expect(family.compositeScore).toBeGreaterThan(0);

    const corp = await analyzeArea({
      prefecture: '愛知県',
      area: '刈谷市',
      focus: 'corporate',
      propertyType: 'logistics',
      output_mode: 'compact',
    });
    expect(corp.compositeScore).toBeGreaterThan(0);
  });
});
