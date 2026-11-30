import { describe, it, expect } from 'vitest';
import {
  CrossAnalyzeInput,
  CrossAnalyzeOutput,
  AssessRiskInput,
  GenerateReportInput,
  OpenMapDashboardInput,
  AnalyzeAreaInput,
  ForecastMarketTrendInput,
  OptimizePortfolioInput,
  CheckZoningInput,
  ComparePrefecturesInput,
  DrillDownInput,
  StoreLocationInput,
} from '../src/schemas.js';

describe('CrossAnalyzeInput', () => {
  it('parses valid input with defaults', () => {
    const result = CrossAnalyzeInput.parse({
      area: '名古屋市中村区',
      propertyType: 'residential',
      timeRange: '3y',
    });
    expect(result.area).toBe('名古屋市中村区');
    expect(result.prefecture).toBe('愛知県');
    expect(result.includeRisk).toBe(true);
    expect(result.includeHumanFlow).toBe(true);
    expect(result.includeEducation).toBe(false);
    expect(result.includeCorporate).toBe(false);
    expect(result.includeTransport).toBe(false);
    expect(result.includeCommercial).toBe(false);
    expect(result.includeMedical).toBe(false);
    expect(result.focusMetrics).toBeUndefined();
  });

  it('accepts all property types', () => {
    for (const t of ['residential', 'commercial', 'logistics', 'office', 'mixed'] as const) {
      const r = CrossAnalyzeInput.parse({ area: '一宮市', propertyType: t, timeRange: '1y' });
      expect(r.propertyType).toBe(t);
    }
  });

  it('rejects invalid property type', () => {
    expect(() =>
      CrossAnalyzeInput.parse({ area: 'test', propertyType: 'invalid', timeRange: '1y' }),
    ).toThrow();
  });

  it('accepts prefecture parameter', () => {
    const r = CrossAnalyzeInput.parse({
      prefecture: '東京都',
      area: '世田谷区',
      propertyType: 'residential',
      timeRange: '3y',
    });
    expect(r.prefecture).toBe('東京都');
  });

  it('accepts includeHumanFlow/Education/Corporate flags', () => {
    const r = CrossAnalyzeInput.parse({
      area: '名古屋市中区',
      propertyType: 'office',
      timeRange: '3y',
      includeHumanFlow: true,
      includeEducation: true,
      includeCorporate: true,
    });
    expect(r.includeHumanFlow).toBe(true);
    expect(r.includeEducation).toBe(true);
    expect(r.includeCorporate).toBe(true);
  });
});

describe('CrossAnalyzeOutput', () => {
  it('validates a well-formed output with optional fields', () => {
    const output = CrossAnalyzeOutput.parse({
      summary: 'テスト',
      priceTrend: { current: 300000, changeRate: 2.5, forecast: '上昇' },
      riskScore: 45,
      investmentScore: 72,
      keyInsights: ['test insight'],
      charts: {},
      humanFlow: {
        weekdayAvgFlow: 50000,
        weekendAvgFlow: 40000,
        avgStayMinutes: 60,
        flowTrend: 'increasing',
        peakHour: '12:00',
      },
      realDemandScore: 65,
      vacancyRiskScore: 20,
      educationSummary: { avgScore: 75, topSchool: 'テスト小学校' },
      corporateSummary: { totalEstablishments: 5000, majorCount: 50 },
    });
    expect(output.investmentScore).toBe(72);
    expect(output.humanFlow?.weekdayAvgFlow).toBe(50000);
    expect(output.educationSummary?.avgScore).toBe(75);
    expect(output.corporateSummary?.totalEstablishments).toBe(5000);
  });

  it('allows optional fields to be undefined', () => {
    const output = CrossAnalyzeOutput.parse({
      summary: 'テスト',
      priceTrend: { current: 0, changeRate: 0, forecast: '' },
      riskScore: 0,
      investmentScore: 50,
      keyInsights: [],
      charts: {},
    });
    expect(output.humanFlow).toBeUndefined();
    expect(output.realDemandScore).toBeUndefined();
  });

  it('rejects riskScore > 100', () => {
    expect(() =>
      CrossAnalyzeOutput.parse({
        summary: '',
        priceTrend: { current: 0, changeRate: 0, forecast: '' },
        riskScore: 101,
        investmentScore: 50,
        keyInsights: [],
        charts: {},
      }),
    ).toThrow();
  });
});

describe('AssessRiskInput', () => {
  it('parses address-only input with defaults', () => {
    const r = AssessRiskInput.parse({ address: '名古屋市港区' });
    expect(r.riskTypes).toEqual(['all']);
    expect(r.latlng).toBeUndefined();
    expect(r.prefecture).toBe('愛知県');
  });

  it('accepts latlng and prefecture', () => {
    const r = AssessRiskInput.parse({
      prefecture: '東京都',
      address: '江東区',
      latlng: { lat: 35.67, lng: 139.82 },
      riskTypes: ['flood', 'earthquake'],
    });
    expect(r.latlng!.lat).toBe(35.67);
    expect(r.prefecture).toBe('東京都');
  });
});

