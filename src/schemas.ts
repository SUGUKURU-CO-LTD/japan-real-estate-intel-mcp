import { z } from 'zod';

const prefectureField = z
  .string()
  .default('愛知県')
  .describe('Prefecture (10 regions, JA/EN/ISO; auto-inferred)');
const neighborhoodField = z
  .string()
  .optional()
  .describe('Optional cho-me (e.g. 西新宿1丁目)');

// ── ChatGPT Apps SDK compatibility tools (search / fetch) ──

export const SearchOutput = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      url: z.string(),
    }),
  ),
});
export type SearchOutput = z.infer<typeof SearchOutput>;

export const FetchOutput = z.object({
  id: z.string(),
  title: z.string(),
  text: z.string(),
  url: z.string(),
  metadata: z.record(z.string(), z.unknown()),
});
export type FetchOutput = z.infer<typeof FetchOutput>;

/**
 * 共通出力モードフィールド。compact = TL;DR + 主要数値のみ、detailed = 全文Markdown付き
 */
export const outputModeField = z
  .enum(['compact', 'detailed'])
  .optional()
  .default('compact')
  .describe('compact (TL;DR) or detailed (full MD)');

export const licenseKeyField = z
  .string()
  .optional()
  .describe('Optional Pro key (exports/unlimited)');

// ── cross_analyze_real_estate_market (v2.0 unified) ──

export const CrossAnalyzeInput = z.object({
  prefecture: prefectureField,
  area: z.string().describe("エリア（例: '名古屋市中村区', '世田谷区'）"),
  neighborhood: neighborhoodField,
  propertyType: z.enum(['residential', 'commercial', 'logistics', 'office', 'mixed']),
  timeRange: z.enum(['1y', '3y', '5y']),
  includeRisk: z.boolean().default(true).describe('災害リスクを考慮するか'),
  includeHumanFlow: z.boolean().default(true).describe('人流データを含むか（対応都道府県のみ）'),
  includeEducation: z
    .boolean()
    .default(false)
    .describe('教育環境データを含むか（対応都道府県のみ）'),
  includeCorporate: z
    .boolean()
    .default(false)
    .describe('企業立地データを含むか（対応都道府県のみ）'),
  includeTransport: z
    .boolean()
    .default(false)
    .describe('交通利便性データを含むか（対応都道府県のみ）'),
  includeCommercial: z
    .boolean()
    .default(false)
    .describe('商業施設データを含むか（対応都道府県のみ）'),
  includeMedical: z
    .boolean()
    .default(false)
    .describe('医療・福祉施設データを含むか（対応都道府県のみ）'),
  focusMetrics: z.array(z.enum(['price_trend', 'yield', 'demand_supply', 'risk_score'])).optional(),
  output_mode: outputModeField,
});
export type CrossAnalyzeInput = z.infer<typeof CrossAnalyzeInput>;

export const PriceTrend = z.object({
  current: z.number().describe('現在の基準地価（円/㎡）'),
  changeRate: z.number().describe('変化率（%）'),
  forecast: z.string().describe('簡易予測テキスト'),
});
export type PriceTrend = z.infer<typeof PriceTrend>;

export const ChartsData = z.object({
  priceHistory: z.array(z.object({ year: z.number(), price: z.number() })).optional(),
  riskBreakdown: z.array(z.object({ category: z.string(), score: z.number() })).optional(),
  demandSupply: z.object({ demand: z.number(), supply: z.number() }).optional(),
});
export type ChartsData = z.infer<typeof ChartsData>;

export const HumanFlowMetrics = z.object({
  weekdayAvgFlow: z.number().describe('平日平均人流（人/日）'),
  weekendAvgFlow: z.number().describe('休日平均人流（人/日）'),
  avgStayMinutes: z.number().describe('平均滞在時間（分）'),
  flowTrend: z.enum(['increasing', 'stable', 'decreasing']),
  peakHour: z.string().describe('ピーク時間帯'),
});
export type HumanFlowMetrics = z.infer<typeof HumanFlowMetrics>;

export const CrossAnalyzeOutput = z.object({
  summary: z.string(),
  priceTrend: PriceTrend,
  riskScore: z.number().min(0).max(100),
  investmentScore: z.number().min(0).max(100),
  keyInsights: z.array(z.string()),
  charts: ChartsData,
  humanFlow: HumanFlowMetrics.optional(),
  realDemandScore: z.number().min(0).max(100).optional(),
  vacancyRiskScore: z.number().min(0).max(100).optional(),
  educationSummary: z.object({ avgScore: z.number(), topSchool: z.string() }).optional(),
  corporateSummary: z
    .object({ totalEstablishments: z.number(), majorCount: z.number() })
    .optional(),
  transportSummary: z
    .object({
      totalDailyPassengers: z.number(),
      stationCount: z.number(),
      transportScore: z.number(),
    })
    .optional(),
  commercialSummary: z
    .object({ facilityCountByType: z.record(z.string(), z.number()), totalGFA: z.number() })
    .optional(),
  medicalSummary: z
    .object({ facilityCount: z.number(), hospitalCount: z.number(), totalBeds: z.number() })
    .optional(),
  neighborhoodDetail: z
    .object({
      neighborhood: z.string(),
      population: z.number(),
      households: z.number(),
      popDensity: z.number(),
      avgAge: z.number(),
      childRatio: z.number(),
      elderlyRatio: z.number(),
      daytimePopRatio: z.number(),
    })
    .optional(),
});
export type CrossAnalyzeOutput = z.infer<typeof CrossAnalyzeOutput>;

// ── assess_property_risk ──

export const AssessRiskInput = z.object({
  prefecture: prefectureField,
  address: z.string().describe('Address, ward, or hub (JA/EN)'),
  neighborhood: neighborhoodField,
  latlng: z
    .object({
      lat: z.number().describe('Latitude'),
      lng: z.number().describe('Longitude'),
    })
    .optional()
    .describe('Optional coordinates'),
  riskTypes: z
    .array(z.enum(['flood', 'landslide', 'earthquake', 'all']).describe('Hazard category'))
    .default(['all'])
    .describe('Hazard categories to assess'),
});
export type AssessRiskInput = z.infer<typeof AssessRiskInput>;

export const FloodRisk = z.object({
  level: z.enum(['low', 'medium', 'high']),
  probability: z.number().min(0).max(1),
  description: z.string(),
});
export type FloodRisk = z.infer<typeof FloodRisk>;

export const AssessRiskOutput = z.object({
  prefecture: z.string().optional(),
  city: z.string().optional(),
  floodRisk: FloodRisk,
  overallRiskScore: z.number().min(0).max(100),
  recommendations: z.array(z.string()),
  adjustedPriceImpact: z.number(),
  attribution: z.string().optional(),
});
export type AssessRiskOutput = z.infer<typeof AssessRiskOutput>;

// ── generate_area_report ──

export const GenerateReportInput = z.object({
  prefecture: prefectureField,
  area: z.string().describe('Municipality or district (JA/EN)'),
  neighborhood: neighborhoodField,
  purpose: z
    .enum(['investment', 'development', 'rental', 'management'])
    .describe('Report purpose'),
  includeCharts: z.boolean().default(true).describe('Include chart series'),
  format: z
    .enum(['markdown', 'pdf'])
    .default('markdown')
    .describe('markdown (Free) or pdf (Pro)'),
  // ── v6.0 branding & client-ready fields ──
  companyName: z.string().optional().describe('PDF header company (Pro)'),
  agentName: z.string().optional().describe('PDF header author (Pro)'),
  disclaimer: z.string().optional().describe('PDF disclaimer (Pro)'),
  footerContact: z.string().optional().describe('PDF footer contact (Pro)'),
  includeTransactionComparables: z
    .boolean()
    .default(false)
    .describe('Include transaction comparables'),
  includeLinearImpact: z
    .boolean()
    .default(false)
    .describe('Include Linear Chuo estimate (Aichi)'),
  _licenseKey: licenseKeyField,
});
export type GenerateReportInput = z.infer<typeof GenerateReportInput>;

