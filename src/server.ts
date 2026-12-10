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
  AnalyzeAreaWireOutput,
  AssessRiskInput,
  AssessRiskOutput,
  GenerateReportInput,
  GenerateReportWireOutput,
  OpenMapDashboardInput,
  OpenMapDashboardOutput,
  ComparePrefecturesInput,
  ComparePrefecturesWireOutput,
  StoreLocationInput,
  StoreLocationWireOutput,
  ForecastMarketTrendInput,
  ForecastMarketTrendWireOutput,
  OptimizePortfolioInput,
  OptimizePortfolioWireOutput,
  CheckZoningInput,
  CheckZoningWireOutput,
  DiscoverOpportunitiesInput,
  DiscoverOpportunitiesWireOutput,
  MacroSnapshotInput,
  MacroSnapshotWireOutput,
  ArbitrageScanInput,
  ArbitrageScanWireOutput,
  PurchaseReviewInput,
  PurchaseReviewWireOutput,
  LeveragedCashflowInput,
  LeveragedCashflowWireOutput,
} from './schemas.js';
import {
  A2UI_CATALOG_URI,
  A2UI_META_KEY,
  A2UI_MIME_TYPE,
  A2UI_SUPPORTED_TOOLS,
  A2UI_SURFACE_URI_PREFIX,
  A2UI_VERSION,
  buildA2uiSurfaceTemplate,
  buildA2uiToolResultMeta,
  getA2uiCatalogDefinition,
  isA2uiSupportedTool,
  type A2uiSupportedTool,
} from './a2ui/index.js';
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
  isBrandedExportAllowed,
  isResourceAllowed,
  isPromptAllowed,
  resolveTier,
  type Tier,
} from './tiers.js';
import { saveArtifact, getArtifact, artifactPublicUrl } from './artifacts.js';
import { optimizePortfolioToCsv } from './export/csv.js';
import { resolveLocation } from './prefecture/location-normalizer.js';
import './data-loaders/index.js';

const log = moduleLogger('server');

const DASHBOARD_URI = 'ui://japan-real-estate-intel/dashboard';
const WIDGET_DOMAIN = 'https://realestate-mcp.jp';
const GSI_TILE_CDN = 'https://cyberjapandata.gsi.go.jp';

// Strictly least-privilege CSP (zero wildcards, zero external CDNs):
// All JS/CSS/React/Leaflet/A2UI assets are inlined into ui/dashboard.html.
// Only Geospatial Information Authority of Japan (GSI) map tiles are fetched on demand.
const DASHBOARD_CSP = {
  resourceDomains: [GSI_TILE_CDN],
  connectDomains: [GSI_TILE_CDN],
};

const OPENAI_WIDGET_CSP = {
  resource_domains: [GSI_TILE_CDN],
  connect_domains: [GSI_TILE_CDN],
};

const WIDGET_DESCRIPTION =
  'Interactive A2UI v0.9 real estate intelligence card and on-demand 2D GSI map across 10 Japanese prefectures. Summarize key takeaways concisely without repeating every KPI table already rendered in the widget.';

const SERVER_INSTRUCTIONS = [
  'Japan Real Estate Intel covers 10 major Japanese prefectures only: Tokyo, Aichi, Osaka, Fukuoka, Hokkaido, Kanagawa, Kyoto, Hyogo, Saitama, and Chiba (accepts Japanese, English/Romaji, ISO 3166-2 codes, and major hubs).',
  'All 16 tools are strictly read-only (destructiveHint: false); never claim to store, modify, or delete user records, and never fabricate data for prefectures outside the 10 supported regions.',
  'All 16 analytical tools and all 6 prompts run on Free tier without login. Downloadable PDF/XLSX/CSV file exports and custom PDF branding require a Pro/Enterprise license key via _licenseKey or X-License-Key.',
  'UI tools render interactive A2UI v0.9 widgets inline and an on-demand 2D GSI map; keep chat prose concise and avoid duplicating every metric already shown in the widget.',
  'Outputs are informational research estimates sourced from Japanese public statistics and do not constitute investment, legal, or tax advice.',
].join(' ');

function buildAppToolMeta(
  toolName: A2uiSupportedTool,
  invoking: string,
  invoked: string,
  extra?: Record<string, unknown>,
): Record<string, unknown> {
  return {
    ui: { resourceUri: DASHBOARD_URI, visibility: ['model', 'app'] as const },
    'openai/outputTemplate': DASHBOARD_URI,
    'openai/widgetAccessible': true,
    'openai/toolInvocation/invoking': invoking,
    'openai/toolInvocation/invoked': invoked,
    [A2UI_META_KEY]: {
      version: A2UI_VERSION,
      resourceUri: `${A2UI_SURFACE_URI_PREFIX}${toolName}`,
      mimeType: A2UI_MIME_TYPE,
    },
    ...(extra ?? {}),
  };
}

function withA2uiMeta<R extends CallToolResult>(
  toolName: A2uiSupportedTool,
  result: R,
): R {
  if (result.isError || !result.structuredContent || typeof result.structuredContent !== 'object') {
    return result;
  }
  const a2uiPayload = buildA2uiToolResultMeta(
    toolName,
    result.structuredContent as Record<string, unknown>,
  );
  return {
    ...result,
    _meta: {
      ...(result._meta ?? {}),
      [A2UI_META_KEY]: a2uiPayload,
    },
  };
}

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