describe('GenerateReportInput', () => {
  it('parses with defaults including prefecture', () => {
    const r = GenerateReportInput.parse({ area: '岡崎市', purpose: 'investment' });
    expect(r.includeCharts).toBe(true);
    expect(r.prefecture).toBe('愛知県');
  });

  it('accepts all purposes', () => {
    for (const p of ['investment', 'development', 'rental', 'management'] as const) {
      const r = GenerateReportInput.parse({ area: 'test', purpose: p });
      expect(r.purpose).toBe(p);
    }
  });

  // v6.0 branding fields
  it('accepts branding fields companyName and agentName', () => {
    const r = GenerateReportInput.parse({
      area: '名古屋市中区',
      purpose: 'investment',
      companyName: '○○不動産',
      agentName: '山田太郎',
    });
    expect(r.companyName).toBe('○○不動産');
    expect(r.agentName).toBe('山田太郎');
  });

  it('defaults includeLinearImpact and includeTransactionComparables to false', () => {
    const r = GenerateReportInput.parse({ area: '名古屋市中区', purpose: 'investment' });
    expect(r.includeLinearImpact).toBe(false);
    expect(r.includeTransactionComparables).toBe(false);
  });

  it('accepts includeLinearImpact=true with optional disclaimer', () => {
    const r = GenerateReportInput.parse({
      area: '名古屋市中村区',
      purpose: 'investment',
      includeLinearImpact: true,
      disclaimer: 'テスト免責事項',
    });
    expect(r.includeLinearImpact).toBe(true);
    expect(r.disclaimer).toBe('テスト免責事項');
  });

  it('rejects unknown format', () => {
    expect(() =>
      GenerateReportInput.parse({ area: 'test', purpose: 'investment', format: 'html' }),
    ).toThrow();
  });
});

describe('OpenMapDashboardInput', () => {
  it('parses empty input with defaults', () => {
    const r = OpenMapDashboardInput.parse({});
    expect(r.area).toBeUndefined();
    expect(r.prefecture).toBeUndefined();
    expect(r.layer).toBe('land_price');
  });

  it('accepts all 6 valid map layers', () => {
    for (const l of [
      'land_price',
      'flood_risk',
      'population',
      'transport',
      'commercial_facilities',
      'medical_facilities',
    ] as const) {
      const r = OpenMapDashboardInput.parse({ layer: l });
      expect(r.layer).toBe(l);
    }
  });

  it('rejects removed 3D/transaction/shadow layers', () => {
    expect(() => OpenMapDashboardInput.parse({ layer: 'plateau_3d' })).toThrow();
    expect(() => OpenMapDashboardInput.parse({ layer: 'shadow' })).toThrow();
  });
});

describe('AnalyzeAreaInput', () => {
  it('defaults prefecture to 愛知県, focus to balanced, output_mode to compact', () => {
    const r = AnalyzeAreaInput.parse({ area: '名古屋市千種区' });
    expect(r.prefecture).toBe('愛知県');
    expect(r.focus).toBe('balanced');
    expect(r.propertyType).toBe('mixed');
    expect(r.output_mode).toBe('compact');
  });

  it('accepts optional neighborhood and focus variants', () => {
    const r = AnalyzeAreaInput.parse({
      prefecture: '東京都',
      area: '新宿区',
      neighborhood: '西新宿1丁目',
      focus: 'corporate',
    });
    expect(r.neighborhood).toBe('西新宿1丁目');
    expect(r.focus).toBe('corporate');
  });
});

describe('ForecastMarketTrendInput & CheckZoningInput', () => {
  it('ForecastMarketTrendInput defaults horizon to 5y', () => {
    const r = ForecastMarketTrendInput.parse({ city: '名古屋市中区' });
    expect(r.prefecture).toBe('愛知県');
    expect(r.horizon).toBe('5y');
  });

  it('CheckZoningInput validates plan parameters', () => {
    const r = CheckZoningInput.parse({
      prefecture: '東京都',
      city: '新宿区',
      proposedUse: 'commercial',
      siteAreaSqm: 300,
      proposedTotalFloorAreaSqm: 1200,
    });
    expect(r.city).toBe('新宿区');
    expect(r.proposedUse).toBe('commercial');
  });
});

describe('ComparePrefecturesInput', () => {
  it('requires minimum 2 prefectures', () => {
    expect(() => ComparePrefecturesInput.parse({ prefectures: ['愛知県'] })).toThrow();
  });

  it('rejects more than 5 prefectures', () => {
    expect(() =>
      ComparePrefecturesInput.parse({
        prefectures: ['a', 'b', 'c', 'd', 'e', 'f'],
      }),
    ).toThrow();
  });

  it('defaults propertyType to mixed and includeMarkdown to true', () => {
    const r = ComparePrefecturesInput.parse({ prefectures: ['愛知県', '東京都'] });
    expect(r.propertyType).toBe('mixed');
    expect(r.includeMarkdown).toBe(true);
    expect(r.metrics).toEqual(['price', 'risk', 'investment']);
  });
});