export const GenerateReportOutput = z.object({
  markdownReport: z.string(),
  chartsData: ChartsData,
  riskHighlights: z.array(z.string()),
  attribution: z.string().optional(),
});
export type GenerateReportOutput = z.infer<typeof GenerateReportOutput>;

// ── open_map_dashboard (consolidated UI entrypoint) ──

export const MapLayerEnum = z.enum([
  'land_price',
  'flood_risk',
  'population',
  'transport',
  'commercial_facilities',
  'medical_facilities',
]);
export type MapLayerEnum = z.infer<typeof MapLayerEnum>;

export const OpenMapDashboardInput = z.object({
  prefecture: z.string().optional().describe('Prefecture (JA/EN/key)'),
  area: z.string().optional().describe('City or ward (JA/EN)'),
  layer: MapLayerEnum.optional().default('land_price').describe('Initial map layer'),
});
export type OpenMapDashboardInput = z.infer<typeof OpenMapDashboardInput>;

export const OpenMapDashboardOutput = z.object({
  prefecture: z.string(),
  prefKey: z.string(),
  area: z.string(),
  layer: MapLayerEnum,
  center: z.object({ lat: z.number(), lng: z.number() }),
  summary: z.string(),
  attribution: z.string(),
});
export type OpenMapDashboardOutput = z.infer<typeof OpenMapDashboardOutput>;

// ── analyze_area (consolidated area analysis) ──

export const AnalyzeAreaInput = z.object({
  prefecture: prefectureField,
  area: z.string().default('名古屋市中区').describe('City, ward, or hub (JA/EN)'),
  neighborhood: neighborhoodField,
  focus: z
    .enum(['balanced', 'investment', 'family', 'corporate'])
    .default('balanced')
    .describe('Scoring focus'),
  propertyType: z
    .enum(['residential', 'commercial', 'office', 'logistics', 'mixed'])
    .default('mixed')
    .describe('Property type'),
  output_mode: outputModeField,
});
export type AnalyzeAreaInput = z.infer<typeof AnalyzeAreaInput>;

export const AnalyzeAreaOutput = z.object({
  prefecture: z.string(),
  area: z.string(),
  neighborhood: z.string().optional(),
  focus: z.enum(['balanced', 'investment', 'family', 'corporate']),
  compositeScore: z.number().min(0).max(100),
  tier: z.enum(['S', 'A', 'B', 'C', 'D']),
  investmentScore: z.number().min(0).max(100),
  riskScore: z.number().min(0).max(100),
  landPricePerSqm: z.number(),
  priceChangeRate: z.number(),
  vacancyRate: z.number().nullable(),
  commuteHubStation: z.string(),
  commuteMinutes: z.number(),
  axes: z.array(
    z.object({
      axis: z.string(),
      label: z.string(),
      score: z.number(),
      rawValue: z.string(),
    }),
  ),
  keyInsights: z.array(z.string()),
  commuteDestinations: z.array(
    z.object({
      name: z.string(),
      distanceKm: z.number(),
      estimatedTimeMin: z.number(),
      routeDescription: z.string(),
      mode: z.enum(['transit', 'driving', 'walking']),
    }),
  ),
  neighborhoodSummary: z.string().optional(),
  summary: z.string(),
  attribution: z.string(),
});
export type AnalyzeAreaOutput = z.infer<typeof AnalyzeAreaOutput>;

// ── compare_prefectures (v2.1 new) ──

export const ComparePrefecturesInput = z.object({
  prefectures: z
    .array(z.string().describe('Prefecture (JA/EN/ISO)'))
    .min(2)
    .max(5)
    .describe('2-5 prefectures to compare'),
  area: z.string().optional().describe('Optional area override'),
  neighborhood: neighborhoodField,
  propertyType: z
    .enum(['residential', 'commercial', 'logistics', 'office', 'mixed'])
    .default('mixed')
    .describe('Property type'),
  metrics: z
    .array(
      z
        .enum([
          'price',
          'risk',
          'humanFlow',
          'education',
          'corporate',
          'investment',
          'transport',
          'commercial',
          'medical',
        ])
        .describe('Metric key'),
    )
    .default(['price', 'risk', 'investment'])
    .describe('Metrics to compare'),
  includeMarkdown: z.boolean().default(true).describe('Include Markdown table'),
  exportFormat: z
    .enum(['json', 'markdown', 'xlsx'])
    .default('json')
    .describe('json, markdown, or xlsx'),
  _licenseKey: licenseKeyField,
});
export type ComparePrefecturesInput = z.infer<typeof ComparePrefecturesInput>;

export const PrefectureScore = z.object({
  prefecture: z.string(),
  prefectureKey: z.string(),
  area: z.string(),
  capabilities: z.object({
    humanFlow: z.boolean(),
    education: z.boolean(),
    corporate: z.boolean(),
    crime: z.boolean(),
    plateau: z.boolean(),
    transport: z.boolean(),
    commercial: z.boolean(),
    medical: z.boolean(),
  }),
  metrics: z.object({
    price: z.number().nullable(),
    priceChangeRate: z.number().nullable(),
    riskScore: z.number().nullable(),
    humanFlowScore: z.number().nullable(),
    educationScore: z.number().nullable(),
    corporateScore: z.number().nullable(),
    transportScore: z.number().nullable(),
    commercialScore: z.number().nullable(),
    medicalScore: z.number().nullable(),
    investmentScore: z.number(),
  }),
  rank: z.number(),
});
export type PrefectureScore = z.infer<typeof PrefectureScore>;

export const ComparePrefecturesOutput = z.object({
  summary: z.string(),
  scores: z.array(PrefectureScore),
  ranking: z.array(z.object({ rank: z.number(), prefecture: z.string(), score: z.number() })),
  radarData: z.array(
    z.object({
      metric: z.string(),
      values: z.array(z.object({ prefecture: z.string(), value: z.number() })),
    }),
  ),
  diffs: z.array(
    z.object({
      metric: z.string(),
      base: z.string(),
      target: z.string(),
      delta: z.number(),
      direction: z.enum(['up', 'down', 'flat']),
    }),
  ),
  bestFor: z.object({ investment: z.string(), safety: z.string(), growth: z.string() }),
  markdownReport: z.string().optional(),
  unsupportedNotes: z.array(z.string()),
  attribution: z.string().optional(),
});
export type ComparePrefecturesOutput = z.infer<typeof ComparePrefecturesOutput>;

// ── drill_down_local_analysis (v2.1 new) ──

export const DrillDownInput = z.object({
  prefecture: prefectureField,
  city: z.string().describe("市区町村（例: '名古屋市中村区'）"),
  neighborhood: neighborhoodField,
  focus: z.enum(['price', 'risk', 'demand', 'all']).default('all'),
  exportFormat: z
    .enum(['json', 'markdown', 'xlsx'])
    .default('json')
    .describe(
      '出力フォーマット。xlsx を指定すると xlsxBase64 フィールドに Base64 エンコード済み Excel を返す',
    ),
});
export type DrillDownInput = z.infer<typeof DrillDownInput>;

