import {
  McpServer,
  ResourceTemplate,
  completable,
  type CallToolResult,
} from '@modelcontextprotocol/server';
import { z } from 'zod';
import {
  registerAppTool,
  registerAppResource,
  getUiCapability,
  RESOURCE_MIME_TYPE,
} from '@modelcontextprotocol/ext-apps/server';
import { completePrefecture, completeArea } from './completion/area-completion.js';
import {
  SearchOutput,
  FetchOutput,
  AnalyzeAreaInput,
  AnalyzeAreaOutput,
  AssessRiskInput,
  AssessRiskOutput,
  GenerateReportInput,
  GenerateReportOutput,
  OpenMapDashboardInput,
  OpenMapDashboardOutput,
  ComparePrefecturesInput,
  ComparePrefecturesOutput,
  StoreLocationInput,
  StoreLocationOutput,
  ForecastMarketTrendInput,
  ForecastMarketTrendOutput,
  OptimizePortfolioInput,
  OptimizePortfolioOutput,
  CheckZoningInput,
  CheckZoningOutput,
  DiscoverOpportunitiesInput,
  DiscoverOpportunitiesOutput,
  MacroSnapshotInput,
  MacroSnapshotOutput,
  ArbitrageScanInput,
  ArbitrageScanOutput,
  PurchaseReviewInput,
  PurchaseReviewOutput,
  LeveragedCashflowInput,
  LeveragedCashflowOutput,
} from './schemas.js';
import { mcpSearch } from './tools/search.js';
import { mcpFetch } from './tools/fetch.js';
import { analyzeArea } from './tools/analyze_area.js';
import { assessPropertyRisk } from './tools/assess_property_risk.js';
import { generateAreaReport } from './tools/generate_area_report.js';
import { openMapDashboard } from './tools/open_map_dashboard.js';
import { comparePrefectures } from './tools/compare_prefectures.js';
import { evaluateStoreLocation } from './tools/evaluate_store_location.js';
import { forecastMarketTrend } from './tools/forecast_market_trend.js';
import { optimizePortfolioTool } from './tools/optimize_portfolio.js';
import { checkZoning } from './tools/check_zoning.js';
import { discoverOpportunitiesTool } from './tools/discover_opportunities.js';
import { getRealEstateMacroSnapshotTool } from './tools/get_real_estate_macro_snapshot.js';
import { detectArbitrageSignals } from './tools/detect_arbitrage_signals.js';
import { reviewPurchaseRecommendation } from './analysis/purchase_review.js';
import { simulateLeveragedCashflow } from './analysis/leveraged_cashflow.js';
import { getLandPriceResource } from './resources/land_price.js';
import { getFloodResource } from './resources/flood.js';
import { getPopulationResource } from './resources/population.js';
import { getDashboardHtml } from './resources/ui_dashboard.js';
import { ATTRIBUTION } from './data/attribution.js';
import { formatErrorMessage, isClientError } from './errors.js';
import { toolLogger, moduleLogger } from './logger.js';
import { verifyLicenseKeyOffline } from './auth/license.js';
import { checkToolCallBudget, recordToolCall } from './tier-usage.js';
import {
  isToolAllowed,
  isResourceAllowed,
  isPromptAllowed,
  resolveTier,
  type Tier,
} from './tiers.js';
import { saveArtifact, getArtifact, artifactPublicUrl } from './artifacts.js';
import { optimizePortfolioToCsv } from './export/csv.js';
import './data-loaders/index.js';

const log = moduleLogger('server');

const DASHBOARD_URI = 'ui://japan-real-estate-intel/dashboard';
const WIDGET_DOMAIN = 'https://realestate-mcp.jp';
const TILE_CDN = 'https://tile.openstreetmap.org';
const OSM_SUBDOMAIN_CDN = 'https://*.tile.openstreetmap.org';
const GSI_TILE_CDN = 'https://cyberjapandata.gsi.go.jp';

const DASHBOARD_CSP = {
  resourceDomains: [TILE_CDN, OSM_SUBDOMAIN_CDN, GSI_TILE_CDN],
  connectDomains: [TILE_CDN, OSM_SUBDOMAIN_CDN, GSI_TILE_CDN],
};

type ToolResultContent = CallToolResult['content'][number];

const RO_LOCAL = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const RO_OPENWORLD = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

const RO_LOCAL_ARTIFACT = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

function applyOutputMode<R extends CallToolResult>(
  result: R,
  tldr: string,
  mode: 'compact' | 'detailed' = 'compact',
  attribution: string = ATTRIBUTION,
): R {
  if (result.isError || result.content.length === 0) return result;
  const first = result.content[0];
  if (first.type !== 'text') return result;
  if (mode === 'compact') {
    return {
      ...result,
      content: [
        { type: 'text' as const, text: `**[TL;DR]** ${tldr}\n\n> ${attribution}` },
        ...result.content.slice(1),
      ],
    };
  }
  return {
    ...result,
    content: [
      { type: 'text' as const, text: `**[TL;DR]** ${tldr}\n\n${first.text}` },
      ...result.content.slice(1),
    ],
  };
}