describe('DrillDownInput', () => {
  it('requires city field', () => {
    expect(() => DrillDownInput.parse({ prefecture: '愛知県' })).toThrow();
  });

  it('defaults focus to all', () => {
    const r = DrillDownInput.parse({ prefecture: '愛知県', city: '名古屋市中村区' });
    expect(r.focus).toBe('all');
  });

  it('accepts neighborhood as optional', () => {
    const r = DrillDownInput.parse({
      prefecture: '愛知県',
      city: '名古屋市中村区',
      neighborhood: '名駅南1丁目',
    });
    expect(r.neighborhood).toBe('名駅南1丁目');
  });
});

describe('StoreLocationInput', () => {
  it('parses valid input with defaults', () => {
    const r = StoreLocationInput.parse({
      city: '名古屋市中村区',
      storeType: 'convenience',
    });
    expect(r.prefecture).toBe('愛知県');
    expect(r.radiusM).toBe(500);
    expect(r.includeMarkdown).toBe(true);
  });

  it('accepts all store types', () => {
    for (const t of [
      'convenience',
      'family_restaurant',
      'cafe',
      'drugstore',
      'supermarket',
    ] as const) {
      const r = StoreLocationInput.parse({ city: '名古屋市', storeType: t });
      expect(r.storeType).toBe(t);
    }
  });

  it('rejects invalid store type', () => {
    expect(() => StoreLocationInput.parse({ city: '名古屋市', storeType: 'bar' })).toThrow();
  });

  it('accepts custom weights', () => {
    const r = StoreLocationInput.parse({
      city: '名古屋市',
      storeType: 'cafe',
      customWeights: { humanFlow: 60, population: 40 },
    });
    expect(r.customWeights?.humanFlow).toBe(60);
  });

  it('accepts optional neighborhood', () => {
    const r = StoreLocationInput.parse({
      city: '名古屋市中村区',
      storeType: 'supermarket',
      neighborhood: '名駅南1丁目',
    });
    expect(r.neighborhood).toBe('名駅南1丁目');
  });
});

describe('CrossAnalyzeInput v2.2 flags', () => {
  it('includeTransport defaults to false', () => {
    const r = CrossAnalyzeInput.parse({
      area: '名古屋市中区',
      propertyType: 'residential',
      timeRange: '1y',
    });
    expect(r.includeTransport).toBe(false);
    expect(r.includeCommercial).toBe(false);
    expect(r.includeMedical).toBe(false);
  });

  it('accepts true for new flags', () => {
    const r = CrossAnalyzeInput.parse({
      area: '名古屋市中区',
      propertyType: 'residential',
      timeRange: '1y',
      includeTransport: true,
      includeCommercial: true,
      includeMedical: true,
    });
    expect(r.includeTransport).toBe(true);
    expect(r.includeCommercial).toBe(true);
    expect(r.includeMedical).toBe(true);
  });
});

describe('ComparePrefecturesInput v2.2 metrics', () => {
  it('accepts new metric types', () => {
    const r = ComparePrefecturesInput.parse({
      prefectures: ['愛知県', '東京都'],
      metrics: ['price', 'transport', 'commercial', 'medical'],
    });
    expect(r.metrics).toContain('transport');
    expect(r.metrics).toContain('commercial');
    expect(r.metrics).toContain('medical');
  });
});

describe('OptimizePortfolioInput', () => {
  it('parses valid properties input with defaults', () => {
    const r = OptimizePortfolioInput.parse({
      properties: [
        {
          name: '物件A',
          prefecture: '東京都',
          city: '新宿区',
          purchasePriceJpy: 100000000,
          annualRentJpy: 5000000,
          propertyType: 'office',
        },
        {
          name: '物件B',
          prefecture: '大阪府',
          city: '大阪市北区',
          purchasePriceJpy: 50000000,
          annualRentJpy: 3000000,
          propertyType: 'commercial',
        },
      ],
    });
    expect(r.properties).toHaveLength(2);
    expect(r.targetGoal).toBe('balanced');
    expect(r.exportCsv).toBe(false);
  });

  it('accepts all property types and target goals', () => {
    for (const pt of ['residential', 'commercial', 'office', 'mixed'] as const) {
      for (const goal of ['yield_max', 'risk_min', 'balanced'] as const) {
        const r = OptimizePortfolioInput.parse({
          properties: [
            {
              name: 'テスト',
              prefecture: '愛知県',
              city: '名古屋市中区',
              purchasePriceJpy: 50000000,
              annualRentJpy: 2500000,
              propertyType: pt,
            },
          ],
          targetGoal: goal,
        });
        expect(r.properties[0].propertyType).toBe(pt);
        expect(r.targetGoal).toBe(goal);
      }
    }
  });
});