export const DrillDownOutput = z.object({
  scope: z.object({
    prefecture: z.string(),
    city: z.string(),
    neighborhood: z.string().optional(),
  }),
  granularity: z.enum(['city', 'neighborhood']),
  granularityNote: z.string(),
  pricePerSqm: z.number().nullable(),
  priceChangeRate: z.number().nullable(),
  population: z
    .object({
      total: z.number(),
      households: z.number(),
      aging: z.number(),
    })
    .nullable(),
  riskScore: z.number().nullable(),
  floodLevel: z.enum(['low', 'medium', 'high']).nullable(),
  humanFlowScore: z.number().nullable(),
  transportScore: z.number().nullable(),
  commercialDensity: z.string().nullable(),
  medicalDensity: z.string().nullable(),
  competitorDensity: z.string(),
  localPitch: z.string(),
  keyInsights: z.array(z.string()),
  markdownReport: z.string(),
  households: z.number().optional(),
  avgAge: z.number().optional(),
  childRatio: z.number().optional(),
  elderlyRatio: z.number().optional(),
  daytimePopRatio: z.number().optional(),
  popDensity: z.number().optional(),
  neighborhoodDataAvailable: z.boolean().optional(),
  xlsxBase64: z
    .string()
    .optional()
    .describe('exportFormat=xlsx のとき Base64 エンコードされた Excel バイナリ'),
});
export type DrillDownOutput = z.infer<typeof DrillDownOutput>;

// ── evaluate_store_location (v2.2 new) ──

export const StoreLocationInput = z.object({
  prefecture: prefectureField,
  city: z.string().describe('City or ward (JA/EN)'),
  neighborhood: neighborhoodField,
  storeType: z
    .enum(['convenience', 'family_restaurant', 'cafe', 'drugstore', 'supermarket'])
    .describe('Store category'),
  radiusM: z.number().default(500).describe('Search radius (m)'),
  customWeights: z
    .record(z.string(), z.number())
    .optional()
    .describe('Optional custom axis weights'),
  includeMarkdown: z.boolean().default(true).describe('Include Markdown report'),
  _licenseKey: licenseKeyField,
});
export type StoreLocationInput = z.infer<typeof StoreLocationInput>;

export const KeyCompetitor = z.object({
  name: z.string(),
  chainBrand: z.string(),
  distance: z.number(),
  type: z.string(),
  strength: z.number().min(0).max(100),
  weakness: z.string(),
});
export type KeyCompetitor = z.infer<typeof KeyCompetitor>;

export const StoreLocationOutput = z.object({
  overallScore: z.number().min(0).max(100),
  storeType: z.string(),
  city: z.string(),
  neighborhood: z.string().optional(),
  breakdown: z.object({
    population: z.number(),
    humanFlow: z.number(),
    risk: z.number(),
    competition: z.number(),
    transport: z.number(),
    education: z.number(),
    commercial: z.number(),
    medical: z.number(),
  }),
  keyCompetitors: z.array(KeyCompetitor),
  differentiationSuggestions: z.array(z.string()),
  keyInsights: z.array(z.string()),
  markdownReport: z.string().optional(),
  attribution: z.string().optional(),
});
export type StoreLocationOutput = z.infer<typeof StoreLocationOutput>;

// ── forecast_land_price_trend (v4.0 new) ──

export const ForecastLandPriceTrendInput = z.object({
  prefecture: prefectureField,
  city: z.string().describe("市区町村（例: '名古屋市中村区', '世田谷区'）"),
  landUse: z
    .enum(['residential', 'commercial', 'industrial', 'all'])
    .default('all')
    .describe('地目フィルター。all=全地目平均'),
  horizon: z.enum(['1y', '3y', '5y']).default('3y').describe('予測期間'),
  method: z
    .enum(['linear', 'moving_avg'])
    .default('linear')
    .describe('予測手法。linear=線形回帰、moving_avg=移動平均外挿'),
  includeMarkdown: z.boolean().default(true),
  output_mode: outputModeField,
});
export type ForecastLandPriceTrendInput = z.infer<typeof ForecastLandPriceTrendInput>;

export const LandPriceForecastPoint = z.object({
  year: z.number(),
  price_per_sqm: z.number(),
  isForecast: z.boolean(),
  confidenceInterval: z.object({ low: z.number(), high: z.number() }).optional(),
});
export type LandPriceForecastPoint = z.infer<typeof LandPriceForecastPoint>;

export const ForecastLandPriceTrendOutput = z.object({
  prefecture: z.string(),
  city: z.string(),
  landUse: z.string(),
  latestPricePerSqm: z.number().nullable(),
  cagr: z.number().nullable().describe('年平均成長率（%）'),
  trendDirection: z.enum(['rising', 'stable', 'declining']),
  trendStrength: z.enum(['strong', 'moderate', 'weak']),
  series: z.array(LandPriceForecastPoint).describe('実績 + 予測の時系列データ'),
  keyDrivers: z.array(z.string()),
  riskFactors: z.array(z.string()),
  investmentSignal: z.enum(['buy', 'hold', 'caution']),
  markdownReport: z.string().optional(),
});
export type ForecastLandPriceTrendOutput = z.infer<typeof ForecastLandPriceTrendOutput>;

// ── discover_opportunities (v6.5.0) ──

export const DiscoverOpportunitiesInput = z.object({
  prefecture: prefectureField,
  goal: z
    .enum(['investment', 'store', 'family', 'office', 'development'])
    .default('investment')
    .describe('Screening goal'),
  budgetLevel: z
    .enum(['low', 'middle', 'high', 'any'])
    .default('any')
    .describe('Price band (low/middle/high/any)'),
  limit: z.number().int().min(1).max(10).default(5).describe('Max cards (1-10)'),
  includeMarkdown: z.boolean().default(true).describe('Include Markdown'),
  includeExternalFreshness: z.boolean().default(false).describe('Enrich via MLIT API'),
  useGeminiNarrative: z.boolean().default(false).describe('Enrich via Gemini API'),
  output_mode: outputModeField,
});
export type DiscoverOpportunitiesInput = z.infer<typeof DiscoverOpportunitiesInput>;

export const OpportunitySignalType = z.enum([
  'undervalued_growth',
  'high_flow_low_commercial',
  'education_medical_hub',
  'corporate_momentum',
  'low_risk_upside',
  'transit_oriented',
  'population_inflow',
  'declining_area',
  'discount_arbitrage',
]);
export type OpportunitySignalType = z.infer<typeof OpportunitySignalType>;

export const FreshTransactionSignal = z
  .object({
    sampleCount: z.number(),
    medianPricePerSqm: z.number(),
    deltaVsHistorical: z.number(),
    fetchedAt: z.string(),
  })
  .nullable();
export type FreshTransactionSignal = z.infer<typeof FreshTransactionSignal>;

export const OpportunityUiAction = z.object({
  label: z.string(),
  tool: z.string(),
  args: z.record(z.string(), z.unknown()),
});
export type OpportunityUiAction = z.infer<typeof OpportunityUiAction>;

export const OpportunityCard = z.object({
  title: z.string(),
  city: z.string(),
  score: z.number().min(0).max(100),
  signalType: OpportunitySignalType,
  why: z.array(z.string()),
  evidence: z.object({
    pricePerSqm: z.number().nullable(),
    priceChangeRate: z.number().nullable(),
    riskScore: z.number().nullable(),
    humanFlowWeekday: z.number().nullable(),
    humanFlowTrend: z.string().nullable(),
    educationScore: z.number().nullable(),
    corporateCount: z.number().nullable(),
    transportScore: z.number().nullable(),
    commercialFacilities: z.number().nullable(),
    medicalFacilities: z.number().nullable(),
    population: z.number().nullable(),
    agingRate: z.number().nullable(),
    freshTransactionSignal: FreshTransactionSignal.optional(),
  }),
  risks: z.array(z.string()),
  recommendedTools: z.array(z.string()),
  uiActions: z.array(OpportunityUiAction),
  creativeAngle: z.string().nullable().optional(),
  userQuestionSuggestions: z.array(z.string()).optional(),
});
export type OpportunityCard = z.infer<typeof OpportunityCard>;