function variableToString(v: string | string[] | undefined, fallback: string): string {
  const raw = Array.isArray(v) ? v[0] : v;
  if (!raw) return fallback;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function createServer(
  tierOrOptions?:
    | Tier
    | {
        activeTierOverride?: Tier;
        clientId?: string;
        transportMode?: 'stdio' | 'http';
        licenseKey?: string;
        getDynamicTier?: () => Tier | undefined;
        onTierUpgrade?: (tier: Tier) => void;
      },
  clientIdParam?: string,
): McpServer {
  const server = new McpServer({
    name: 'japan-real-estate-intel-mcp',
    version: '8.2.0',
  });

  let activeTier: Tier = 'free';
  let clientId: string | undefined;
  let transportMode: 'stdio' | 'http' = 'stdio';
  let licenseKey = process.env.LICENSE_KEY;
  let getDynamicTier: (() => Tier | undefined) | undefined;
  let onTierUpgrade: ((tier: Tier) => void) | undefined;

  if (tierOrOptions && typeof tierOrOptions === 'object') {
    activeTier = tierOrOptions.activeTierOverride ?? 'free';
    clientId = tierOrOptions.clientId;
    transportMode = tierOrOptions.transportMode ?? 'stdio';
    getDynamicTier = tierOrOptions.getDynamicTier;
    onTierUpgrade = tierOrOptions.onTierUpgrade;
    if (tierOrOptions.licenseKey) licenseKey = tierOrOptions.licenseKey;
  } else {
    activeTier = (tierOrOptions as Tier) ?? 'free';
    clientId = clientIdParam;
  }

  const TIER_RANK: Record<Tier, number> = { free: 0, pro: 1, enterprise: 2 };
  function currentTier(): Tier {
    const dyn = getDynamicTier?.();
    if (dyn && TIER_RANK[dyn] > TIER_RANK[activeTier]) {
      return dyn;
    }
    return activeTier;
  }

  function tryInlineLicenseUpgrade(
    rawKey?: string,
  ): { ok: true; tier: Tier } | { ok: false; reason: string } | null {
    if (!rawKey || !rawKey.trim()) return null;
    const key = rawKey.trim();
    if (process.env.NODE_ENV !== 'production') {
      if (key === 'test-valid-pro-key' || key === 'demo-pro-key') {
        return { ok: true, tier: 'pro' };
      }
      if (key === 'test-valid-enterprise-key' || key === 'demo-enterprise-key') {
        return { ok: true, tier: 'enterprise' };
      }
    }
    const res = verifyLicenseKeyOffline(key);
    if (res.success && (res.tier === 'pro' || res.tier === 'enterprise')) {
      return { ok: true, tier: res.tier };
    }
    return { ok: false, reason: res.reason ?? 'Invalid license key' };
  }

  const requestedTier = (process.env.DEFAULT_TIER as Tier) ?? 'free';

  if (tierOrOptions && typeof tierOrOptions === 'object' && tierOrOptions.activeTierOverride) {
    activeTier = tierOrOptions.activeTierOverride;
  } else if (typeof tierOrOptions === 'string') {
    activeTier = tierOrOptions;
  } else if (process.env.NODE_ENV === 'test') {
    activeTier = requestedTier;
  } else {
    resolveTier(requestedTier, licenseKey).then(({ tier, errorReason }) => {
      activeTier = tier;
      if (errorReason) {
        server
          .sendLoggingMessage({
            level: 'warning',
            data: { event: 'license_fallback', requestedTier, activeTier, reason: errorReason },
          })
          .catch(() => {});
        log.warn(
          { requestedTier, activeTier, reason: errorReason },
          'License verification failed — falling back to Free tier',
        );
      } else if (tier !== 'free') {
        server
          .sendLoggingMessage({ level: 'info', data: { event: 'license_success', activeTier } })
          .catch(() => {});
      }
    });
  }

  function clientSupportsUi(): boolean {
    const uiCap = getUiCapability(server.server.getClientCapabilities());
    return Boolean(uiCap?.mimeTypes?.includes(RESOURCE_MIME_TYPE));
  }

  function withErrorHandling<R extends CallToolResult>(
    toolName: string,
    prefecture: string,
    fn: () => Promise<R>,
    inlineLicenseKey?: string,
  ): Promise<R | { content: { type: 'text'; text: string }[]; isError: true }> {
    const inlineCheck = tryInlineLicenseUpgrade(inlineLicenseKey);
    if (inlineCheck?.ok) {
      if (TIER_RANK[inlineCheck.tier] > TIER_RANK[activeTier]) {
        activeTier = inlineCheck.tier;
      }
      onTierUpgrade?.(inlineCheck.tier);
    }

    const tier = currentTier();
    if (!isToolAllowed(tier, toolName)) {
      const msg =
        inlineCheck && !inlineCheck.ok
          ? `ツール "${toolName}" は現在のプラン (${tier}) では利用できません。ライセンスキーの検証に失敗しました (${inlineCheck.reason})。有効な Pro / Enterprise ライセンスキーを指定してください。`
          : `ツール "${toolName}" は現在のプラン (${tier}) では利用できません。アップグレードをご検討ください。`;
      server
        .sendLoggingMessage({
          level: 'warning',
          data: { tool: toolName, tier, event: 'tier_blocked' },
        })
        .catch(() => {});
      return Promise.resolve({
        content: [{ type: 'text' as const, text: msg }],
        isError: true,
      });
    }
    const budgetMsg = checkToolCallBudget(tier, clientId);
    if (budgetMsg) {
      server
        .sendLoggingMessage({
          level: 'warning',
          data: { tool: toolName, tier, event: 'quota_exceeded' },
        })
        .catch(() => {});
      return Promise.resolve({
        content: [{ type: 'text' as const, text: budgetMsg }],
        isError: true,
      });
    }
    recordToolCall(tier, clientId);
    const start = Date.now();
    server
      .sendLoggingMessage({ level: 'debug', data: { tool: toolName, prefecture, event: 'start' } })
      .catch(() => {});
    return fn().then(
      (result) => {
        const durationMs = Date.now() - start;
        toolLogger(toolName, prefecture, start);
        server
          .sendLoggingMessage({
            level: 'debug',
            data: { tool: toolName, prefecture, durationMs, event: 'ok' },
          })
          .catch(() => {});
        return result;
      },
      (err: unknown) => {
        const durationMs = Date.now() - start;
        toolLogger(toolName, prefecture, start, err);
        const message = formatErrorMessage(err);
        const isWarn = isClientError(err);
        server
          .sendLoggingMessage({
            level: isWarn ? 'warning' : 'error',
            data: { tool: toolName, prefecture, durationMs, error: message, event: 'fail' },
          })
          .catch(() => {});
        return {
          content: [{ type: 'text' as const, text: message }],
          isError: true,
        };
      },
    );
  }

  function withPromptTierCheck<TArgs, TRes>(
    promptName: string,
    handler: (args: TArgs) => TRes,
  ): (args: TArgs) => TRes {
    return (args: TArgs) => {
      const tier = currentTier();
      if (!isPromptAllowed(tier, promptName)) {
        throw new Error(
          `プロンプト "${promptName}" は現在のプラン (${tier}) では利用できません。アップグレードをご検討ください。`,
        );
      }
      return handler(args);
    };
  }

  function saveArtifactAndLink(
    data: Buffer | string,
    filename: string,
    mimeType: string,
    description: string,
  ): Extract<ToolResultContent, { type: 'resource_link' }> {
    const meta = saveArtifact(data, filename, mimeType);
    const uri =
      transportMode === 'http'
        ? artifactPublicUrl(meta.id, meta.filename)
        : `artifact://${meta.id}`;
    return { type: 'resource_link', uri, name: filename, description, mimeType };
  }

  // ── 16 Consolidated MCP Tools (3 server.registerTool + 13 registerAppTool) ──

  const SearchInput = z.object({
    query: z
      .string()
      .describe('検索クエリ（自然文OK。例: "名古屋", "東京 投資", "リスク 地震"）'),
  });

  server.registerTool(
    'search',
    {
      title: 'データカタログ検索',
      description:
        'Search the real estate data catalog for areas, tools, and data sources. | 不動産データカタログを検索し、関連するエリア・ツール・データソースの候補一覧を返す。',
      inputSchema: SearchInput,
      outputSchema: SearchOutput,
      annotations: { ...RO_LOCAL, title: 'データカタログ検索' },
    },
    (args) =>
      withErrorHandling('search', 'global', async () => {
        const result = mcpSearch({ query: args.query });
        const payload = { results: result.results };
        return {
          content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
          structuredContent: payload,
        };
      }),
  );

  const FetchInput = z.object({
    id: z
      .string()
      .describe('search ツールで取得したドキュメントID（例: "area:aichi:名古屋市中区"）'),
  });

  server.registerTool(
    'fetch',
    {
      title: 'ドキュメント取得',
      description:
        'Fetch full document by ID from search results. Returns area analysis and summaries in Markdown. | 検索結果のIDからドキュメント全文を取得する。',
      inputSchema: FetchInput,
      outputSchema: FetchOutput,
      annotations: { ...RO_LOCAL, title: 'ドキュメント取得' },
    },
    (args) =>
      withErrorHandling('fetch', 'global', async () => {
        const result = mcpFetch({ id: args.id });
        const payload = {
          id: result.id,
          title: result.title,
          text: result.text,
          url: result.url,
          metadata: result.metadata,
        };
        return {
          content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
          structuredContent: payload,
        };
      }),
  );

  server.registerTool(
    'generate_area_report',
    {
      title: 'エリアレポート生成',
      description:
        'Generate comprehensive area report in Markdown/PDF across 10 prefectures. | 10都府県対応の包括的エリア分析レポートをMarkdown/PDFで出力。',
      inputSchema: GenerateReportInput,
      outputSchema: GenerateReportOutput,
      annotations: { ...RO_LOCAL_ARTIFACT, title: 'エリアレポート生成' },
    },
    (args, ctx) =>
      withErrorHandling('generate_area_report', args.prefecture ?? '愛知県', async () => {
        const progressToken = ctx?.mcpReq?._meta?.progressToken;
        const onProgress = progressToken
          ? (progress: number, total: number, message?: string) => {
              ctx.mcpReq
                .notify({
                  method: 'notifications/progress',
                  params: { progressToken, progress, total, message },
                })
                .catch(() => {});
            }
          : undefined;
        const { pdfBase64, ...result } = await generateAreaReport(args, onProgress);
        const content: ToolResultContent[] = [{ type: 'text' as const, text: result.markdownReport }];
        if (pdfBase64) {
          content.push(
            saveArtifactAndLink(
              Buffer.from(pdfBase64, 'base64'),
              `${args.area}_report.pdf`,
              'application/pdf',
              `${args.area} 不動産調査レポート（PDF）`,
            ),
          );
        }
        return {
          content,
          structuredContent: { ...result, attribution: ATTRIBUTION },
        };
      }, args._licenseKey),
  );

  registerAppTool(
    server,
    'analyze_area',
    {
      title: 'エリア総合分析',
      description:
        'Unified 10-prefecture area analysis: composite 5-axis score, land price trend, disaster risk, vacancy rate, commute accessibility, and optional neighborhood drill-down (uses bundled public data plus optional MLIT, Google Maps, and Google Gemini APIs). | 10都府県対応の統合エリア分析（総合価値スコア・地価推移・災害リスク・空き家率・通勤アクセス・任意町丁目詳細。MLIT・Google Maps・Gemini API任意連携）。',
      inputSchema: AnalyzeAreaInput,
      outputSchema: AnalyzeAreaOutput,
      annotations: { ...RO_OPENWORLD, title: 'エリア総合分析' },
      _meta: { ui: { resourceUri: DASHBOARD_URI } },
    },
    (args) =>
      withErrorHandling('analyze_area', args.prefecture ?? '愛知県', async () => {
        const result = await analyzeArea(args);
        const detailedText = [
          `# ${result.prefecture} ${result.area} エリア総合分析`,
          '',
          result.summary,
          '',
          '## 5軸スコア',
          ...result.axes.map((a) => `- **${a.label}**: ${a.score}/100 (${a.rawValue})`),
          '',
          '## 主要インサイト',
          ...result.keyInsights.map((i) => `- ${i}`),
        ].join('\n');
        return applyOutputMode(
          {
            content: [{ type: 'text' as const, text: detailedText }],
            structuredContent: result,
          },
          result.summary,
          args.output_mode,
          result.attribution,
        );
      }),
  );

  registerAppTool(
    server,
    'assess_property_risk',
    {
      title: '災害リスク評価',
      description:
        'Assess property disaster risk: flood, landslide, and earthquake across 10 prefectures. | 浸水・土砂・地震リスクを統合スコアリング（全10都府県対応）。',
      inputSchema: AssessRiskInput,
      outputSchema: AssessRiskOutput,
      annotations: { ...RO_LOCAL, title: '災害リスク評価' },
      _meta: { ui: { resourceUri: DASHBOARD_URI } },
    },
    (args) =>
      withErrorHandling('assess_property_risk', args.prefecture ?? '愛知県', async () => {
        const result = assessPropertyRisk(args);
        return {
          content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
          structuredContent: { ...result, attribution: ATTRIBUTION },
        };
      }),
  );

  registerAppTool(
    server,
    'evaluate_store_location',
    {
      title: '店舗出店適地評価',
      description:
        'Evaluate store location suitability considering foot traffic, transport, and competitor distribution across 10 prefectures. | 人流・交通・競合分布から店舗出店適地を評価（全10都府県）。',
      inputSchema: StoreLocationInput,
      outputSchema: StoreLocationOutput,
      annotations: { ...RO_LOCAL, title: '店舗出店適地評価' },
      _meta: { ui: { resourceUri: DASHBOARD_URI } },
    },
    (args) =>
      withErrorHandling('evaluate_store_location', args.prefecture ?? '愛知県', async () => {
        const result = evaluateStoreLocation(args);
        return {
          content: [
            {
              type: 'text' as const,
              text: result.markdownReport ?? JSON.stringify(result, null, 2),
            },
          ],
          structuredContent: { ...result, attribution: ATTRIBUTION },
        };
      }, args._licenseKey),
  );

  registerAppTool(
    server,
    'discover_opportunities',
    {
      title: 'Opportunity Radar（エリア発見）',
      description:
        'Scan municipalities in a prefecture by goal (investment/store/family/office/development) and return ranked opportunity hypotheses (uses bundled public data plus optional MLIT and Google Gemini APIs). | 目的別に都道府県内をスキャンし有望エリア候補を返す（MLIT・Gemini API任意連携）。',
      inputSchema: DiscoverOpportunitiesInput,
      outputSchema: DiscoverOpportunitiesOutput,
      annotations: { ...RO_OPENWORLD, title: 'Opportunity Radar（エリア発見）' },
      _meta: { ui: { resourceUri: DASHBOARD_URI } },
    },
    (args) =>
      withErrorHandling('discover_opportunities', args.prefecture ?? '愛知県', async () => {
        const result = await discoverOpportunitiesTool(args);
        const topCard = result.cards?.[0];
        const tldr = topCard
          ? `${args.prefecture} トップ候補: ${topCard.city} (スコア ${topCard.score}/100、${topCard.signalType})`
          : `${args.prefecture} 機会スキャン完了 (${result.cards?.length ?? 0}件)`;
        return applyOutputMode(
          {
            content: [
              {
                type: 'text' as const,
                text: result.markdownReport ?? JSON.stringify(result, null, 2),
              },
            ],
            structuredContent: result,
          },
          tldr,
          args.output_mode,
        );
      }),
  );

  registerAppTool(
    server,
    'get_real_estate_macro_snapshot',
    {
      title: '不動産マクロスナップショット',
      description:
        'One-screen macro view: land price YoY, transaction counts, population decline to 2050, optional e-Stat starts and FRED policy rate. | 地価YoY・取引件数・2050人口減、e-Stat建築着工・FRED短期金利を一括表示。',
      inputSchema: MacroSnapshotInput,
      outputSchema: MacroSnapshotOutput,
      annotations: { ...RO_OPENWORLD, title: '不動産マクロスナップショット' },
      _meta: { ui: { resourceUri: DASHBOARD_URI } },
    },
    (args) =>
      withErrorHandling(
        'get_real_estate_macro_snapshot',
        args.prefecture ?? '愛知県',
        async () => {
          const r = await getRealEstateMacroSnapshotTool(args as Record<string, unknown>);
          return {
            content: r.content,
            structuredContent: r.structuredContent as z.infer<typeof MacroSnapshotOutput>,
          };
        },
        args._licenseKey,
      ),
  );

  registerAppTool(
    server,
    'detect_arbitrage_signals',
    {
      title: '価格トライアングル（裁定スキャン）',
      description:
        'Cross-check modeled rosenka (estimated at 0.80×koji benchmark), koji official land price, and transaction prices to detect discount/inheritance/overheated markets (uses bundled MLIT/e-Stat benchmark data plus optional live MLIT API). | 推計路線価基準（公示地価×0.80モデル）・公示地価・取引価格の三角測量で割安・相続有利・過熱エリアを検出（MLIT API任意連携）。',
      inputSchema: ArbitrageScanInput,
      outputSchema: ArbitrageScanOutput,
      annotations: { ...RO_OPENWORLD, title: '価格トライアングル（裁定スキャン）' },
      _meta: { ui: { resourceUri: DASHBOARD_URI } },
    },
    (args) =>
      withErrorHandling('detect_arbitrage_signals', args.prefecture ?? '愛知県', async () => {
        const output = await detectArbitrageSignals(args);
        const discountCount = output.items.filter((i) => i.signal === 'discount').length;
        const overheatCount = output.items.filter((i) => i.signal === 'overheated').length;
        const tldr = `${output.prefecture}: ${output.scannedCities}市区町村をスキャン — 割安 ${discountCount}件・過熱 ${overheatCount}件検出`;
        return applyOutputMode(
          {
            content: [{ type: 'text' as const, text: output.markdownReport }],
            structuredContent: output,
          },
          tldr,
          args.output_mode,
          output.attribution,
        );
      }),
  );

  registerAppTool(
    server,
    'review_purchase_recommendation',
    {
      title: '購入判断・契約レビュー',
      description:
        'Evaluate asking price vs local benchmarks, yield, risk, future potential, and contract clauses across 5 axes. | 売出価格と地域相場・利回り・リスク・契約条件を5軸で審査し購入判断を返す。',
      inputSchema: PurchaseReviewInput,
      outputSchema: PurchaseReviewOutput,
      annotations: { ...RO_LOCAL, title: '購入判断・契約レビュー' },
      _meta: { ui: { resourceUri: DASHBOARD_URI } },
    },
    (args) =>
      withErrorHandling('review_purchase_recommendation', args.city ?? '不明', async () => {
        const output = await reviewPurchaseRecommendation(args);
        const tldr = `${args.city}: 総合スコア${output.overallScore}点（${output.decisionLabel}）`;
        return applyOutputMode(
          {
            content: [{ type: 'text' as const, text: output.markdownReport }],
            structuredContent: output,
          },
          tldr,
          args.output_mode,
        );
      }, args._licenseKey),
  );

  registerAppTool(
    server,
    'simulate_leveraged_cashflow',
    {
      title: 'レバレッジ10年キャッシュフロー試算',
      description:
        '10-year leveraged pro-forma: annual NOI, debt service, after-tax CF, DSCR, IRR, equity multiple, and sensitivity. | 融資条件から10年年次収支・DSCR・税引後CF・IRR・感応度を試算。',
      inputSchema: LeveragedCashflowInput,
      outputSchema: LeveragedCashflowOutput,
      annotations: { ...RO_LOCAL, title: 'レバレッジ10年キャッシュフロー試算' },
      _meta: { ui: { resourceUri: DASHBOARD_URI } },
    },
    (args) =>
      withErrorHandling('simulate_leveraged_cashflow', args.city ?? '不明', async () => {
        const output = await simulateLeveragedCashflow(args);
        const tldr = `${args.city}: ${output.summary}`;
        return applyOutputMode(
          {
            content: [{ type: 'text' as const, text: output.markdownReport }],
            structuredContent: output,
          },
          tldr,
          args.output_mode,
        );
      }),
  );

  registerAppTool(
    server,
    'compare_prefectures',
    {
      title: '都道府県比較',
      description:
        'Compare 2-5 prefectures across land price, risk, investment score, and optional XLSX export. | 最大5都道府県を横断比較（全10都府県・Excel出力対応）。',
      inputSchema: ComparePrefecturesInput,
      outputSchema: ComparePrefecturesOutput,
      annotations: { ...RO_LOCAL_ARTIFACT, title: '都道府県比較' },
      _meta: { ui: { resourceUri: DASHBOARD_URI } },
    },
    (args) =>
      withErrorHandling('compare_prefectures', 'multi', async () => {
        const { xlsxBase64, ...result } = comparePrefectures(args);
        const content: ToolResultContent[] = [
          {
            type: 'text' as const,
            text: result.markdownReport ?? JSON.stringify(result, null, 2),
          },
        ];
        if (xlsxBase64) {
          content.push(
            saveArtifactAndLink(
              Buffer.from(xlsxBase64, 'base64'),
              'prefecture_comparison.xlsx',
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              '都道府県比較（Excel）',
            ),
          );
        }
        return {
          content,
          structuredContent: { ...result, attribution: ATTRIBUTION },
        };
      }, args._licenseKey),
  );

  registerAppTool(
    server,
    'forecast_market_trend',
    {
      title: '市場・人口将来予測',
      description:
        'Combined land price CAGR projection and NIPSSR demographic/aging/pedestrian-flow outlook across 10 prefectures. | 地価トレンド予測とNIPSSR人口・高齢化・人流推計を統合出力。',
      inputSchema: ForecastMarketTrendInput,
      outputSchema: ForecastMarketTrendOutput,
      annotations: { ...RO_LOCAL, title: '市場・人口将来予測' },
      _meta: { ui: { resourceUri: DASHBOARD_URI } },
    },
    (args) =>
      withErrorHandling('forecast_market_trend', args.prefecture ?? '愛知県', async () => {
        const output = await forecastMarketTrend(args);
        return applyOutputMode(
          {
            content: [{ type: 'text' as const, text: output.markdownReport }],
            structuredContent: output,
          },
          output.summary,
          args.output_mode,
          output.attribution,
        );
      }),
  );

  registerAppTool(
    server,
    'optimize_portfolio',
    {
      title: 'ポートフォリオ最適化',
      description:
        'Optimize real estate portfolio risk & return across prefectures with optional CSV export. | 複数物件の利回り・災害リスク・分散度を評価し最適配分戦略を提案（CSV出力対応）。',
      inputSchema: OptimizePortfolioInput,
      outputSchema: OptimizePortfolioOutput,
      annotations: { ...RO_LOCAL_ARTIFACT, title: 'ポートフォリオ最適化' },
      _meta: { ui: { resourceUri: DASHBOARD_URI } },
    },
    (args) =>
      withErrorHandling('optimize_portfolio', 'multi', async () => {
        const output = await optimizePortfolioTool(args);
        const content: ToolResultContent[] = [
          { type: 'text' as const, text: output.markdownReport },
        ];
        if (args.exportCsv) {
          content.push(
            saveArtifactAndLink(
              optimizePortfolioToCsv(output),
              'portfolio_analysis.csv',
              'text/csv',
              'ポートフォリオ分析（CSV）',
            ),
          );
        }
        return {
          content,
          structuredContent: output,
        };
      }, args._licenseKey),
  );

  registerAppTool(
    server,
    'check_zoning',
    {
      title: '用途地域・建築法規チェック',
      description:
        'Look up local zoning rules and optionally audit a proposed building plan (use, coverage ratio, FAR, slant line, height limit). | 用途地域照会および建蔽率・容積率・斜線制限の適合監査を実行。',
      inputSchema: CheckZoningInput,
      outputSchema: CheckZoningOutput,
      annotations: { ...RO_LOCAL, title: '用途地域・建築法規チェック' },
      _meta: { ui: { resourceUri: DASHBOARD_URI } },
    },
    (args) =>
      withErrorHandling('check_zoning', args.prefecture ?? '愛知県', async () => {
        const output = await checkZoning(args);
        return {
          content: [{ type: 'text' as const, text: output.summary }],
          structuredContent: output,
        };
      }),
  );

  registerAppTool(
    server,
    'open_map_dashboard',
    {
      title: 'インタラクティブ地図表示',
      description:
        'Open the interactive 2D real estate map dashboard centered on the requested prefecture, area, and layer. | 指定都道府県・市区町村・レイヤーでインタラクティブ2D不動産マップを開く。',
      inputSchema: OpenMapDashboardInput,
      outputSchema: OpenMapDashboardOutput,
      annotations: { ...RO_LOCAL, title: 'インタラクティブ地図表示' },
      _meta: {
        ui: { resourceUri: DASHBOARD_URI },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: '不動産マップ' },
            { type: 'global', title: '日本不動産マップ' },
          ],
        },
      },
    },
    (args) =>
      withErrorHandling('open_map_dashboard', args.prefecture ?? '愛知県', async () => {
        const result = openMapDashboard(args);
        const uiNote = clientSupportsUi()
          ? ''
          : '\n（非UIクライアント環境のためテキストサマリーを表示しています）';
        return {
          content: [{ type: 'text' as const, text: `${result.summary}${uiNote}` }],
          structuredContent: result,
        };
      }),
  );

  // ── 5 Resources (4 ResourceTemplates + 1 MCP App UI resource) ────────────

  server.registerResource(
    'artifact',
    new ResourceTemplate('artifact://{id}', { list: undefined }),
    {
      description:
        '生成済みレポート/CSV/Excelアーティファクト（TTL付き、resource_linkとして返却される）',
    },
    async (uri, variables) => {
      const id = variableToString(variables.id, '');
      const artifact = id ? getArtifact(id) : null;
      if (!artifact) {
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: 'text/plain' as const,
              text: 'アーティファクトが見つかりません（有効期限切れ、または存在しないIDです）。',
            },
          ],
        };
      }
      const isText = artifact.metadata.mimeType.startsWith('text/');
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: artifact.metadata.mimeType,
            ...(isText
              ? { text: artifact.data.toString('utf-8') }
              : { blob: artifact.data.toString('base64') }),
          },
        ],
      };
    },
  );

  function safeResource(
    name: string,
    fn: () => string,
    uri: URL,
  ): { contents: { uri: string; mimeType: 'application/json'; text: string }[] } {
    try {
      return { contents: [{ uri: uri.href, mimeType: 'application/json' as const, text: fn() }] };
    } catch (err: unknown) {
      const message = formatErrorMessage(err);
      server
        .sendLoggingMessage({
          level: 'warning',
          data: { resource: name, error: message, event: 'resource_error' },
        })
        .catch(() => {});
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json' as const,
            text: JSON.stringify({ error: message }),
          },
        ],
      };
    }
  }

  server.registerResource(
    'land-price',
    new ResourceTemplate('realestate://land-price/{prefecture}/{area}', { list: undefined }),
    {
      description: '地価公示データ（prefecture=都道府県キー、area=市区町村名）',
      mimeType: 'application/json',
    },
    async (uri, variables) => {
      if (!isResourceAllowed(currentTier(), uri.href)) {
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: 'application/json' as const,
              text: JSON.stringify({
                error: `リソース "${uri.href}" は現在のプラン (${currentTier()}) では利用できません。`,
              }),
            },
          ],
        };
      }
      const prefecture = variableToString(variables.prefecture, 'aichi');
      const area = variableToString(variables.area, '名古屋市');
      return safeResource('land-price', () => getLandPriceResource(prefecture, area), uri);
    },
  );

  server.registerResource(
    'flood',
    new ResourceTemplate('hazard://flood/{prefecture}/{area}', { list: undefined }),
    {
      description: '浸水リスクGeoJSONデータ（prefecture=都道府県キー、area=市区町村名）',
      mimeType: 'application/json',
    },
    async (uri, variables) => {
      if (!isResourceAllowed(currentTier(), uri.href)) {
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: 'application/json' as const,
              text: JSON.stringify({
                error: `リソース "${uri.href}" は現在のプラン (${currentTier()}) では利用できません。`,
              }),
            },
          ],
        };
      }
      const prefecture = variableToString(variables.prefecture, 'aichi');
      const area = variableToString(variables.area, '名古屋市');
      return safeResource('flood', () => getFloodResource(prefecture, area), uri);
    },
  );

  server.registerResource(
    'population',
    new ResourceTemplate('stats://population-trend/{prefecture}/{area}', { list: undefined }),
    {
      description: '人口推移データ（prefecture=都道府県キー、area=市区町村名）',
      mimeType: 'application/json',
    },
    async (uri, variables) => {
      if (!isResourceAllowed(currentTier(), uri.href)) {
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: 'application/json' as const,
              text: JSON.stringify({
                error: `リソース "${uri.href}" は現在のプラン (${currentTier()}) では利用できません。`,
              }),
            },
          ],
        };
      }
      const prefecture = variableToString(variables.prefecture, 'aichi');
      const area = variableToString(variables.area, '名古屋市');
      return safeResource('population', () => getPopulationResource(prefecture, area), uri);
    },
  );

  registerAppResource(
    server,
    '不動産ダッシュボード',
    DASHBOARD_URI,
    {
      description:
        'Unified real estate intelligence UI: lightweight inline tool widgets and interactive 2D map dashboard in a single MCP App. | 軽量インライン結果ウィジェットとインタラクティブ2Dマップを統合した単一MCP App。',
      _meta: {
        ui: {
          csp: DASHBOARD_CSP,
          domain: WIDGET_DOMAIN,
          prefersBorder: false,
        },
      },
    },
    async () => {
      if (!isResourceAllowed(currentTier(), DASHBOARD_URI)) {
        return {
          contents: [
            {
              uri: DASHBOARD_URI,
              mimeType: RESOURCE_MIME_TYPE,
              text: `<html><body><h1>プラン制限</h1><p>現在のプラン (${currentTier()}) ではダッシュボードを利用できません。</p></body></html>`,
            },
          ],
        };
      }
      return {
        contents: [
          {
            uri: DASHBOARD_URI,
            mimeType: RESOURCE_MIME_TYPE,
            text: getDashboardHtml(),
            _meta: {
              ui: {
                csp: DASHBOARD_CSP,
                domain: WIDGET_DOMAIN,
                prefersBorder: false,
              },
            },
          },
        ],
      };
    },
  );

  // ── 6 Prompts ────────────────────────────────────────────────────────────

  server.registerPrompt(
    'quick_start_examples',
    {
      description:
        'すぐに試せる実践プロンプト例集（Freeプラン対応・10都府県・16統合ツールガイド）',
      argsSchema: z.object({
        use_case: z
          .enum(['investment', 'store', 'risk', 'compare', 'all'])
          .optional()
          .describe('ユースケース（省略時は全例を表示）'),
      }),
    },
    withPromptTierCheck('quick_start_examples', (args) => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `「Japan Real Estate Intel MCP」の代表的な使い方をユースケース（${args.use_case ?? 'all'}）に合わせて案内してください。\n\n主要ツール例:\n- analyze_area: 10都府県の総合スコア・地価・リスク・空き家・通勤を一括分析\n- discover_opportunities: 投資/出店/居住目的に合う有望エリアを発掘\n- detect_arbitrage_signals: 推計路線価基準（公示×0.80モデル）・公示地価・取引価格の乖離を検知\n- simulate_leveraged_cashflow: 借入条件を含む10年キャッシュフロー・IRR・DSCRを試算\n- open_map_dashboard: インタラクティブ2D地図を表示`,
          },
        },
      ],
    })),
  );

  server.registerPrompt(
    'investment_report',
    {
      description: '投資判断レポートテンプレート',
      argsSchema: z.object({
        prefecture: completable(z.string().describe('都道府県'), completePrefecture).optional(),
        area: completable(z.string().describe('市区町村'), completeArea).optional(),
        property_type: z
          .enum(['residential', 'commercial', 'office', 'logistics', 'mixed'])
          .optional()
          .describe('用途'),
      }),
    },
    withPromptTierCheck('investment_report', (args) => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `投資判断レポートを作成してください。\n\n都道府県: ${args.prefecture ?? '愛知県'}\nエリア: ${args.area ?? '名古屋市中区'}\n用途: ${args.property_type ?? 'mixed'}\n\n手順:\n1. analyze_area (focus: "investment") で総合スコア・地価・空き家率・通勤アクセスを分析\n2. assess_property_risk で災害リスクを評価\n3. discover_opportunities で周辺有望エリアを比較確認\n4. 上記1〜3の数値を統合して投資判断レポートを作成（Proプラン利用時は generate_area_report でPDF出力も可能）`,
          },
        },
      ],
    })),
  );

  server.registerPrompt(
    'store_location_evaluation',
    {
      description: '店舗出店適地評価テンプレート',
      argsSchema: z.object({
        prefecture: completable(z.string().describe('都道府県'), completePrefecture).optional(),
        area: completable(z.string().describe('市区町村'), completeArea).optional(),
        store_type: z
          .enum(['convenience', 'family_restaurant', 'cafe', 'drugstore', 'supermarket'])
          .optional()
          .describe('店舗種別'),
      }),
    },
    withPromptTierCheck('store_location_evaluation', (args) => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `店舗出店適地を評価してください。\n\n都道府県: ${args.prefecture ?? '愛知県'}\nエリア: ${args.area ?? '名古屋市中区'}\n店舗種別: ${args.store_type ?? 'cafe'}\n\n手順:\n1. evaluate_store_location で適地スコア・競合・人流を算出\n2. analyze_area でエリア全体の市場環境を確認\n3. 競合優位性と出店推奨アクションを提示`,
          },
        },
      ],
    })),
  );

  server.registerPrompt(
    'prefecture_comparison',
    {
      description: '都道府県比較テンプレート',
      argsSchema: z.object({
        prefectures: z
          .string()
          .optional()
          .describe('比較する都道府県（カンマ区切り、例: 愛知県,東京都,大阪府）'),
      }),
    },
    withPromptTierCheck('prefecture_comparison', (args) => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `以下の都道府県を比較分析してください。\n\n対象: ${args.prefectures ?? '愛知県,東京都,大阪府'}\n\n手順:\n1. compare_prefectures で地価・リスク・投資スコアを比較\n2. 上位エリアについて analyze_area で深掘り\n3. 目的別の推奨都道府県を整理`,
          },
        },
      ],
    })),
  );

  server.registerPrompt(
    'market_trend_forecast',
    {
      description: '地価・人口将来予測テンプレート',
      argsSchema: z.object({
        prefecture: completable(z.string().describe('都道府県'), completePrefecture).optional(),
        area: completable(z.string().describe('市区町村'), completeArea).optional(),
        horizon: z.enum(['3y', '5y', '10y']).optional().describe('予測期間'),
      }),
    },
    withPromptTierCheck('market_trend_forecast', (args) => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `地価と人口動態の将来予測分析を実施してください。\n\n都道府県: ${args.prefecture ?? '愛知県'}\nエリア: ${args.area ?? '名古屋市中区'}\n予測期間: ${args.horizon ?? '5y'}\n\n手順:\n1. forecast_market_trend で地価CAGR予測とNIPSSR人口推計を取得\n2. get_real_estate_macro_snapshot でマクロ環境（建築着工・金利）を確認\n3. 中長期の需要リスクと投資判断を提示`,
          },
        },
      ],
    })),
  );

  server.registerPrompt(
    'portfolio_optimization',
    {
      description: 'ポートフォリオ最適化テンプレート',
      argsSchema: z.object({
        goal: z
          .enum(['yield_max', 'risk_min', 'balanced'])
          .optional()
          .describe('最適化目標'),
      }),
    },
    withPromptTierCheck('portfolio_optimization', (args) => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `保有または検討中の複数不動産のポートフォリオを最適化してください。\n\n目標: ${args.goal ?? 'balanced'}\n\n手順:\n1. optimize_portfolio で各物件の利回り・災害リスク・分散度を評価\n2. 重点物件について simulate_leveraged_cashflow で融資後CF・DSCR・IRRを試算\n3. リバランス推奨案を提示`,
          },
        },
      ],
    })),
  );

  return server;
}