const FREE_ALTERNATIVES: Record<string, string> = {
  generate_area_report: 'analyze_area (output_mode: "detailed") + assess_property_risk',
  evaluate_store_location: 'analyze_area + check_zoning + discover_opportunities (goal: "store")',
  get_real_estate_macro_snapshot: 'forecast_market_trend + detect_arbitrage_signals',
  review_purchase_recommendation: 'analyze_area + assess_property_risk + simulate_leveraged_cashflow',
  compare_prefectures: 'analyze_area (called per prefecture) + open_map_dashboard',
  optimize_portfolio: 'simulate_leveraged_cashflow + assess_property_risk',
};

function tierBlockedMessage(toolName: string, tier: Tier, invalidReason?: string): string {
  const alt = FREE_ALTERNATIVES[toolName] ?? 'analyze_area / discover_opportunities';
  if (invalidReason) {
    return (
      `ツール "${toolName}" は現在のプラン (${tier}) では利用できません。ライセンスキーの検証に失敗しました (${invalidReason})。有効な Pro / Enterprise ライセンスキーを _licenseKey または X-License-Key で指定してください。無料プラン代替: ${alt}。 | ` +
      `Tool "${toolName}" is not available on the "${tier}" plan (license verification failed: ${invalidReason}). Provide a valid Pro/Enterprise key via _licenseKey or X-License-Key, or use Free-tier alternative: ${alt}. Details: https://realestate-mcp.jp`
    );
  }
  return (
    `ツール "${toolName}" は現在のプラン (${tier}) では利用できません（Pro/Enterprise 限定）。有効なライセンスキーを _licenseKey または X-License-Key で指定してアップグレードをご検討ください。無料プランでは ${alt} が利用できます。詳細: https://realestate-mcp.jp | ` +
    `Tool "${toolName}" requires a Pro/Enterprise license key (_licenseKey or X-License-Key) and is not available on the "${tier}" plan. Free-tier alternative available now: ${alt}. Details: https://realestate-mcp.jp`
  );
}