export const DiscoverOpportunitiesOutput = z.object({
  summary: z.string(),
  cards: z.array(OpportunityCard),
  dataCoverage: z.object({
    prefecture: z.string(),
    citiesScanned: z.number(),
    availableMetrics: z.array(z.string()),
    missingMetrics: z.array(z.string()),
  }),
  nextActions: z.array(z.string()),
  attribution: z.string(),
  markdownReport: z.string().optional(),
});
export type DiscoverOpportunitiesOutput = z.infer<typeof DiscoverOpportunitiesOutput>;

// ── purchase review decision support ────────────────────────────────────────

export const PurchasePropertyType = z.enum([
  'mansion',
  'house',
  'building',
  'store',
  'land',
  'office',
  'mixed',
]);
export type PurchasePropertyType = z.infer<typeof PurchasePropertyType>;

export const PurchaseReviewInput = z.object({
  prefecture: prefectureField,
  city: z.string().describe('City or ward (JA/EN)'),
  district: z.string().optional().describe('District / cho-me'),
  addressMemo: z.string().optional().describe('Listing address memo'),
  propertyType: PurchasePropertyType.default('mansion').describe('Property type'),
  askingPrice: z.number().positive().describe('Asking price (JPY)'),
  negotiablePrice: z.number().positive().optional().describe('Target price (JPY)'),
  landAreaSqm: z.number().positive().optional().describe('Land area (sqm)'),
  buildingAreaSqm: z.number().positive().optional().describe('Building area (sqm)'),
  exclusiveAreaSqm: z.number().positive().optional().describe('Floor area (sqm)'),
  buildingAge: z.number().min(0).max(120).optional().describe('Building age (yr)'),
  structure: z.string().optional().describe('Structure (RC/SRC/S/Wood)'),
  floors: z.number().int().positive().optional().describe('Floors'),
  currentAnnualRent: z.number().min(0).optional().describe('Current annual rent (JPY)'),
  expectedAnnualRent: z.number().min(0).optional().describe('Expected annual rent (JPY)'),
  occupancyRate: z.number().min(0).max(1).optional().describe('Occupancy rate (0-1)'),
  operatingExpenseAnnual: z.number().min(0).optional().describe('Annual OpEx (JPY)'),
  renovationCost: z.number().min(0).optional().describe('Renovation cost (JPY)'),
  propertyTaxAnnual: z.number().min(0).optional().describe('Annual property tax (JPY)'),
  kojiPricePerSqm: z.number().positive().optional().describe('Ref koji price (JPY/sqm)'),
  rosenkaPricePerSqm: z.number().positive().optional().describe('Ref rosenka (JPY/sqm)'),
  transactionMedianPerSqm: z.number().positive().optional().describe('Ref tx median (JPY/sqm)'),
  recommenderClaim: z.string().optional().describe('Broker pitch/claim'),
  proposedTerms: z
    .object({
      financingDays: z.number().int().min(0).max(90).optional().describe('Financing clause (days)'),
      buildingInspection: z.boolean().optional().describe('Inspection clause'),
      defectLiabilityMonths: z.number().int().min(0).max(60).optional().describe('Defect liability (mo)'),
      handoverCondition: z.string().optional().describe('Handover condition'),
      existingLease: z.boolean().optional().describe('Existing tenant lease'),
      earlyTerminationPenalty: z.boolean().optional().describe('Early termination penalty'),
    })
    .optional()
    .describe('Proposed contract terms'),
  output_mode: outputModeField,
  _licenseKey: licenseKeyField,
});
export type PurchaseReviewInput = z.infer<typeof PurchaseReviewInput>;

export const PurchaseDecision = z.enum(['buy', 'negotiate', 'hold', 'reject']);
export type PurchaseDecision = z.infer<typeof PurchaseDecision>;

export const PurchaseReviewAxis = z.object({
  axis: z.enum(['price', 'yield', 'location', 'future', 'risk', 'contract']),
  label: z.string(),
  score: z.number().min(0).max(100),
  summary: z.string(),
  evidence: z.array(z.string()),
});
export type PurchaseReviewAxis = z.infer<typeof PurchaseReviewAxis>;

export const PurchaseReviewOutput = z.object({
  decision: PurchaseDecision,
  decisionLabel: z.string(),
  overallScore: z.number().min(0).max(100),
  priceScore: z.number().min(0).max(100),
  yieldScore: z.number().min(0).max(100),
  riskScore: z.number().min(0).max(100),
  futureScore: z.number().min(0).max(100),
  contractScore: z.number().min(0).max(100),
  keyNumbers: z.object({
    askingPrice: z.number(),
    pricePerSqm: z.number().nullable(),
    pricePerTsubo: z.number().nullable(),
    kojiPricePerSqm: z.number().nullable(),
    rosenkaPerSqm: z.number().nullable(),
    transactionMedianPerSqm: z.number().nullable(),
    askingToKojiRatio: z.number().nullable(),
    askingToTransactionRatio: z.number().nullable(),
    grossYield: z.number().nullable(),
    netYield: z.number().nullable(),
    downsideNetYield: z.number().nullable(),
    paybackYears: z.number().nullable(),
  }),
  axes: z.array(PurchaseReviewAxis),
  redFlags: z.array(z.string()),
  negotiationPoints: z.array(z.string()),
  missingInformation: z.array(z.string()),
  recommendedClauses: z.array(
    z.object({
      clause: z.string(),
      rationale: z.string(),
      priority: z.enum(['must', 'recommended', 'optional']),
    }),
  ),
  dataSources: z.array(z.string()),
  markdownReport: z.string(),
  dashboardUri: z.string(),
  attribution: z.string(),
});
export type PurchaseReviewOutput = z.infer<typeof PurchaseReviewOutput>;

// ── leveraged cash flow simulation ──────────────────────────────────────────

export const LeveragedPaymentType = z.enum(['equal_payment', 'equal_principal']);
export type LeveragedPaymentType = z.infer<typeof LeveragedPaymentType>;

export const LeveragedCashflowInput = z.object({
  prefecture: prefectureField,
  city: z.string().describe('City or ward (JA/EN)'),
  district: z.string().optional().describe('Optional district'),
  propertyType: PurchasePropertyType.default('mansion').describe('Property type'),
  askingPrice: z.number().positive().describe('Purchase price (JPY)'),
  purchaseCost: z.number().min(0).default(0).describe('Closing cost (JPY)'),
  renovationCost: z.number().min(0).default(0).describe('Initial CapEx (JPY)'),
  landValueRatio: z.number().min(0).max(1).default(0.4).describe('Land ratio (0-1)'),
  annualRent: z.number().positive().describe('Year-1 annual rent (JPY)'),
  otherIncomeAnnual: z.number().min(0).default(0).describe('Other annual income (JPY)'),
  vacancyRate: z.number().min(0).max(1).default(0.05).describe('Vacancy rate (0-1)'),
  operatingExpenseAnnual: z.number().min(0).default(0).describe('Annual OpEx (JPY)'),
  propertyTaxAnnual: z.number().min(0).default(0).describe('Annual tax (JPY)'),
  annualCapex: z.number().min(0).default(0).describe('Annual CapEx (JPY)'),
  loan: z
    .object({
      ltvPct: z.number().min(0).max(100).default(70).describe('LTV (%)'),
      loanAmount: z.number().positive().optional().describe('Loan amount (JPY)'),
      interestRatePct: z.number().min(0).max(20).describe('Annual interest (%)'),
      termYears: z.number().int().min(1).max(50).default(25).describe('Term (years)'),
      paymentType: LeveragedPaymentType.default('equal_payment').describe('Repayment type'),
      interestOnlyYears: z.number().int().min(0).max(10).default(0).describe('IO years'),
    })
    .describe('Loan terms'),
  assumptions: z
    .object({
      simulationYears: z.number().int().min(1).max(30).default(10).describe('Horizon (yr)'),
      rentGrowthPct: z.number().min(-20).max(20).default(1).describe('Rent growth (%/yr)'),
      expenseGrowthPct: z.number().min(-20).max(20).default(1).describe('OpEx growth (%/yr)'),
      exitCapRatePct: z.number().min(0.1).max(30).optional().describe('Exit cap rate (%)'),
      exitCostPct: z.number().min(0).max(20).default(3).describe('Exit cost (%)'),
      depreciationYears: z.number().int().min(1).max(60).optional().describe('Depreciation (yr)'),
      marginalTaxRatePct: z.number().min(0).max(55).default(20).describe('Tax rate (%)'),
    })
    .default({
      simulationYears: 10,
      rentGrowthPct: 1,
      expenseGrowthPct: 1,
      exitCostPct: 3,
      marginalTaxRatePct: 20,
    })
    .describe('Pro-forma assumptions'),
  output_mode: outputModeField,
});
export type LeveragedCashflowInput = z.infer<typeof LeveragedCashflowInput>;

export const LeveragedCashflowYear = z.object({
  year: z.number().int(),
  grossRent: z.number(),
  vacancyLoss: z.number(),
  effectiveIncome: z.number(),
  operatingExpense: z.number(),
  propertyTax: z.number(),
  noi: z.number(),
  interestPayment: z.number(),
  principalPayment: z.number(),
  debtService: z.number(),
  beforeTaxCashflow: z.number(),
  depreciation: z.number(),
  taxableIncome: z.number(),
  estimatedTax: z.number(),
  afterTaxCashflow: z.number(),
  loanBalance: z.number(),
  cumulativeAfterTaxCashflow: z.number(),
  dscr: z.number().nullable(),
});
export type LeveragedCashflowYear = z.infer<typeof LeveragedCashflowYear>;

export const LeveragedCashflowOutput = z.object({
  prefecture: z.string(),
  city: z.string(),
  district: z.string().nullable(),
  summary: z.string(),
  summaryKpis: z.object({
    initialEquity: z.number(),
    loanAmount: z.number(),
    ltvPct: z.number(),
    annualDebtServiceYear1: z.number(),
    year1Noi: z.number(),
    year1Dscr: z.number().nullable(),
    year1CashOnCashPct: z.number().nullable(),
    minDscr: z.number().nullable(),
    totalAfterTaxCashflow: z.number(),
    terminalSaleProceeds: z.number().nullable(),
    tenYearIrrPct: z.number().nullable(),
    equityMultiple: z.number().nullable(),
  }),
  assumptions: z.object({
    simulationYears: z.number(),
    interestRatePct: z.number(),
    termYears: z.number(),
    paymentType: LeveragedPaymentType,
    rentGrowthPct: z.number(),
    expenseGrowthPct: z.number(),
    vacancyRate: z.number(),
    depreciationYears: z.number(),
    marginalTaxRatePct: z.number(),
  }),
  yearlyRows: z.array(LeveragedCashflowYear),
  sensitivity: z.array(
    z.object({
      label: z.string(),
      interestRatePct: z.number(),
      vacancyRate: z.number(),
      tenYearIrrPct: z.number().nullable(),
      totalAfterTaxCashflow: z.number(),
      minDscr: z.number().nullable(),
    }),
  ),
  redFlags: z.array(z.string()),
  recommendations: z.array(z.string()),
  markdownReport: z.string(),
  dashboardUri: z.string(),
  attribution: z.string(),
});
export type LeveragedCashflowOutput = z.infer<typeof LeveragedCashflowOutput>;

// ── composite_value_score (v6.12.0) ──

// ── get_real_estate_macro_snapshot (bundled data + optional e-Stat / FRED) ──

export const MacroSnapshotInput = z.object({
  prefecture: prefectureField,
  area: z.string().optional().describe('Optional city filter'),
  includeExternalSeries: z
    .boolean()
    .default(true)
    .describe('Fetch e-Stat starts & FRED policy rate'),
  _licenseKey: licenseKeyField,
});
export type MacroSnapshotInput = z.infer<typeof MacroSnapshotInput>;

export const MacroSnapshotOutput = z.object({
  prefectureKey: z.string(),
  prefectureDisplay: z.string(),
  areaFilter: z.string().nullable(),
  landPrice: z.object({
    latestYear: z.number().nullable(),
    priorYear: z.number().nullable(),
    medianLatestPerSqm: z.number().nullable(),
    medianPriorPerSqm: z.number().nullable(),
    yoyMedianPct: z.number().nullable(),
    avgChangeRateLatestYear: z.number().nullable(),
    rowsLatestYear: z.number(),
  }),
  transactions: z.object({
    years: z.array(
      z.object({
        year: z.number(),
        count: z.number(),
        medianPricePerSqm: z.number().nullable(),
      }),
    ),
    definition: z.string(),
  }),
  population: z.object({
    avgDecline2050: z.number().nullable(),
    municipalityCount: z.number(),
    definition: z.string(),
  }),
  construction: z
    .object({
      latestTime: z.string(),
      latestTotal: z.number(),
      priorTime: z.string().nullable(),
      priorTotal: z.number().nullable(),
      yoyPct: z.number().nullable(),
      attribution: z.string(),
    })
    .nullable(),
  policyRate: z
    .object({
      seriesId: z.string(),
      latestObservationDate: z.string(),
      latestRatePct: z.number(),
      yearAgoObservationDate: z.string(),
      yearAgoRatePct: z.number(),
      deltaPercentagePoints: z.number(),
      sourceUrl: z.string(),
      attribution: z.string(),
    })
    .nullable(),
  externalWarnings: z.array(z.string()),
  summary: z.string(),
  attribution: z.array(z.string()),
});
export type MacroSnapshotOutput = z.infer<typeof MacroSnapshotOutput>;

export const CompositeAxisWeights = z
  .object({
    landPrice: z.number().min(0).max(1).default(0.25).describe('Weight for land price axis (0-1)'),
    education: z
      .number()
      .min(0)
      .max(1)
      .default(0.2)
      .describe('Weight for education/school axis (0-1)'),
    transport: z
      .number()
      .min(0)
      .max(1)
      .default(0.2)
      .describe('Weight for transport accessibility axis (0-1)'),
    futurePlan: z
      .number()
      .min(0)
      .max(1)
      .default(0.2)
      .describe('Weight for future development plan axis (0-1)'),
    riskSafety: z
      .number()
      .min(0)
      .max(1)
      .default(0.15)
      .describe('Weight for risk/safety axis (0-1)'),
  })
  .describe('Custom weights for the 5-axis composite score');

export const CompositeValueScoreInput = z.object({
  prefecture: prefectureField,
  area: z.string().describe("Target area (e.g. '名古屋市中区', '新宿区') | 対象エリア"),
  horizon: z.enum(['1y', '3y', '5y']).default('3y').describe('Analysis horizon | 分析期間'),
  weights: CompositeAxisWeights.optional().describe(
    'Custom axis weights (defaults: 0.25/0.20/0.20/0.20/0.15) | 軸の重み',
  ),
  includeNarrative: z
    .boolean()
    .default(true)
    .describe('Generate AI narrative summary (requires Gemini API key) | AI ナラティブ生成'),
  includeMarkdown: z
    .boolean()
    .default(true)
    .describe('Include Markdown report | Markdown レポートを含む'),
  output_mode: outputModeField,
});
export type CompositeValueScoreInput = z.infer<typeof CompositeValueScoreInput>;