function exportTierBlockedMessage(
  toolName: string,
  featureLabel: string,
  freeAlt: string,
  tier: Tier,
  invalidReason?: string,
): string {
  if (invalidReason) {
    return (
      `ツール "${toolName}" の ${featureLabel} は現在のプラン (${tier}) では利用できません。ライセンスキーの検証に失敗しました (${invalidReason})。有効な Pro / Enterprise ライセンスキーを _licenseKey または X-License-Key で指定してください。無料プランでは ${freeAlt} が利用可能です。 | ` +
      `Feature "${featureLabel}" in "${toolName}" is not available on the "${tier}" plan (license verification failed: ${invalidReason}). Provide a valid Pro/Enterprise key via _licenseKey or X-License-Key, or use Free-tier option: ${freeAlt}. Details: https://realestate-mcp.jp`
    );
  }
  return (
    `ツール "${toolName}" の ${featureLabel} は現在のプラン (${tier}) では利用できません（Pro/Enterprise 限定）。有効なライセンスキーを _licenseKey または X-License-Key で指定してください。無料プランでは ${freeAlt} で分析結果をご利用いただけます。詳細: https://realestate-mcp.jp | ` +
    `Feature "${featureLabel}" in "${toolName}" requires a Pro/Enterprise license key (_licenseKey or X-License-Key) and is not available on the "${tier}" plan. Free-tier option available now: ${freeAlt}. Details: https://realestate-mcp.jp`
  );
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
        initialLicenseErrorReason?: string;
        getDynamicTier?: () => Tier | undefined;
        onTierUpgrade?: (tier: Tier) => void;
      },
  clientIdParam?: string,
): McpServer {
  const server = new McpServer(
    {
      name: 'japan-real-estate-intel-mcp',
      title: 'Japan Real Estate Intel',
      version: '8.2.0',
      description:
        'Japan real estate intelligence across 10 prefectures: area scores, hazard risk, zoning, cashflow, forecasts & A2UI/MCP Apps widgets.',
      websiteUrl: WIDGET_DOMAIN,
      icons: [
        {
          src: `${WIDGET_DOMAIN}/assets/logo.svg`,
          mimeType: 'image/svg+xml',
          sizes: ['any'],
        },
        {
          src: `${WIDGET_DOMAIN}/assets/logo-512.png`,
          mimeType: 'image/png',
          sizes: ['512x512'],
        },
      ],
    },
    {
      instructions: SERVER_INSTRUCTIONS,
    },
  );

  let activeTier: Tier = 'free';
  let clientId: string | undefined;
  let transportMode: 'stdio' | 'http' = 'stdio';
  let licenseKey = process.env.LICENSE_KEY;
  let initialLicenseErrorReason: string | undefined;
  let getDynamicTier: (() => Tier | undefined) | undefined;
  let onTierUpgrade: ((tier: Tier) => void) | undefined;

  if (tierOrOptions && typeof tierOrOptions === 'object') {
    activeTier = tierOrOptions.activeTierOverride ?? 'free';
    clientId = tierOrOptions.clientId;
    transportMode = tierOrOptions.transportMode ?? 'stdio';
    initialLicenseErrorReason = tierOrOptions.initialLicenseErrorReason;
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
    proFeatureGate?: { featureLabel: string; freeAlt: string },
  ): Promise<R | { content: { type: 'text'; text: string }[]; isError: true }> {
    const inlineCheck = tryInlineLicenseUpgrade(inlineLicenseKey);
    if (inlineCheck?.ok) {
      if (TIER_RANK[inlineCheck.tier] > TIER_RANK[activeTier]) {
        activeTier = inlineCheck.tier;
      }
      onTierUpgrade?.(inlineCheck.tier);
    }

    const tier = currentTier();
    const invalidReason =
      inlineCheck && !inlineCheck.ok
        ? inlineCheck.reason
        : tier === 'free'
          ? initialLicenseErrorReason
          : undefined;
    if (!isToolAllowed(tier, toolName)) {
      const msg = tierBlockedMessage(toolName, tier, invalidReason);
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
    if (proFeatureGate && !isBrandedExportAllowed(tier)) {
      const msg = exportTierBlockedMessage(
        toolName,
        proFeatureGate.featureLabel,
        proFeatureGate.freeAlt,
        tier,
        invalidReason,
      );
      server
        .sendLoggingMessage({
          level: 'warning',
          data: {
            tool: toolName,
            tier,
            feature: proFeatureGate.featureLabel,
            event: 'tier_blocked',
          },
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
          `プロンプト "${promptName}" は現在のプラン (${tier}) では利用できません（Pro/Enterprise 限定）。Free プランでは "quick_start_examples" が利用可能です。アップグレード詳細: https://realestate-mcp.jp | Prompt "${promptName}" requires Pro/Enterprise tier (current: "${tier}"). Free tier supports "quick_start_examples".`,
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
    query: z.string().describe('Search query (JA/EN, e.g. Shibuya, 名古屋, flood risk)'),
  });

  server.registerTool(
    'search',
    {
      title: 'Catalog Search / カタログ検索',
      description:
        'Search 10-prefecture real estate areas (JA/EN), tools, and data sources. | 10都府県のエリア・ツール・データソースを横断検索。',
      inputSchema: SearchInput,
      outputSchema: SearchOutput,
      annotations: { ...RO_LOCAL, title: 'Catalog Search / カタログ検索' },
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
    id: z.string().describe('Document ID from search (e.g. area:tokyo:新宿区)'),
  });

  server.registerTool(
    'fetch',
    {
      title: 'Document Fetch / ドキュメント取得',
      description:
        'Fetch full Markdown document by ID from search results. | search結果のIDから全文を取得。',
      inputSchema: FetchInput,
      outputSchema: FetchOutput,
      annotations: { ...RO_LOCAL, title: 'Document Fetch / ドキュメント取得' },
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
      title: 'Area Report / エリアレポート生成',
      description:
        'Generate area report in Markdown (Free) or branded PDF resource_link (Pro key) across 10 prefectures. | 10都府県エリアレポート生成（Markdown無料・PDF/自社表記はPro）。',
      inputSchema: GenerateReportInput,
      outputSchema: GenerateReportWireOutput,
      annotations: { ...RO_LOCAL_ARTIFACT, title: 'Area Report / エリアレポート生成' },
    },
    (args, ctx) => {
      const wantsPdf = args.format === 'pdf';
      const wantsBranding = Boolean(
        args.companyName?.trim() ||
          args.agentName?.trim() ||
          args.disclaimer?.trim() ||
          args.footerContact?.trim(),
      );
      const proFeatureGate =
        wantsPdf || wantsBranding
          ? {
              featureLabel: wantsPdf
                ? 'PDF出力 (format: "pdf")'
                : 'カスタムブランディング出力 (companyName/agentName/disclaimer/footerContact)',
              freeAlt: 'format: "markdown"（ブランディング項目なし）',
            }
          : undefined;
      return withErrorHandling(
        'generate_area_report',
        args.prefecture ?? '愛知県',
        async () => {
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
          const loc = resolveLocation(args.prefecture, args.area);
          const safeAreaLabel = (loc.area || args.area).replace(/[\\/:*?"<>|\r\n]+/g, '_');
          const content: ToolResultContent[] = [
            { type: 'text' as const, text: result.markdownReport },
          ];
          if (pdfBase64) {
            content.push(
              saveArtifactAndLink(
                Buffer.from(pdfBase64, 'base64'),
                `${safeAreaLabel}_report.pdf`,
                'application/pdf',
                `${loc.prefDisplay} ${safeAreaLabel} 不動産調査レポート（PDF）`,
              ),
            );
          }
          return {
            content,
            structuredContent: { ...result, attribution: ATTRIBUTION },
          };
        },
        args._licenseKey,
        proFeatureGate,
      );
    },
  );

  registerAppTool(
    server,
    'analyze_area',
    {
      title: 'Area Analysis / エリア総合分析',
      description:
        '10-prefecture 5-axis area score, land price, hazard risk, vacancy & commute (optional Google Maps API). | 10都府県の総合スコア・地価・災害・空き家・通勤分析（Google Maps任意連携）。',
      inputSchema: AnalyzeAreaInput,
      outputSchema: AnalyzeAreaWireOutput,
      annotations: { ...RO_OPENWORLD, title: 'Area Analysis / エリア総合分析' },
      _meta: buildAppToolMeta('analyze_area', 'Analyzing area metrics...', 'Area analysis ready'),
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
        return withA2uiMeta(
          'analyze_area',
          applyOutputMode(
            {
              content: [{ type: 'text' as const, text: detailedText }],
              structuredContent: result,
            },
            result.summary,
            args.output_mode,
            result.attribution,
          ),
        );
      }),
  );

  registerAppTool(
    server,
    'assess_property_risk',
    {
      title: 'Hazard Risk / 災害リスク評価',
      description:
        'Assess flood, landslide & earthquake risk and price impact across 10 prefectures (JA/EN). | 10都府県の浸水・土砂・地震リスクと価格調整率を評価。',
      inputSchema: AssessRiskInput,
      outputSchema: AssessRiskOutput,
      annotations: { ...RO_LOCAL, title: 'Hazard Risk / 災害リスク評価' },
      _meta: buildAppToolMeta(
        'assess_property_risk',
        'Assessing hazard risks...',
        'Hazard risk assessment ready',
      ),
    },
    (args) =>
      withErrorHandling('assess_property_risk', args.prefecture ?? '愛知県', async () => {
        const result = assessPropertyRisk(args);
        return withA2uiMeta('assess_property_risk', {
          content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
          structuredContent: { ...result, attribution: ATTRIBUTION },
        });
      }),
  );

  registerAppTool(
    server,
    'evaluate_store_location',
    {
      title: 'Store Site Scoring / 店舗出店評価',
      description:
        'Score retail/cafe/store location across 8 axes (foot traffic, transit, competition, risk) in 10 prefectures. | 10都府県の人流・交通・競合から店舗出店適地を8軸評価。',
      inputSchema: StoreLocationInput,
      outputSchema: StoreLocationWireOutput,
      annotations: { ...RO_LOCAL, title: 'Store Site Scoring / 店舗出店評価' },
      _meta: buildAppToolMeta(
        'evaluate_store_location',
        'Scoring store location...',
        'Store site score ready',
      ),
    },
    (args) =>
      withErrorHandling(
        'evaluate_store_location',
        args.prefecture ?? '愛知県',
        async () => {
          const result = evaluateStoreLocation(args);
          return withA2uiMeta('evaluate_store_location', {
            content: [
              {
                type: 'text' as const,
                text: result.markdownReport ?? JSON.stringify(result, null, 2),
              },
            ],
            structuredContent: { ...result, attribution: ATTRIBUTION },
          });
        },
        args._licenseKey,
      ),
  );

  registerAppTool(
    server,
    'discover_opportunities',
    {
      title: 'Opportunity Radar / 有望エリア発見',
      description:
        'Rank municipalities by goal (investment/store/family/office/development; optional MLIT & Gemini APIs). | 目的別に有望エリアを発掘（MLIT/Gemini任意連携）。',
      inputSchema: DiscoverOpportunitiesInput,
      outputSchema: DiscoverOpportunitiesWireOutput,
      annotations: { ...RO_OPENWORLD, title: 'Opportunity Radar / 有望エリア発見' },
      _meta: buildAppToolMeta(
        'discover_opportunities',
        'Scanning opportunity areas...',
        'Top opportunity areas ready',
      ),
    },
    (args) =>
      withErrorHandling('discover_opportunities', args.prefecture ?? '愛知県', async () => {
        const result = await discoverOpportunitiesTool(args);
        const topList = (result.cards ?? [])
          .slice(0, 3)
          .map((c, idx) => `${idx + 1}.${c.city}(${c.score}点/${c.signalType})`)
          .join(' / ');
        const tldr = topList
          ? `${result.dataCoverage.prefecture} 上位候補: ${topList}`
          : `${result.dataCoverage.prefecture} 機会スキャン完了 (${result.cards?.length ?? 0}件)`;
        return withA2uiMeta(
          'discover_opportunities',
          applyOutputMode(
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
          ),
        );
      }),
  );

  registerAppTool(
    server,
    'get_real_estate_macro_snapshot',
    {
      title: 'Macro Snapshot / マクロスナップショット',
      description:
        'Prefecture macro view: land price YoY, transactions, 2050 population, plus optional e-Stat starts & FRED policy rate. | 地価YoY・取引・2050人口・e-Stat着工・FRED金利を一括表示。',
      inputSchema: MacroSnapshotInput,
      outputSchema: MacroSnapshotWireOutput,
      annotations: { ...RO_OPENWORLD, title: 'Macro Snapshot / マクロスナップショット' },
      _meta: buildAppToolMeta(
        'get_real_estate_macro_snapshot',
        'Loading macro snapshot...',
        'Macro snapshot ready',
      ),
    },
    (args) =>
      withErrorHandling(
        'get_real_estate_macro_snapshot',
        args.prefecture ?? '愛知県',
        async () => {
          const r = await getRealEstateMacroSnapshotTool(args as Record<string, unknown>);
          return withA2uiMeta('get_real_estate_macro_snapshot', {
            content: r.content,
            structuredContent: r.structuredContent as z.infer<typeof MacroSnapshotWireOutput>,
          });
        },
        args._licenseKey,
      ),
  );

  registerAppTool(
    server,
    'detect_arbitrage_signals',
    {
      title: 'Arbitrage Scan / 価格裁定スキャン',
      description:
        'Triangulate modeled rosenka (0.80x koji), koji land price & transactions to flag discount/overheated areas (optional MLIT API). | 推計路線価・公示地価・取引価格の乖離で割安/過熱を検出（MLIT任意連携）。',
      inputSchema: ArbitrageScanInput,
      outputSchema: ArbitrageScanWireOutput,
      annotations: { ...RO_OPENWORLD, title: 'Arbitrage Scan / 価格裁定スキャン' },
      _meta: buildAppToolMeta(
        'detect_arbitrage_signals',
        'Scanning price arbitrage...',
        'Arbitrage scan ready',
      ),
    },
    (args) =>
      withErrorHandling('detect_arbitrage_signals', args.prefecture ?? '愛知県', async () => {
        const output = await detectArbitrageSignals(args);
        const discounts = output.items.filter((i) => i.signal === 'discount');
        const overheated = output.items.filter((i) => i.signal === 'overheated');
        const discountNames = discounts.slice(0, 3).map((i) => i.city).join('・');
        const overheatNames = overheated.slice(0, 2).map((i) => i.city).join('・');
        const tldr = `${output.prefecture}: ${output.scannedCities}市区町村をスキャン — 割安 ${discounts.length}件${discountNames ? `(${discountNames})` : ''}・過熱 ${overheated.length}件${overheatNames ? `(${overheatNames})` : ''}検出`;
        return withA2uiMeta(
          'detect_arbitrage_signals',
          applyOutputMode(
            {
              content: [{ type: 'text' as const, text: output.markdownReport }],
              structuredContent: output,
            },
            tldr,
            args.output_mode,
            output.attribution,
          ),
        );
      }),
  );

  registerAppTool(
    server,
    'review_purchase_recommendation',
    {
      title: 'Purchase Review / 購入・契約レビュー',
      description:
        '5-axis review of asking price vs benchmarks, yield, risk, future potential & contract clauses. | 売出価格・利回り・リスク・将来性・契約条項を5軸審査。',
      inputSchema: PurchaseReviewInput,
      outputSchema: PurchaseReviewWireOutput,
      annotations: { ...RO_LOCAL, title: 'Purchase Review / 購入・契約レビュー' },
      _meta: buildAppToolMeta(
        'review_purchase_recommendation',
        'Reviewing purchase deal...',
        'Purchase review ready',
      ),
    },
    (args) =>
      withErrorHandling(
        'review_purchase_recommendation',
        args.prefecture ?? '愛知県',
        async () => {
          const output = await reviewPurchaseRecommendation(args);
          const loc = resolveLocation(args.prefecture, args.city);
          const cityLabel = loc.area || args.city;
          const tldr = `${loc.prefDisplay} ${cityLabel}: 総合スコア${output.overallScore}点（${output.decisionLabel}）`;
          return withA2uiMeta(
            'review_purchase_recommendation',
            applyOutputMode(
              {
                content: [{ type: 'text' as const, text: output.markdownReport }],
                structuredContent: output,
              },
              tldr,
              args.output_mode,
            ),
          );
        },
        args._licenseKey,
      ),
  );

  registerAppTool(
    server,
    'simulate_leveraged_cashflow',
    {
      title: 'Leveraged Cashflow / レバレッジCF試算',
      description:
        '10-year pro-forma NOI, debt service, after-tax CF, DSCR, IRR & rate/vacancy sensitivity. | 融資条件から10年収支・DSCR・税引後CF・IRR・感応度を試算。',
      inputSchema: LeveragedCashflowInput,
      outputSchema: LeveragedCashflowWireOutput,
      annotations: { ...RO_LOCAL, title: 'Leveraged Cashflow / レバレッジCF試算' },
      _meta: buildAppToolMeta(
        'simulate_leveraged_cashflow',
        'Simulating 10Y cashflow...',
        'Cashflow simulation ready',
      ),
    },
    (args) =>
      withErrorHandling('simulate_leveraged_cashflow', args.prefecture ?? '愛知県', async () => {
        const output = await simulateLeveragedCashflow(args);
        const tldr = `${output.prefecture} ${output.summary}`;
        return withA2uiMeta(
          'simulate_leveraged_cashflow',
          applyOutputMode(
            {
              content: [{ type: 'text' as const, text: output.markdownReport }],
              structuredContent: output,
            },
            tldr,
            args.output_mode,
          ),
        );
      }),
  );

  registerAppTool(
    server,
    'compare_prefectures',
    {
      title: 'Prefecture Compare / 都道府県比較',
      description:
        'Compare 2-5 prefectures across price, risk & investment score (JSON/MD Free; XLSX export requires Pro). | 2〜5都道府県を地価・リスク・投資スコアで比較（XLSX出力はPro）。',
      inputSchema: ComparePrefecturesInput,
      outputSchema: ComparePrefecturesWireOutput,
      annotations: { ...RO_LOCAL_ARTIFACT, title: 'Prefecture Compare / 都道府県比較' },
      _meta: buildAppToolMeta(
        'compare_prefectures',
        'Comparing prefectures...',
        'Prefecture comparison ready',
      ),
    },
    (args) =>
      withErrorHandling(
        'compare_prefectures',
        'multi',
        async () => {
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
          return withA2uiMeta('compare_prefectures', {
            content,
            structuredContent: { ...result, attribution: ATTRIBUTION },
          });
        },
        args._licenseKey,
        args.exportFormat === 'xlsx'
          ? {
              featureLabel: 'Excel出力 (exportFormat: "xlsx")',
              freeAlt: 'exportFormat: "json" または "markdown"',
            }
          : undefined,
      ),
  );

  registerAppTool(
    server,
    'forecast_market_trend',
    {
      title: 'Market Forecast / 市場・人口予測',
      description:
        'Land price CAGR projection and NIPSSR demographic/aging/flow outlook across 10 prefectures. | 10都府県の地価CAGRとNIPSSR人口・高齢化・人流を予測。',
      inputSchema: ForecastMarketTrendInput,
      outputSchema: ForecastMarketTrendWireOutput,
      annotations: { ...RO_LOCAL, title: 'Market Forecast / 市場・人口予測' },
      _meta: buildAppToolMeta(
        'forecast_market_trend',
        'Forecasting market trends...',
        'Market forecast ready',
      ),
    },
    (args) =>
      withErrorHandling('forecast_market_trend', args.prefecture ?? '愛知県', async () => {
        const output = await forecastMarketTrend(args);
        return withA2uiMeta(
          'forecast_market_trend',
          applyOutputMode(
            {
              content: [{ type: 'text' as const, text: output.markdownReport }],
              structuredContent: output,
            },
            output.summary,
            args.output_mode,
            output.attribution,
          ),
        );
      }),
  );

  registerAppTool(
    server,
    'optimize_portfolio',
    {
      title: 'Portfolio Optimizer / ポートフォリオ最適化',
      description:
        'Optimize multi-property yield, hazard risk & diversification (JSON/MD Free; CSV export requires Pro). | 複数物件の利回り・災害リスク・分散度を最適化（CSV出力はPro）。',
      inputSchema: OptimizePortfolioInput,
      outputSchema: OptimizePortfolioWireOutput,
      annotations: { ...RO_LOCAL_ARTIFACT, title: 'Portfolio Optimizer / ポートフォリオ最適化' },
      _meta: buildAppToolMeta(
        'optimize_portfolio',
        'Optimizing portfolio...',
        'Portfolio optimization ready',
      ),
    },
    (args) =>
      withErrorHandling(
        'optimize_portfolio',
        'multi',
        async () => {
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
          return withA2uiMeta('optimize_portfolio', {
            content,
            structuredContent: output,
          });
        },
        args._licenseKey,
        args.exportCsv
          ? {
              featureLabel: 'CSV出力 (exportCsv: true)',
              freeAlt: 'exportCsv: false（画面分析・Markdown）',
            }
          : undefined,
      ),
  );

  registerAppTool(
    server,
    'check_zoning',
    {
      title: 'Zoning Check / 用途地域・法規監査',
      description:
        'Look up Japanese zoning rules and audit building plans (use, coverage, FAR, slant, height). | 用途地域照会と建蔽率・容積率・斜線・高さ制限の適合監査。',
      inputSchema: CheckZoningInput,
      outputSchema: CheckZoningWireOutput,
      annotations: { ...RO_LOCAL, title: 'Zoning Check / 用途地域・法規監査' },
      _meta: buildAppToolMeta('check_zoning', 'Auditing zoning rules...', 'Zoning audit ready'),
    },
    (args) =>
      withErrorHandling('check_zoning', args.prefecture ?? '愛知県', async () => {
        const output = await checkZoning(args);
        return withA2uiMeta('check_zoning', {
          content: [{ type: 'text' as const, text: output.summary }],
          structuredContent: output,
        });
      }),
  );

  registerAppTool(
    server,
    'open_map_dashboard',
    {
      title: '2D Map Dashboard / 2D地図ダッシュボード',
      description:
        'Open interactive 2D GSI map dashboard centered on a prefecture, area & layer. | 指定都道府県・エリア・レイヤーで2D不動産マップを開く。',
      inputSchema: OpenMapDashboardInput,
      outputSchema: OpenMapDashboardOutput,
      annotations: { ...RO_LOCAL, title: '2D Map Dashboard / 2D地図ダッシュボード' },
      _meta: buildAppToolMeta('open_map_dashboard', 'Opening 2D map...', '2D map dashboard ready', {
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: '不動産マップ' },
            { type: 'global', title: '日本不動産マップ' },
          ],
        },
      }),
    },
    (args) =>
      withErrorHandling('open_map_dashboard', args.prefecture ?? '愛知県', async () => {
        const result = openMapDashboard(args);
        const uiNote = clientSupportsUi()
          ? ''
          : '\n（非UIクライアント環境のためテキストサマリーを表示しています）';
        return withA2uiMeta('open_map_dashboard', {
          content: [{ type: 'text' as const, text: `${result.summary}${uiNote}` }],
          structuredContent: result,
        });
      }),
  );

  // ── 5 Resources (4 ResourceTemplates + 1 MCP App UI resource) ────────────

  server.registerResource(
    'artifact',
    new ResourceTemplate('artifact://{id}', { list: undefined }),
    {
      description:
        'Generated PDF/Excel/CSV report artifact with TTL (returned as resource_link) | 生成済みレポート/CSV/Excelアーティファクト（TTL付き、resource_linkとして返却される）',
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
      description:
        'Official land price records in JSON (prefecture key/name, area municipality in JA or Romaji) | 地価公示データ（prefecture=都道府県キー/名、area=市区町村名・英語対応）',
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
      description:
        'Flood hazard GeoJSON polygons (prefecture key/name, area or "all"/"全体") | 浸水リスクGeoJSONデータ（prefecture=都道府県キー/名、area=市区町村名または全体）',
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
      description:
        'Population & aging trend records in JSON (prefecture key/name, area or "all"/"全体") | 人口推移データ（prefecture=都道府県キー/名、area=市区町村名または全体）',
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
        'Unified real estate intelligence UI: declarative A2UI v0.9 inline tool widgets and interactive 2D GSI map dashboard in a single MCP App. | A2UI v0.9 宣言的インラインウィジェットとインタラクティブ2D地図を統合した単一MCP App。',
      _meta: {
        ui: {
          // Omit host-dependent `ui.domain` so every MCP Apps host (Claude, ChatGPT, Antigravity)
          // uses its native sandbox origin without host-specific domain hash mismatches.
          csp: DASHBOARD_CSP,
          prefersBorder: false,
        },
        'openai/widgetCSP': OPENAI_WIDGET_CSP,
        'openai/widgetDomain': WIDGET_DOMAIN,
        'openai/widgetPrefersBorder': false,
        'openai/widgetDescription': WIDGET_DESCRIPTION,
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
                // Omit host-dependent `ui.domain` so Claude / ChatGPT / Antigravity assign
                // their own valid sandbox origin (avoids Claude ui.domain validation errors).
                csp: DASHBOARD_CSP,
                prefersBorder: false,
              },
              'openai/widgetCSP': OPENAI_WIDGET_CSP,
              'openai/widgetDomain': WIDGET_DOMAIN,
              'openai/widgetPrefersBorder': false,
              'openai/widgetDescription': WIDGET_DESCRIPTION,
            },
          },
        ],
      };
    },
  );

  // ── A2UI v0.9 Declarative UI Resources (Catalog + Per-Tool Surface Templates) ──

  server.registerResource(
    'a2ui-catalog',
    A2UI_CATALOG_URI,
    {
      description:
        'A2UI v0.9 component & action catalog extending basic catalog with real estate MetricCard, ScoreBar, and DataTable primitives. | 不動産分析プリミティブを含む A2UI v0.9 カタログ定義。',
      mimeType: 'application/json',
    },
    async () => ({
      contents: [
        {
          uri: A2UI_CATALOG_URI,
          mimeType: 'application/json' as const,
          text: JSON.stringify(getA2uiCatalogDefinition(), null, 2),
        },
      ],
    }),
  );

  server.registerResource(
    'a2ui-surface',
    new ResourceTemplate(`${A2UI_SURFACE_URI_PREFIX}{tool}`, {
      list: async () => ({
        resources: A2UI_SUPPORTED_TOOLS.map((toolName) => ({
          uri: `${A2UI_SURFACE_URI_PREFIX}${toolName}`,
          name: `a2ui-surface-${toolName}`,
          description: `A2UI v0.9 declarative layout surface template for ${toolName}`,
          mimeType: A2UI_MIME_TYPE,
        })),
      }),
    }),
    {
      description:
        'Declarative A2UI v0.9 surface template (createSurface + updateComponents) for real estate MCP tools. | 各不動産ツールの A2UI v0.9 宣言的サーフェステンプレート。',
      mimeType: A2UI_MIME_TYPE,
    },
    async (uri, variables) => {
      const toolSlug = variableToString(variables.tool, '');
      if (!isA2uiSupportedTool(toolSlug)) {
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: 'application/json' as const,
              text: JSON.stringify({
                error: `Unsupported A2UI surface tool "${toolSlug}". Supported tools: ${A2UI_SUPPORTED_TOOLS.join(', ')}`,
              }),
            },
          ],
        };
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: A2UI_MIME_TYPE,
            text: JSON.stringify(buildA2uiSurfaceTemplate(toolSlug), null, 2),
          },
        ],
      };
    },
  );

  // ── 6 Prompts (all available on Free tier) ───────────────────────────────

  server.registerPrompt(
    'quick_start_examples',
    {
      description:
        'Ready-to-run example prompts across all 16 tools and 10 Japanese prefectures | すぐに試せる実践プロンプト例集（全16ツール・10都府県ガイド）',
      argsSchema: z.object({
        use_case: z
          .enum(['investment', 'store', 'risk', 'compare', 'all'])
          .optional()
          .describe('Target use case (defaults to all) | ユースケース（省略時は全例を表示）'),
      }),
    },
    withPromptTierCheck('quick_start_examples', (args) => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Guide me through ready-to-run examples for Japan Real Estate Intel MCP (use_case: ${args.use_case ?? 'all'}) in the user's language (English or Japanese).\n\n「Japan Real Estate Intel MCP」の代表的な使い方をユースケース（${args.use_case ?? 'all'}）に合わせて案内してください。\n\nAll 16 tools work out-of-the-box on Free tier (no login required; Pro unlocks downloadable PDF/XLSX/CSV exports and unlimited monthly calls):\n- analyze_area: 10都府県（和名・英語・主要エリア名対応）の総合スコア・地価・リスク・空き家・通勤を一括分析 (e.g. { prefecture: "Tokyo", area: "Shinjuku" })\n- assess_property_risk: 浸水・土砂・地震リスク評価 (e.g. { address: "東京都港区六本木" })\n- discover_opportunities: 投資/出店/居住目的に合う有望エリアを発掘 (e.g. { prefecture: "愛知県", goal: "investment" })\n- detect_arbitrage_signals: 推計路線価基準（公示×0.80モデル）・公示地価・取引価格の乖離を検知\n- forecast_market_trend: 地価CAGR予測とNIPSSR人口・高齢化推移を統合予測\n- check_zoning: 用途地域・建蔽率・容積率照会と建築計画適合監査\n- simulate_leveraged_cashflow: 借入条件を含む10年キャッシュフロー・IRR・DSCRを試算\n- evaluate_store_location / review_purchase_recommendation / get_real_estate_macro_snapshot: 出店適地8軸評価・購入契約5軸審査・マクロ指標\n- compare_prefectures / optimize_portfolio / generate_area_report: 都道府県比較・ポートフォリオ最適化・エリアレポート（画面・Markdown無料、XLSX/CSV/PDF出力はPro）\n- open_map_dashboard: インタラクティブ2D地図を表示`,
          },
        },
      ],
    })),
  );

  server.registerPrompt(
    'investment_report',
    {
      description: 'Guided area investment report workflow | 投資判断レポートテンプレート',
      argsSchema: z.object({
        prefecture: completable(z.string().describe('Prefecture name (JA/EN) | 都道府県'), completePrefecture).optional(),
        area: completable(z.string().describe('Municipality or ward (JA/EN) | 市区町村'), completeArea).optional(),
        property_type: z
          .enum(['residential', 'commercial', 'office', 'logistics', 'mixed'])
          .optional()
          .describe('Target property type | 用途'),
      }),
    },
    withPromptTierCheck('investment_report', (args) => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `投資判断レポートを作成してください。\n\n都道府県: ${args.prefecture ?? '愛知県'}\nエリア: ${args.area ?? '名古屋市中区'}\n用途: ${args.property_type ?? 'mixed'}\n\n手順:\n1. analyze_area (focus: "investment") で総合スコア・地価・空き家率・通勤アクセスを分析\n2. assess_property_risk で災害リスクを評価\n3. discover_opportunities で周辺有望エリアを比較確認\n4. generate_area_report (format: "markdown") で投資判断レポートを作成（Proプラン利用時は format: "pdf" でPDF出力も可能）`,
          },
        },
      ],
    })),
  );

  server.registerPrompt(
    'store_location_evaluation',
    {
      description: 'Retail store site evaluation workflow | 店舗出店適地評価テンプレート',
      argsSchema: z.object({
        prefecture: completable(z.string().describe('Prefecture name (JA/EN) | 都道府県'), completePrefecture).optional(),
        area: completable(z.string().describe('Municipality or ward (JA/EN) | 市区町村'), completeArea).optional(),
        store_type: z
          .enum(['convenience', 'family_restaurant', 'cafe', 'drugstore', 'supermarket'])
          .optional()
          .describe('Store category | 店舗種別'),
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
      description: 'Multi-prefecture comparison workflow | 都道府県比較テンプレート',
      argsSchema: z.object({
        prefectures: z
          .string()
          .optional()
          .describe('Comma-separated prefectures to compare (e.g. "Tokyo,Osaka,Aichi") | 比較する都道府県（カンマ区切り、例: 愛知県,東京都,大阪府）'),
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
      description: 'Land price & demographic trend forecast workflow | 地価・人口将来予測テンプレート',
      argsSchema: z.object({
        prefecture: completable(z.string().describe('Prefecture name (JA/EN) | 都道府県'), completePrefecture).optional(),
        area: completable(z.string().describe('Municipality or ward (JA/EN) | 市区町村'), completeArea).optional(),
        horizon: z.enum(['3y', '5y', '10y']).optional().describe('Forecast horizon (3y/5y/10y) | 予測期間'),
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
      description: 'Multi-property portfolio optimization workflow | ポートフォリオ最適化テンプレート',
      argsSchema: z.object({
        goal: z
          .enum(['yield_max', 'risk_min', 'balanced'])
          .optional()
          .describe('Optimization goal (yield_max/risk_min/balanced) | 最適化目標'),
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