export const CompositeAxisScore = z.object({
  axis: z.string().describe('Axis name'),
  label: z.string().describe('Display label (JP)'),
  score: z.number().min(0).max(100).describe('Normalized score 0-100'),
  rawValue: z.string().describe('Human-readable raw metric'),
  evidence: z.string().describe('Data source citation'),
});
export type CompositeAxisScore = z.infer<typeof CompositeAxisScore>;

export const CompositeValueScoreOutput = z.object({
  compositeScore: z.number().min(0).max(100).describe('Overall composite score 0-100'),
  tier: z.enum(['S', 'A', 'B', 'C']).describe('Tier rating: S(80+) A(65-79) B(50-64) C(<50)'),
  axes: z.array(CompositeAxisScore).describe('Per-axis scores with evidence'),
  peerComparison: z
    .array(
      z.object({
        city: z.string(),
        compositeScore: z.number(),
        tier: z.enum(['S', 'A', 'B', 'C']),
        zScore: z.number().describe('Standard deviations from prefecture mean'),
      }),
    )
    .describe('Top/bottom peer cities for comparison'),
  narrative: z.string().optional().describe('AI-generated executive summary (if Gemini available)'),
  markdownReport: z.string().optional().describe('Full Markdown report'),
  attribution: z.string(),
});
export type CompositeValueScoreOutput = z.infer<typeof CompositeValueScoreOutput>;

// ── v6.15.0 Price Triangulation ────────────────────────────────────────────

export const ArbitrageSignalType = z.enum([
  'discount', // 取引価格 < 路線価 → 割安・買い場シグナル
  'inheritance_edge', // 路線価/公示比 < 0.75 → 相続税評価有利
  'overheated', // 取引/公示比 > 1.30 → 市場過熱
  'fair', // 標準範囲
]);
export type ArbitrageSignalType = z.infer<typeof ArbitrageSignalType>;

export const ArbitrageScanInput = z.object({
  prefecture: prefectureField,
  signalType: ArbitrageSignalType.optional().describe('Filter by signal type'),
  limit: z.number().int().min(1).max(20).default(10).describe('Max cities (1-20)'),
  includeLive: z.boolean().default(false).describe('Fetch live MLIT data'),
  output_mode: outputModeField,
});
export type ArbitrageScanInput = z.infer<typeof ArbitrageScanInput>;

export const ArbitrageSignalItem = z.object({
  city: z.string(),
  rosenka: z.number(),
  koji: z.number(),
  transactionMedian: z.number(),
  rosenkaKojiRatio: z.number(),
  transactionKojiRatio: z.number(),
  assessmentGap: z.number(),
  signal: ArbitrageSignalType,
  interpretation: z.string(),
});
export type ArbitrageSignalItem = z.infer<typeof ArbitrageSignalItem>;

export const ArbitrageScanOutput = z.object({
  prefecture: z.string(),
  scannedCities: z.number(),
  items: z.array(ArbitrageSignalItem),
  benchmark: z.object({
    nationalRosenkaKojiRatio: z.number(),
    nationalTxKojiRatio: z.number(),
  }),
  dataMethodologyNote: z.string(),
  markdownReport: z.string(),
  dataYear: z.number(),
  liveDataUsed: z.boolean(),
  attribution: z.string(),
});
export type ArbitrageScanOutput = z.infer<typeof ArbitrageScanOutput>;

// ── analyze_commute_accessibility (internal analysis helper types) ──
export const AnalyzeCommuteAccessibilityInput = z.object({
  prefecture: prefectureField,
  city: z.string().optional().describe("市区町村（例: '名古屋市中村区'、'世田谷区'）"),
  address: z.string().optional().describe("詳細住所または建物名"),
  latitude: z.number().optional().describe('緯度'),
  longitude: z.number().optional().describe('経度'),
});
export type AnalyzeCommuteAccessibilityInput = z.infer<typeof AnalyzeCommuteAccessibilityInput>;

export const CommuteDestination = z.object({
  name: z.string().describe('主要ハブ駅名 (例: 名古屋、栄、東京、新宿、梅田)'),
  distanceKm: z.number().describe('直線距離または道路距離 (km)'),
  estimatedTimeMin: z.number().describe('推定または実測の所要時間 (分)'),
  routeDescription: z.string().describe('利用する主な路線と経路の説明'),
  mode: z.enum(['transit', 'driving', 'walking']),
});
export type CommuteDestination = z.infer<typeof CommuteDestination>;

export const AnalyzeCommuteAccessibilityOutput = z.object({
  latitude: z.number(),
  longitude: z.number(),
  closestStation: z.string().describe('最寄り駅名'),
  closestStationDistanceKm: z.number().describe('最寄り駅までの距離 (km)'),
  closestStationWalkMin: z.number().describe('最寄り駅までの徒歩分数'),
  accessibilityScore: z.number().min(0).max(100).describe('総合利便性スコア (0-100)'),
  destinations: z.array(CommuteDestination).describe('各主要駅への通勤アクセス詳細'),
  hasLiveTraffic: z.boolean().describe('Google Maps APIのライブ路線・交通データを使用したか'),
  transitScoreCategory: z.enum(['excellent', 'very_good', 'good', 'fair', 'poor']).describe('利便性カテゴリ'),
  markdownReport: z.string().describe('Markdown形式の詳細通勤レポート'),
  attribution: z.string(),
});
export type AnalyzeCommuteAccessibilityOutput = z.infer<typeof AnalyzeCommuteAccessibilityOutput>;

// ── optimize_portfolio_allocation (v2.8 premium) ──
export const PortfolioProperty = z
  .object({
    name: z.string().describe('Property name'),
    prefecture: z.string().describe('Prefecture (JA/EN)'),
    city: z.string().describe('City or ward (JA/EN)'),
    purchasePriceJpy: z.number().describe('Price (JPY)'),
    annualRentJpy: z.number().describe('Annual rent (JPY)'),
    propertyType: z
      .enum(['residential', 'commercial', 'office', 'mixed'])
      .describe('Asset class'),
    latitude: z.number().optional().describe('Optional latitude'),
    longitude: z.number().optional().describe('Optional longitude'),
  })
  .describe('Portfolio property');

export const OptimizePortfolioInput = z.object({
  properties: z.array(PortfolioProperty).describe('Properties to optimize'),
  targetGoal: z
    .enum(['yield_max', 'risk_min', 'balanced'])
    .default('balanced')
    .describe('Optimization goal'),
  exportCsv: z.boolean().optional().default(false).describe('Export CSV artifact'),
  _licenseKey: licenseKeyField,
});
export type OptimizePortfolioInput = z.infer<typeof OptimizePortfolioInput>;

export const PortfolioAnalysisItem = z.object({
  name: z.string(),
  currentYield: z.number(),
  hazardRiskScore: z.number(),
  landPriceTrendCagr: z.number(),
  riskAdjustedReturnScore: z.number(),
  actionRecommendation: z.string(),
});
export type PortfolioAnalysisItem = z.infer<typeof PortfolioAnalysisItem>;

export const OptimizePortfolioOutput = z.object({
  totalAssetsJpy: z.number(),
  overallYield: z.number(),
  portfolioRiskScore: z.number().min(0).max(100),
  diversificationScore: z.number().min(0).max(100),
  items: z.array(PortfolioAnalysisItem),
  optimizationStrategyJa: z.string(),
  markdownReport: z.string(),
  attribution: z.string(),
});
export type OptimizePortfolioOutput = z.infer<typeof OptimizePortfolioOutput>;

// ── audit_zoning_compliance (v2.8 premium) ──
export const AuditZoningComplianceInput = z.object({
  prefecture: prefectureField,
  city: z.string().describe("市区町村（例: '名古屋市中区'）"),
  address: z.string().optional().describe('詳細住所'),
  latitude: z.number().optional().describe('緯度'),
  longitude: z.number().optional().describe('経度'),
  proposedUse: z.enum(['residential', 'commercial', 'industrial', 'office', 'mixed']),
  proposedHeightM: z.number().describe('計画建物の高さ (m)'),
  proposedFloors: z.number().int().describe('計画建物の階数'),
  proposedBuildingAreaSqm: z.number().describe('計画建物の建築面積 (㎡)'),
  proposedTotalFloorAreaSqm: z.number().describe('計画建物の延床面積 (㎡)'),
  siteAreaSqm: z.number().describe('敷地面積 (㎡)'),
  frontRoadWidthM: z.number().describe('前面道路幅員 (m)'),
});
export type AuditZoningComplianceInput = z.infer<typeof AuditZoningComplianceInput>;

export const AuditZoningComplianceOutput = z.object({
  latitude: z.number(),
  longitude: z.number(),
  zoningType: z.string().describe('用途地域種別'),
  legalMaxCoverageRatio: z.number().describe('法定最大建蔽率 (%)'),
  legalMaxFloorAreaRatio: z.number().describe('法定最大容積率 (%)'),
  proposedCoverageRatio: z.number().describe('計画建蔽率 (%)'),
  proposedFloorAreaRatio: z.number().describe('計画容積率 (%)'),
  useCompliant: z.boolean().describe('用途地域制限を満たすか'),
  coverageRatioCompliant: z.boolean().describe('建蔽率が法定内か'),
  floorAreaRatioCompliant: z.boolean().describe('容積率が法定内か'),
  slantLineCompliant: z.boolean().describe('道路・隣地斜線制限を満たすか'),
  heightLimitCompliant: z.boolean().describe('絶対高さ制限を満たすか'),
  isFullyCompliant: z.boolean().describe('すべての規制に適合しているか'),
  complianceSummaryJa: z.string().describe('適合性状況の日本語要約'),
  optimizationTipsJa: z.array(z.string()).describe('容積最大化・最適化のためのアドバイス'),
  markdownReport: z.string().describe('Markdown形式の詳細監査レポート'),
  attribution: z.string(),
});
export type AuditZoningComplianceOutput = z.infer<typeof AuditZoningComplianceOutput>;

// ── forecast_demographic_shift (v2.8 premium) ──
export const ForecastDemographicShiftInput = z.object({
  prefecture: prefectureField,
  city: z.string().describe("市区町村（例: '名古屋市中区'）"),
  neighborhood: z.string().optional().describe("町丁目（例: '栄3丁目'）"),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});
export type ForecastDemographicShiftInput = z.infer<typeof ForecastDemographicShiftInput>;

export const DemographicForecastYear = z.object({
  year: z.number(),
  estimatedPopulation: z.number(),
  estimatedHouseholds: z.number(),
  agingRate: z.number(),
  familyRatio: z.number(),
  pedestrianFlowIndex: z.number(),
});
export type DemographicForecastYear = z.infer<typeof DemographicForecastYear>;

export const ForecastDemographicShiftOutput = z.object({
  city: z.string(),
  neighborhood: z.string().optional(),
  growthCategory: z.enum(['active_growth', 'stable', 'moderate_decline', 'rapid_decline']).describe('エリア成長性分類'),
  growthCategoryJa: z.string(),
  timeline: z.array(DemographicForecastYear).describe('10年後（および2050年）までの推移予測データ'),
  tenYearPopulationChangeRate: z.number().describe('10年間の人口増減率（%）'),
  tenYearPedestrianFlowChangeRate: z.number().describe('10年間の人流増減率（%）'),
  forecastSummaryJa: z.string().describe('将来予測の日本語サマリー'),
  markdownReport: z.string().describe('Markdown形式の詳細将来予測レポート'),
  attribution: z.string(),
});
export type ForecastDemographicShiftOutput = z.infer<typeof ForecastDemographicShiftOutput>;

export const CheckZoningInput = z.object({
  prefecture: prefectureField,
  city: z.string().default('名古屋市中区').describe('City or ward (JA/EN)'),
  district: z.string().optional().describe('Optional district filter'),
  proposedUse: z
    .enum(['residential', 'commercial', 'office', 'industrial', 'mixed'])
    .optional()
    .describe('Proposed building use'),
  siteAreaSqm: z.number().positive().optional().describe('Site area (sqm; enables audit)'),
  proposedBuildingAreaSqm: z.number().positive().optional().describe('Footprint area (sqm)'),
  proposedTotalFloorAreaSqm: z.number().positive().optional().describe('Total floor area (sqm)'),
  proposedHeightM: z.number().positive().optional().describe('Building height (m)'),
  proposedFloors: z.number().int().positive().optional().describe('Building floors'),
  frontRoadWidthM: z.number().positive().optional().describe('Front road width (m)'),
});
export type CheckZoningInput = z.infer<typeof CheckZoningInput>;

export const CheckZoningOutput = z.object({
  prefecture: z.string(),
  city: z.string(),
  records: z.array(
    z.object({
      city: z.string(),
      district: z.string(),
      zone_type: z.string(),
      coverage_ratio: z.number(),
      floor_area_ratio: z.number(),
      height_limit: z.number().nullable(),
    }),
  ),
  zoneDistribution: z.record(z.string(), z.number()),
  primaryZoneType: z.string(),
  legalMaxCoverageRatio: z.number(),
  legalMaxFloorAreaRatio: z.number(),
  legalHeightLimit: z.number().nullable(),
  complianceAudit: z
    .object({
      isFullyCompliant: z.boolean(),
      useCompliant: z.boolean(),
      coverageRatioCompliant: z.boolean(),
      floorAreaRatioCompliant: z.boolean(),
      slantLineCompliant: z.boolean(),
      heightLimitCompliant: z.boolean(),
      proposedCoverageRatio: z.number(),
      proposedFloorAreaRatio: z.number(),
      complianceSummaryJa: z.string(),
      optimizationTipsJa: z.array(z.string()),
    })
    .optional(),
  summary: z.string(),
  attribution: z.string(),
});
export type CheckZoningOutput = z.infer<typeof CheckZoningOutput>;

export const ForecastMarketTrendInput = z.object({
  prefecture: prefectureField,
  city: z.string().default('名古屋市中区').describe('City or ward (JA/EN)'),
  neighborhood: z.string().optional().describe('Optional cho-me'),
  horizon: z.enum(['3y', '5y', '10y']).default('5y').describe('Forecast horizon'),
  output_mode: outputModeField,
});
export type ForecastMarketTrendInput = z.infer<typeof ForecastMarketTrendInput>;

export const ForecastMarketTrendOutput = z.object({
  prefecture: z.string(),
  city: z.string(),
  horizon: z.enum(['3y', '5y', '10y']),
  currentPricePerSqm: z.number().nullable(),
  projectedPricePerSqm: z.number().nullable(),
  priceCagrPct: z.number().nullable(),
  priceSignal: z.enum(['bullish', 'neutral', 'bearish']),
  pop2020: z.number(),
  pop2030: z.number(),
  pop2040: z.number(),
  pop2050: z.number(),
  declineRate2050Pct: z.number(),
  tenYearPopulationChangeRate: z.number(),
  agingRate2035: z.number(),
  growthCategory: z.enum(['active_growth', 'stable', 'moderate_decline', 'rapid_decline']),
  growthCategoryJa: z.string(),
  timeline: z.array(DemographicForecastYear),
  priceSeries: z.array(LandPriceForecastPoint),
  summary: z.string(),
  markdownReport: z.string(),
  attribution: z.string(),
});
export type ForecastMarketTrendOutput = z.infer<typeof ForecastMarketTrendOutput>;

// ── Compact wire outputSchemas (full top-level validation, reduced tools/list JSON overhead) ──

export const DiscoverOpportunitiesWireOutput = z.object({
  summary: z.string(),
  cards: z.array(z.record(z.string(), z.unknown())),
  dataCoverage: z.object({
    prefecture: z.string(),
    citiesScanned: z.number(),
    availableMetrics: z.array(z.string()),
    missingMetrics: z.array(z.string()),
  }),
  nextActions: z.array(z.string()),
  attribution: z.string(),
  markdownReport: z.string().optional(),
});

export const ComparePrefecturesWireOutput = z.object({
  summary: z.string(),
  scores: z.array(z.record(z.string(), z.unknown())),
  ranking: z.array(z.record(z.string(), z.unknown())),
  radarData: z.array(z.record(z.string(), z.unknown())),
  diffs: z.array(z.record(z.string(), z.unknown())),
  bestFor: z.object({ investment: z.string(), safety: z.string(), growth: z.string() }),
  markdownReport: z.string().optional(),
  unsupportedNotes: z.array(z.string()),
  attribution: z.string().optional(),
});

export const PurchaseReviewWireOutput = z.object({
  decision: PurchaseDecision,
  decisionLabel: z.string(),
  overallScore: z.number().min(0).max(100),
  priceScore: z.number().min(0).max(100),
  yieldScore: z.number().min(0).max(100),
  riskScore: z.number().min(0).max(100),
  futureScore: z.number().min(0).max(100),
  contractScore: z.number().min(0).max(100),
  keyNumbers: z.record(z.string(), z.number().nullable()),
  axes: z.array(z.record(z.string(), z.unknown())),
  redFlags: z.array(z.string()),
  negotiationPoints: z.array(z.string()),
  missingInformation: z.array(z.string()),
  recommendedClauses: z.array(z.record(z.string(), z.unknown())),
  dataSources: z.array(z.string()),
  markdownReport: z.string(),
  dashboardUri: z.string(),
  attribution: z.string(),
});

export const LeveragedCashflowWireOutput = z.object({
  prefecture: z.string(),
  city: z.string(),
  district: z.string().nullable(),
  summary: z.string(),
  summaryKpis: z.record(z.string(), z.number().nullable()),
  assumptions: z.record(z.string(), z.union([z.number(), z.string()])),
  yearlyRows: z.array(z.record(z.string(), z.number().nullable())),
  sensitivity: z.array(z.record(z.string(), z.union([z.number(), z.string()]).nullable())),
  redFlags: z.array(z.string()),
  recommendations: z.array(z.string()),
  markdownReport: z.string(),
  dashboardUri: z.string(),
  attribution: z.string(),
});

export const MacroSnapshotWireOutput = z.object({
  prefectureKey: z.string(),
  prefectureDisplay: z.string(),
  areaFilter: z.string().nullable(),
  landPrice: z.record(z.string(), z.number().nullable()),
  transactions: z.object({
    years: z.array(z.record(z.string(), z.number().nullable())),
    definition: z.string(),
  }),
  population: z.object({
    avgDecline2050: z.number().nullable(),
    municipalityCount: z.number(),
    definition: z.string(),
  }),
  construction: z.record(z.string(), z.unknown()).nullable(),
  policyRate: z.record(z.string(), z.unknown()).nullable(),
  externalWarnings: z.array(z.string()),
  summary: z.string(),
  attribution: z.array(z.string()),
});

export const AnalyzeAreaWireOutput = z.object({
  prefecture: z.string(),
  area: z.string(),
  neighborhood: z.string().optional(),
  focus: z.enum(['balanced', 'investment', 'family', 'corporate']),
  compositeScore: z.number().min(0).max(100),
  tier: z.enum(['S', 'A', 'B', 'C', 'D']),
  investmentScore: z.number().min(0).max(100),
  riskScore: z.number().min(0).max(100),
  landPricePerSqm: z.number(),
  priceChangeRate: z.number(),
  vacancyRate: z.number().nullable(),
  commuteHubStation: z.string(),
  commuteMinutes: z.number(),
  axes: z.array(z.record(z.string(), z.unknown())),
  keyInsights: z.array(z.string()),
  commuteDestinations: z.array(z.record(z.string(), z.unknown())),
  neighborhoodSummary: z.string().optional(),
  summary: z.string(),
  attribution: z.string(),
});

export const ForecastMarketTrendWireOutput = z.object({
  prefecture: z.string(),
  city: z.string(),
  horizon: z.enum(['3y', '5y', '10y']),
  currentPricePerSqm: z.number().nullable(),
  projectedPricePerSqm: z.number().nullable(),
  priceCagrPct: z.number().nullable(),
  priceSignal: z.enum(['bullish', 'neutral', 'bearish']),
  pop2020: z.number(),
  pop2030: z.number(),
  pop2040: z.number(),
  pop2050: z.number(),
  declineRate2050Pct: z.number(),
  tenYearPopulationChangeRate: z.number(),
  agingRate2035: z.number(),
  growthCategory: z.enum(['active_growth', 'stable', 'moderate_decline', 'rapid_decline']),
  growthCategoryJa: z.string(),
  timeline: z.array(z.record(z.string(), z.number())),
  priceSeries: z.array(z.record(z.string(), z.unknown())),
  summary: z.string(),
  markdownReport: z.string(),
  attribution: z.string(),
});

export const CheckZoningWireOutput = z.object({
  prefecture: z.string(),
  city: z.string(),
  records: z.array(z.record(z.string(), z.unknown())),
  zoneDistribution: z.record(z.string(), z.number()),
  primaryZoneType: z.string(),
  legalMaxCoverageRatio: z.number(),
  legalMaxFloorAreaRatio: z.number(),
  legalHeightLimit: z.number().nullable(),
  complianceAudit: z.record(z.string(), z.unknown()).optional(),
  summary: z.string(),
  attribution: z.string(),
});

export const StoreLocationWireOutput = z.object({
  overallScore: z.number().min(0).max(100),
  storeType: z.string(),
  city: z.string(),
  neighborhood: z.string().optional(),
  breakdown: z.record(z.string(), z.number()),
  keyCompetitors: z.array(z.record(z.string(), z.unknown())),
  differentiationSuggestions: z.array(z.string()),
  keyInsights: z.array(z.string()),
  markdownReport: z.string().optional(),
  attribution: z.string().optional(),
});

export const ArbitrageScanWireOutput = z.object({
  prefecture: z.string(),
  scannedCities: z.number(),
  items: z.array(z.record(z.string(), z.unknown())),
  benchmark: z.record(z.string(), z.number()),
  dataMethodologyNote: z.string(),
  markdownReport: z.string(),
  dataYear: z.number(),
  liveDataUsed: z.boolean(),
  attribution: z.string(),
});

export const GenerateReportWireOutput = z.object({
  markdownReport: z.string(),
  chartsData: z.record(z.string(), z.unknown()),
  riskHighlights: z.array(z.string()),
  attribution: z.string().optional(),
});

export const OptimizePortfolioWireOutput = z.object({
  totalAssetsJpy: z.number(),
  overallYield: z.number(),
  portfolioRiskScore: z.number().min(0).max(100),
  diversificationScore: z.number().min(0).max(100),
  items: z.array(z.record(z.string(), z.unknown())),
  optimizationStrategyJa: z.string(),
  markdownReport: z.string(),
  attribution: z.string(),
});
