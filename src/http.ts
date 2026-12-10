#!/usr/bin/env node
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  NodeStreamableHTTPServerTransport,
  toNodeHandler,
  toWebRequest,
} from '@modelcontextprotocol/node';
import { createMcpHandler, isJsonContentType, isLegacyRequest } from '@modelcontextprotocol/server';
import { hostHeaderValidation, originValidation } from '@modelcontextprotocol/express';
import { createServer } from './server.js';
import { mcpFetch } from './tools/fetch.js';
import { formatErrorMessage, isClientError } from './errors.js';
import { moduleLogger } from './logger.js';
import { randomUUID } from 'node:crypto';
import { registerStripeWebhookRoutes } from './billing/stripe-webhook.js';
import { getLicenseBySessionId } from './billing/license-store.js';
import { getArtifact } from './artifacts.js';
import { collectDefaultMetrics, register, Counter, Histogram, Gauge } from 'prom-client';
import * as Sentry from '@sentry/node';
import { TIER_CONFIG, type Tier } from './tiers.js';
import {
  A2UI_CATALOG_URI,
  A2UI_DOMAIN_CATALOG_ID,
  A2UI_MIME_TYPE,
  A2UI_SURFACE_URI_PREFIX,
  A2UI_VERSION,
  getA2uiCatalogDefinition,
} from './a2ui/index.js';

const log = moduleLogger('http');

// ── Sentry (opt-in via SENTRY_DSN) ────────────────────────────────────────
if (process.env.SENTRY_DSN) {
  Sentry.init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 0.1 });
  log.info('Sentry error tracking enabled');
}

// ── Prometheus metrics ────────────────────────────────────────────────────
collectDefaultMetrics();
const mcpToolCalls = new Counter({
  name: 'mcp_tool_calls_total',
  help: 'Total MCP tool call requests',
});
const mcpToolDuration = new Histogram({
  name: 'mcp_tool_duration_seconds',
  help: 'MCP tool call latency',
  buckets: [0.1, 0.5, 1, 2, 5, 10],
});
const mcpActiveSessions = new Gauge({
  name: 'mcp_active_sessions',
  help: 'Currently active MCP sessions',
});
const PORT = parseInt(process.env.PORT ?? '3100', 10);
const HOST = process.env.HOST ?? '0.0.0.0';
const API_KEY = process.env.API_KEY; // optional; if set, require X-Api-Key header
const SESSION_TIMEOUT_MS = parseInt(process.env.SESSION_TIMEOUT_MS ?? String(30 * 60 * 1000), 10);
const MAX_SESSIONS = parseInt(process.env.MAX_SESSIONS ?? '1000', 10);
const RATE_LIMIT_ENABLED = process.env.RATE_LIMIT_ENABLED !== 'false';
const RATE_LIMIT_WINDOW_MS = parseInt(
  process.env.RATE_LIMIT_WINDOW_MS ?? String(15 * 60 * 1000),
  10,
);
const RATE_LIMIT_MAX = parseInt(process.env.RATE_LIMIT_MAX ?? '600', 10);
const MAX_MCP_BODY_BYTES = 10 * 1024 * 1024;
const DEFAULT_SSE_MAX_DURATION_MS = 240_000;
const DEFAULT_SSE_KEEPALIVE_MS = 25_000;

function getSseMaxDurationMs(): number {
  const raw = process.env.SSE_MAX_DURATION_MS;
  if (raw === undefined || raw === '') return DEFAULT_SSE_MAX_DURATION_MS;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SSE_MAX_DURATION_MS;
}

function getSseKeepaliveMs(): number {
  const raw = process.env.SSE_KEEPALIVE_MS;
  if (raw === undefined || raw === '') return DEFAULT_SSE_KEEPALIVE_MS;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SSE_KEEPALIVE_MS;
}

// ── Express setup ──────────────────────────────────────────────────────────

const app: Express = express();

// Trust the first proxy (Caddy) so req.ip / rate-limit sees the real client IP
app.set('trust proxy', 1);

const DEFAULT_ALLOWED_HOSTS = [
  'localhost',
  '127.0.0.1',
  '[::1]',
  'realestate-mcp.jp',
  'www.realestate-mcp.jp',
];
const EXTRA_ALLOWED_HOSTS = (process.env.ALLOWED_HOSTS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const EXTRA_ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const ALLOWED_HOSTS = [...new Set([...DEFAULT_ALLOWED_HOSTS, ...EXTRA_ALLOWED_HOSTS])];

const hostValidationMiddleware = hostHeaderValidation(ALLOWED_HOSTS);
app.use((req: Request, res: Response, next: NextFunction) => {
  if (
    process.env.K_SERVICE &&
    extractHostName(String(req.headers.host ?? '')).endsWith('.run.app')
  ) {
    next();
    return;
  }
  hostValidationMiddleware(req, res, next);
});

const localOriginGuard = originValidation([
  'localhost',
  '127.0.0.1',
  '[::1]',
  'inspector.modelcontextprotocol.io',
  ...EXTRA_ALLOWED_ORIGINS,
]);

function publicOriginGuard(req: Request, res: Response, next: NextFunction): void {
  const originHeader = req.headers.origin;
  if (!originHeader) {
    next();
    return;
  }
  try {
    const parsed = new URL(originHeader);
    const hostname = parsed.hostname.toLowerCase();
    const isAllowedLocal = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(hostname);
    const isExtra = EXTRA_ALLOWED_ORIGINS.some(
      (allowed) => allowed === originHeader || allowed.toLowerCase() === hostname,
    );
    if (
      parsed.protocol === 'https:' ||
      isAllowedLocal ||
      ALLOWED_HOSTS.includes(hostname) ||
      (Boolean(process.env.K_SERVICE) && hostname.endsWith('.run.app')) ||
      isExtra
    ) {
      next();
      return;
    }
  } catch {
    // Invalid Origin URL falls through to 403
  }
  res.status(403).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: `Forbidden Origin header: ${originHeader}` },
    id: null,
  });
}

function extractHostName(rawHost: string): string {
  const lower = rawHost.trim().toLowerCase();
  if (lower.startsWith('[')) {
    const closeIdx = lower.indexOf(']');
    return closeIdx >= 0 ? lower.slice(0, closeIdx + 1) : lower;
  }
  return lower.split(':')[0] ?? '';
}

interface SessionEntry {
  transport: NodeStreamableHTTPServerTransport;
  mcpServer: ReturnType<typeof createServer>;
  lastActivity: number;
  timer: NodeJS.Timeout;
  tier: Tier;
}

const sessions = new Map<string, SessionEntry>();

// Context-aware Origin check + CORS headers for browser-hosted MCP clients (Claude, ChatGPT, Inspector)
app.use('/mcp', (req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Accept, mcp-session-id, mcp-protocol-version, mcp-method, mcp-name, Last-Event-ID, X-License-Key, X-Api-Key, Authorization',
  );
  res.setHeader('Access-Control-Expose-Headers', 'mcp-session-id, mcp-protocol-version');

  // Public read-only server card matches /.well-known/mcp/server-card.json CORS behavior
  if (req.path === '/server-card' || req.path === '/server-card/') {
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
    return;
  }

  const hostName = extractHostName(String(req.headers.host ?? ''));
  const guard = ['localhost', '127.0.0.1', '[::1]'].includes(hostName)
    ? localOriginGuard
    : publicOriginGuard;

  guard(req, res, () => {
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
});

// ── X-Request-ID ────────────────────────────────────────────────────────────
app.use((req: Request, res: Response, next: NextFunction) => {
  const id = (req.headers['x-request-id'] as string) || randomUUID();
  res.setHeader('X-Request-Id', id);
  (req as unknown as Record<string, unknown>).requestId = id;
  next();
});

// Security headers: strict CSP for static UI pages, disabled for API / discovery endpoints
app.use((req: Request, res: Response, next: NextFunction) => {
  if (
    req.path === '/mcp' ||
    req.path === '/mcp/server-card' ||
    req.path === '/.well-known/mcp/server-card.json' ||
    req.path === '/llms.txt' ||
    req.path === '/a2ui/v0_9/catalog.json'
  ) {
    helmet({ contentSecurityPolicy: false })(req, res, next);
  } else {
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https://cyberjapandata.gsi.go.jp'],
          connectSrc: ["'self'", 'https://cyberjapandata.gsi.go.jp'],
          fontSrc: ["'self'"],
        },
      },
      frameguard: { action: 'sameorigin' },
    })(req, res, next);
  }
});

// Rate limiting (skip /health, /mcp/server-card, CORS preflight, and session DELETE teardown)
if (RATE_LIMIT_ENABLED) {
  const apiLimiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    max: RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const rawSid =
        req.headers['mcp-session-id'] ??
        (typeof req.query?.['mcp-session-id'] === 'string'
          ? req.query['mcp-session-id']
          : undefined) ??
        (typeof req.query?.sessionId === 'string' ? req.query.sessionId : undefined);
      const sid = Array.isArray(rawSid) ? rawSid[0] : rawSid;
      const trimmed = typeof sid === 'string' ? sid.trim().slice(0, 128) : '';
      // Only isolate buckets for verified active sessions so spoofed headers
      // cannot bypass IP rate limiting or exhaust the in-memory store.
      if (trimmed.length > 0 && sessions.has(trimmed)) {
        return `session:${trimmed}`;
      }
      return ipKeyGenerator(req.ip ?? req.socket?.remoteAddress ?? '127.0.0.1');
    },
    skip: (req) =>
      req.path === '/health' ||
      req.path === '/server-card' ||
      req.path === '/server-card/' ||
      req.method === 'OPTIONS' ||
      req.method === 'DELETE',
    handler: (req, res) => {
      const rawSid = req.headers['mcp-session-id'];
      const sessionId = Array.isArray(rawSid) ? rawSid[0] : rawSid;
      log.warn({ ip: req.ip, sessionId, path: req.path, method: req.method }, 'Rate limit exceeded');
      res.status(429).json({
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: 'Too Many Requests: Rate limit exceeded. Please retry shortly.',
        },
        id: null,
      });
    },
  });
  app.use('/mcp', apiLimiter);
  app.use('/api', apiLimiter);
  log.info({ windowMs: RATE_LIMIT_WINDOW_MS, max: RATE_LIMIT_MAX }, 'Rate limiting enabled on API endpoints');
}

// ── Stripe Webhook (raw body — must come BEFORE express.json()) ────────────
// Stripe signature verification requires the raw request body as a Buffer.
app.use('/stripe/webhook', express.raw({ type: 'application/json' }));
registerStripeWebhookRoutes(app);

// Body size limit (all other routes use JSON)
app.use(express.json({ limit: '10mb' }));

// Return clean JSON-RPC Parse Error instead of Express HTML stack traces on malformed JSON
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    log.warn({ path: req.path, method: req.method, message: err.message }, 'Malformed JSON request body');
    res.status(400).json({
      jsonrpc: '2.0',
      error: { code: -32700, message: 'Parse error: Invalid JSON' },
      id: null,
    });
    return;
  }
  next(err);
});

// ── Static UI assets (no auth required) ────────────────────────────────────
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

app.use(express.static(path.join(ROOT, 'ui'), { extensions: ['html'] }));
app.use('/assets', express.static(path.join(ROOT, 'assets')));
app.use('/screenshots', express.static(path.join(ROOT, 'docs', 'screenshots')));

// Redirect root to dashboard for convenience
app.get('/', (_req, res) => res.redirect('/dashboard.html'));

let cachedFaviconIco: Buffer | null = null;
app.get('/favicon.ico', (_req: Request, res: Response) => {
  if (!cachedFaviconIco) {
    const pngPath = path.join(ROOT, 'assets', 'logo-192.png');
    if (!existsSync(pngPath)) {
      res.status(404).end();
      return;
    }
    const png = readFileSync(pngPath);
    const header = Buffer.alloc(22);
    header.writeUInt16LE(0, 0);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(1, 4);
    header.writeUInt8(192, 6);
    header.writeUInt8(192, 7);
    header.writeUInt8(0, 8);
    header.writeUInt8(0, 9);
    header.writeUInt16LE(1, 10);
    header.writeUInt16LE(32, 12);
    header.writeUInt32LE(png.length, 14);
    header.writeUInt32LE(22, 18);
    cachedFaviconIco = Buffer.concat([header, png]);
  }
  res
    .status(200)
    .set('Content-Type', 'image/x-icon')
    .set('Cache-Control', 'public, max-age=86400')
    .send(cachedFaviconIco);
});

app.get('/favicon.svg', (_req: Request, res: Response) => {
  const svgPath = path.join(ROOT, 'assets', 'logo.svg');
  if (!existsSync(svgPath)) {
    res.status(404).end();
    return;
  }
  res
    .status(200)
    .set('Content-Type', 'image/svg+xml')
    .set('Cache-Control', 'public, max-age=86400')
    .send(readFileSync(svgPath));
});

// OpenAI Apps Directory domain verification endpoint
app.get('/.well-known/openai-apps-challenge', (_req: Request, res: Response) => {
  const envToken = process.env.OPENAI_APPS_CHALLENGE_TOKEN?.trim();
  if (envToken) {
    res.status(200).type('text/plain; charset=utf-8').send(envToken);
    return;
  }
  const challengeFile = path.join(ROOT, 'ui', '.well-known', 'openai-apps-challenge');
  if (existsSync(challengeFile)) {
    const fileToken = readFileSync(challengeFile, 'utf-8').trim();
    if (fileToken) {
      res.status(200).type('text/plain; charset=utf-8').send(fileToken);
      return;
    }
  }
  res.status(404).type('text/plain; charset=utf-8').send('Not Found');
});

// Glama.ai ownership metadata & crawler-friendly robots.txt
app.get('/.well-known/glama.json', (_req: Request, res: Response) => {
  const glamaPath = path.join(ROOT, 'glama.json');
  if (!existsSync(glamaPath)) {
    res.status(404).json({ error: 'Not Found' });
    return;
  }
  res
    .status(200)
    .set('Content-Type', 'application/json; charset=utf-8')
    .set('Cache-Control', 'public, max-age=3600')
    .send(readFileSync(glamaPath, 'utf-8'));
});

app.get('/robots.txt', (_req: Request, res: Response) => {
  res
    .status(200)
    .type('text/plain; charset=utf-8')
    .set('Cache-Control', 'public, max-age=86400')
    .send('User-agent: *\nAllow: /\n');
});

const LLMS_TXT = [
  '# Japan Real Estate Intel MCP',
  '',
  '> Authless Streamable HTTP MCP server & MCP Apps / A2UI v0.9 connector for Japan real estate intelligence across 10 major prefectures (16 tools, 6 prompts, 7 resources). | 日本10都府県の不動産データを横断分析する無認証Streamable HTTP MCPサーバー（16ツール・6プロンプト・7リソース・A2UI v0.9対応）。',
  '',
  '## Endpoint / 接続先',
  '',
  '- MCP Streamable HTTP: https://realestate-mcp.jp/mcp (no OAuth or login required; supports MCP 2026-07-28 and 2025-11-25 / 2025-03-26)',
  '- Interactive 2D Dashboard: https://realestate-mcp.jp/dashboard.html',
  '- MCP Server Card: https://realestate-mcp.jp/.well-known/mcp/server-card.json',
  '- A2UI v0.9 Catalog: https://realestate-mcp.jp/a2ui/v0_9/catalog.json (`application/a2ui+json` surfaces via `a2ui://japan-real-estate-intel/surface/{tool}`)',
  '- npm (stdio): `npx @sugukuru/japan-real-estate-intel-mcp`',
  '',
  '## Coverage / 対応エリア (10 Prefectures / 10都府県)',
  '',
  '- Tokyo (東京都), Aichi (愛知県), Osaka (大阪府), Fukuoka (福岡県), Hokkaido (北海道), Kanagawa (神奈川県), Kyoto (京都府), Hyogo (兵庫県), Saitama (埼玉県), Chiba (千葉県)',
  '- Accepts Japanese names, English/Romaji names, ISO 3166-2 codes, and major hubs (e.g. Shinjuku, Umeda, Roppongi, Sakae, Tenjin).',
  '',
  '## Tools / 提供ツール (All 16 Tools Free On-Screen / 全16ツール無料分析対応)',
  '',
  '### Free Tier (All 16 Tools + 6 Prompts, No Login Required / 全16ツール・全6プロンプト無料)',
  '- `search`: Search areas, tools, and datasets across 10 prefectures',
  '- `fetch`: Fetch full area or tool documentation by search ID',
  '- `analyze_area`: Unified 5-axis area score, land price, hazard risk, vacancy, and commute analysis',
  '- `assess_property_risk`: Flood, landslide, and earthquake risk with price adjustment impact',
  '- `discover_opportunities`: Screen municipalities by goal (investment/store/family/office/development)',
  '- `detect_arbitrage_signals`: Price triangle scan (modeled rosenka vs koji land price vs transactions)',
  '- `forecast_market_trend`: Land price CAGR forecast and NIPSSR demographic/aging projection',
  '- `check_zoning`: Zoning rules lookup and building plan compliance audit (FAR, coverage, height)',
  '- `simulate_leveraged_cashflow`: 10-year pro-forma NOI, DSCR, after-tax CF, IRR, and sensitivity',
  '- `open_map_dashboard`: Interactive 2D Leaflet map with 6 verified layers',
  '- `evaluate_store_location`: 8-axis retail/cafe/store catchment scoring',
  '- `get_real_estate_macro_snapshot`: Prefecture macro snapshot (land price YoY, transactions, demographics, optional e-Stat/FRED)',
  '- `review_purchase_recommendation`: 5-axis asking price, yield, hazard, and contract clause audit',
  '- `compare_prefectures`: Compare 2-5 prefectures with radar chart (JSON/Markdown free; Excel `.xlsx` export requires Pro)',
  '- `optimize_portfolio`: Multi-property yield/risk/diversification optimization (JSON/Markdown free; CSV export requires Pro)',
  '- `generate_area_report`: Area analysis report (Markdown free; branded PDF export requires Pro)',
  '',
  '### Pro / Enterprise Tier (`X-License-Key` header or `_licenseKey` parameter)',
  '- Unlocks downloadable PDF (`generate_area_report` `format: "pdf"` & custom branding), Excel (`compare_prefectures` `exportFormat: "xlsx"`), CSV (`optimize_portfolio` `exportCsv: true`) artifacts, and unlimited monthly tool calls (Free tier includes 50 calls/month per session).',
  '',
  '## Ready-to-Run Prompts / すぐ試せるプロンプト例',
  '',
  '- "Analyze Shinjuku, Tokyo for real estate investment using analyze_area."',
  '- "Assess flood and earthquake risk for Roppongi, Minato-ku, Tokyo using assess_property_risk."',
  '- "Simulate 10-year leveraged cashflow for a ¥50M apartment in Hakata-ku, Fukuoka earning ¥3.6M/yr at 75% LTV and 2% interest."',
  '- "名古屋市中区と東京都新宿区の地価・災害リスク・将来人口を分析して"',
  '- "福岡県で投資向けの有望エリアを discover_opportunities で5件探して"',
  '',
  '## Links / 関連リンク',
  '',
  '- [Dashboard](https://realestate-mcp.jp/dashboard.html)',
  '- [Server Card](https://realestate-mcp.jp/.well-known/mcp/server-card.json)',
  '- [Privacy Policy](https://realestate-mcp.jp/privacy-policy.html)',
  '- [Terms of Service](https://realestate-mcp.jp/terms.html)',
  '- [GitHub Repository](https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp)',
  '',
].join('\n');

app.get('/llms.txt', (_req: Request, res: Response) => {
  res
    .status(200)
    .type('text/plain; charset=utf-8')
    .set('Cache-Control', 'public, max-age=3600')
    .set('Access-Control-Allow-Origin', '*')
    .send(LLMS_TXT);
});

let cachedServerCardJson: string | null = null;
function getServerCardJson(): string {
  if (cachedServerCardJson) return cachedServerCardJson;
  let serverJson: Record<string, unknown> = {};
  const serverJsonPath = path.join(ROOT, 'server.json');
  if (existsSync(serverJsonPath)) {
    try {
      serverJson = JSON.parse(readFileSync(serverJsonPath, 'utf-8')) as Record<string, unknown>;
    } catch {
      serverJson = {};
    }
  }
  const meta = (serverJson._meta as Record<string, Record<string, unknown>> | undefined)?.[
    'io.modelcontextprotocol.registry/publisher-provided'
  ];
  const name =
    typeof serverJson.name === 'string'
      ? serverJson.name
      : 'io.github.sugukurukabe/japan-real-estate-intel-mcp';
  const title =
    typeof serverJson.title === 'string' ? serverJson.title : 'Japan Real Estate Intel';
  const version = typeof serverJson.version === 'string' ? serverJson.version : '8.2.0';
  const description =
    typeof serverJson.description === 'string'
      ? serverJson.description
      : 'Japan real estate intelligence across 10 prefectures: area scores, hazard risk, trends, cashflow.';
  const websiteUrl =
    typeof serverJson.websiteUrl === 'string'
      ? serverJson.websiteUrl
      : 'https://realestate-mcp.jp/dashboard.html';
  const tools =
    Array.isArray(meta?.tools) && meta.tools.length > 0 ? meta.tools : [...TIER_CONFIG.free.tools];
  const card = {
    name,
    title,
    version,
    description,
    websiteUrl,
    repository: serverJson.repository ?? {
      url: 'https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp',
      source: 'github',
    },
    icons: serverJson.icons ?? [
      {
        src: 'https://realestate-mcp.jp/assets/logo.svg',
        mimeType: 'image/svg+xml',
        sizes: ['any'],
      },
      {
        src: 'https://realestate-mcp.jp/assets/logo-512.png',
        mimeType: 'image/png',
        sizes: ['512x512'],
      },
    ],
    serverInfo: {
      name,
      title,
      version,
      description,
      websiteUrl,
    },
    transport: {
      type: 'streamable-http',
      endpoint: 'https://realestate-mcp.jp/mcp',
      protocolVersions: ['2026-07-28', '2025-11-25', '2025-03-26'],
    },
    remotes: serverJson.remotes ?? [
      {
        type: 'streamable-http',
        url: 'https://realestate-mcp.jp/mcp',
      },
    ],
    authentication: {
      type: 'none',
      required: false,
      optionalHeaders: ['X-License-Key'],
    },
    capabilities: {
      tools: { listChanged: true },
      resources: { listChanged: true },
      prompts: { listChanged: true },
      completions: {},
      ui: {
        mcpApps: true,
        openaiAppsSdk: true,
        resourceUri: 'ui://japan-real-estate-intel/dashboard',
        a2ui: {
          version: A2UI_VERSION,
          mimeType: A2UI_MIME_TYPE,
          catalogId: A2UI_DOMAIN_CATALOG_ID,
          catalogUri: A2UI_CATALOG_URI,
          surfaceTemplateUri: `${A2UI_SURFACE_URI_PREFIX}{tool}`,
        },
      },
    },
    tools,
    coverage: {
      prefectures: [
        'Tokyo',
        'Aichi',
        'Osaka',
        'Fukuoka',
        'Hokkaido',
        'Kanagawa',
        'Kyoto',
        'Hyogo',
        'Saitama',
        'Chiba',
      ],
    },
    links: {
      dashboard: websiteUrl,
      llmsTxt: 'https://realestate-mcp.jp/llms.txt',
      privacyPolicy:
        typeof meta?.privacyPolicyUrl === 'string'
          ? meta.privacyPolicyUrl
          : 'https://realestate-mcp.jp/privacy-policy.html',
      termsOfService:
        typeof meta?.termsOfServiceUrl === 'string'
          ? meta.termsOfServiceUrl
          : 'https://realestate-mcp.jp/terms.html',
      glama: 'https://realestate-mcp.jp/.well-known/glama.json',
    },
  };
  cachedServerCardJson = JSON.stringify(card, null, 2);
  return cachedServerCardJson;
}

function sendServerCard(_req: Request, res: Response): void {
  res
    .status(200)
    .set('Content-Type', 'application/json; charset=utf-8')
    .set('Cache-Control', 'public, max-age=3600')
    .set('Access-Control-Allow-Origin', '*')
    .send(getServerCardJson());
}

app.options('/.well-known/mcp/server-card.json', (_req: Request, res: Response) => {
  res
    .status(204)
    .set('Access-Control-Allow-Origin', '*')
    .set('Access-Control-Allow-Methods', 'GET, OPTIONS')
    .end();
});
app.get('/.well-known/mcp/server-card.json', sendServerCard);
app.get('/mcp/server-card', sendServerCard);

let cachedA2uiCatalogJson: string | null = null;
app.options('/a2ui/v0_9/catalog.json', (_req: Request, res: Response) => {
  res
    .status(204)
    .set('Access-Control-Allow-Origin', '*')
    .set('Access-Control-Allow-Methods', 'GET, OPTIONS')
    .end();
});
app.get('/a2ui/v0_9/catalog.json', (_req: Request, res: Response) => {
  if (!cachedA2uiCatalogJson) {
    cachedA2uiCatalogJson = JSON.stringify(getA2uiCatalogDefinition(), null, 2);
  }
  res
    .status(200)
    .set('Content-Type', 'application/json; charset=utf-8')
    .set('Cache-Control', 'public, max-age=3600')
    .set('Access-Control-Allow-Origin', '*')
    .send(cachedA2uiCatalogJson);
});

// Optional API key authentication (applied AFTER static files so dashboard is public)
function isPublicPath(p: string): boolean {
  if (
    p === '/health' ||
    p === '/' ||
    p === '/favicon.ico' ||
    p === '/favicon.svg' ||
    p === '/robots.txt' ||
    p === '/llms.txt'
  )
    return true;
  if (
    p === '/.well-known/openai-apps-challenge' ||
    p === '/.well-known/glama.json' ||
    p === '/.well-known/mcp/server-card.json' ||
    p === '/mcp/server-card' ||
    p.startsWith('/a2ui/')
  )
    return true;
  if (
    p.startsWith('/dashboard') ||
    p.startsWith('/icons/') ||
    p.startsWith('/assets/') ||
    p.startsWith('/screenshots/') ||
    // Unguessable UUID is the access-control boundary here (like a Stripe
    // Checkout session link) — same rationale as /api/license below.
    p.startsWith('/artifacts/')
  )
    return true;
  if (p === '/privacy-policy.html' || p === '/terms.html') return true;
  // Stripe webhook is protected by its own signature verification
  if (p === '/stripe/webhook') return true;
  return false;
}

app.use((req, res, next) => {
  if (!API_KEY) {
    next();
    return;
  }
  if (isPublicPath(req.path)) {
    next();
    return;
  }
  // Accept either x-api-key or Authorization: Bearer <key>
  const xApi = req.headers['x-api-key'];
  const auth = req.headers['authorization'];
  const bearer = typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7) : undefined;
  if (xApi !== API_KEY && bearer !== API_KEY) {
    log.warn({ path: req.path, ip: req.ip }, 'Unauthorized: invalid API key');
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  next();
});

app.use('/data', express.static(path.join(ROOT, 'data')));

// ── License Lookup API ────────────────────────────────────────────────────
// Looked up by the opaque Stripe Checkout `session_id` (returned to the buyer's
// browser only, on the success redirect) rather than by email. Email-based
// lookup was removed: it allowed license-key disclosure via email enumeration.
app.get('/api/license', (req: Request, res: Response) => {
  const sessionId = req.query.session_id as string | undefined;
  if (!sessionId) {
    res.status(400).json({ error: 'session_id query parameter is required' });
    return;
  }
  try {
    const license = getLicenseBySessionId(sessionId);
    if (!license) {
      res.status(404).json({ error: 'No license found for this checkout session' });
      return;
    }
    res.json({
      clientName: license.client_name,
      tier: license.tier,
      licenseKey: license.license_key,
      expiresAt: license.expires_at,
      createdAt: license.created_at,
    });
  } catch (err) {
    log.error({ err }, 'Failed to look up license by checkout session');
    res.status(500).json({ error: 'Failed to retrieve license information' });
  }
});

// ── Generated artifact downloads (reports/CSV/XLSX; src/artifacts.ts) ──────
// :id must be a bare UUID (enforced inside getArtifact) and :filename is only
// used for the Content-Disposition header — the ID alone resolves the file,
// so a mismatched/missing filename can't be used to read anything else.
function buildContentDisposition(filename: string): string {
  const safeName = filename.replace(/[\r\n"\\]/g, '_').trim() || 'download';
  const rawAscii = safeName.replace(/[^\x20-\x7e]/g, '_').replace(/^_+/, '');
  const asciiFallback = !rawAscii ? 'download' : rawAscii.startsWith('.') ? `download${rawAscii}` : rawAscii;
  const encoded = encodeURIComponent(safeName).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

app.get('/artifacts/:id/:filename', (req: Request, res: Response) => {
  const artifact = getArtifact(String(req.params.id));
  if (!artifact) {
    res.status(404).json({ error: 'Artifact not found or expired' });
    return;
  }
  res.set('Content-Type', artifact.metadata.mimeType);
  res.set('Content-Disposition', buildContentDisposition(artifact.metadata.filename));
  res.send(artifact.data);
});

app.get('/r/:id', (req: Request, res: Response) => {
  let id: string;
  try {
    id = decodeURIComponent(String(req.params.id ?? ''));
  } catch {
    res.status(400).json({ error: 'Invalid URL-encoded resource ID' });
    return;
  }
  try {
    const result = mcpFetch({ id });
    if (result.title === 'Unknown' || result.title === 'Unknown tool') {
      res.status(404).json({ error: 'Resource not found', id });
      return;
    }
    res.json(result);
  } catch (err) {
    if (isClientError(err)) {
      res.status(400).json({ error: formatErrorMessage(err), id });
      return;
    }
    log.error({ err, id }, 'Unhandled error resolving /r/:id');
    res.status(500).json({ error: 'Internal server error', id });
  }
});

// ── Session management ─────────────────────────────────────────────────────

function disposeSession(id: string, reason: string): void {
  const entry = sessions.get(id);
  if (!entry) return;
  clearTimeout(entry.timer);
  sessions.delete(id);
  entry.transport.close().catch(() => {});
  entry.mcpServer.close().catch(() => {});
  log.info({ sessionId: id, reason }, 'MCP session disposed');
}

function evictOldestSessionIfNeeded(): void {
  if (sessions.size < MAX_SESSIONS) return;
  let oldestId: string | undefined;
  let oldestActivity = Infinity;
  for (const [id, entry] of sessions) {
    if (entry.lastActivity < oldestActivity) {
      oldestActivity = entry.lastActivity;
      oldestId = id;
    }
  }
  if (oldestId) {
    disposeSession(oldestId, 'capacity_eviction');
  }
}

function touchSession(id: string): void {
  const entry = sessions.get(id);
  if (!entry) return;
  entry.lastActivity = Date.now();
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    disposeSession(id, 'timeout');
  }, SESSION_TIMEOUT_MS);
  entry.timer.unref?.();
}

function closeAllSessions(): void {
  for (const id of [...sessions.keys()]) {
    disposeSession(id, 'shutdown');
  }
  log.info('All sessions closed');
}

// ── MCP endpoint ───────────────────────────────────────────────────────────

function isSingleInitializeRequest(msg: unknown): boolean {
  return (
    typeof msg === 'object' &&
    msg !== null &&
    !Array.isArray(msg) &&
    (msg as { method?: unknown }).method === 'initialize'
  );
}

function isInitializeBody(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  if (Array.isArray(body)) {
    return body.length === 1 && isSingleInitializeRequest(body[0]);
  }
  return isSingleInitializeRequest(body);
}

function extractRpcId(body: unknown): string | number | null {
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const id = (body as { id?: unknown }).id;
    if (typeof id === 'string' || typeof id === 'number') return id;
  }
  return null;
}

function extractRpcMethod(body: unknown): string {
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const m = (body as { method?: unknown }).method;
    if (typeof m === 'string') return m;
  }
  return 'unknown';
}

function firstHeader(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

const TIER_RANK: Record<Tier, number> = { free: 0, pro: 1, enterprise: 2 };

function parseConfiguredTier(raw: string | undefined, fallback: Tier): Tier {
  if (raw === 'free' || raw === 'pro' || raw === 'enterprise') return raw;
  return fallback;
}

async function resolveHttpCredentials(opts: {
  licenseKey?: string;
  authorization?: string;
  xApiKey?: string;
  fallbackClientId: string;
}): Promise<{
  activeTier: Tier;
  licenseTier: Tier;
  hasLicenseKey: boolean;
  licenseErrorReason?: string;
  clientId: string;
}> {
  const reqLicenseKey = opts.licenseKey?.trim();
  let licenseTier: Tier = 'free';
  let licenseErrorReason: string | undefined;

  if (reqLicenseKey) {
    const { verifyLicenseKeyOffline } = await import('./auth/license.js');
    // Pre-bypass demo keys — only in non-production environments
    if (process.env.NODE_ENV !== 'production') {
      if (reqLicenseKey === 'demo-pro-key' || reqLicenseKey === 'test-valid-pro-key') {
        licenseTier = 'pro';
      } else if (
        reqLicenseKey === 'demo-enterprise-key' ||
        reqLicenseKey === 'test-valid-enterprise-key'
      ) {
        licenseTier = 'enterprise';
      }
    }
    if (licenseTier === 'free') {
      const verifyResult = verifyLicenseKeyOffline(reqLicenseKey);
      if (verifyResult.success) {
        licenseTier = verifyResult.tier;
        log.info(
          { client: verifyResult.clientName, tier: verifyResult.tier },
          'Dynamic HTTP session license verification succeeded',
        );
      } else {
        licenseErrorReason = verifyResult.reason ?? 'Invalid license key';
        log.warn(
          { reason: licenseErrorReason },
          'Dynamic HTTP session license verification rejected',
        );
      }
    }
  }

  const bearer =
    opts.authorization && opts.authorization.startsWith('Bearer ')
      ? opts.authorization.slice(7)
      : undefined;
  let apiKeyTier: Tier | undefined;
  let clientId: string | undefined;

  if (API_KEY && (bearer === API_KEY || opts.xApiKey === API_KEY)) {
    apiKeyTier = parseConfiguredTier(process.env.DEFAULT_TIER, 'pro');
    clientId = 'api_key_owner';
  }

  // Monotonic tier selection: an invalid optional X-License-Key never downgrades
  // a valid API_KEY tier, while a higher-tier X-License-Key can upgrade it.
  const baseTier: Tier = apiKeyTier ?? 'free';
  const activeTier = TIER_RANK[licenseTier] >= TIER_RANK[baseTier] ? licenseTier : baseTier;
  return {
    activeTier,
    licenseTier,
    hasLicenseKey: Boolean(reqLicenseKey),
    licenseErrorReason,
    clientId: clientId ?? opts.fallbackClientId,
  };
}

// Modern MCP 2026-07-28 stateless handler (server/discover + per-request _meta envelope)
const modernMcpHandler = createMcpHandler(
  async ({ requestInfo }) => {
    const rawSid = (requestInfo?.headers.get('mcp-session-id') ?? '').trim().slice(0, 128);
    const verifiedSessionClient = rawSid && sessions.has(rawSid) ? `session:${rawSid}` : undefined;
    const creds = await resolveHttpCredentials({
      licenseKey: requestInfo?.headers.get('x-license-key') ?? undefined,
      authorization: requestInfo?.headers.get('authorization') ?? undefined,
      xApiKey: requestInfo?.headers.get('x-api-key') ?? undefined,
      fallbackClientId: verifiedSessionClient ?? 'ephemeral:modern',
    });
    return createServer({
      activeTierOverride: creds.activeTier,
      clientId: creds.clientId,
      transportMode: 'http',
      initialLicenseErrorReason: creds.activeTier === 'free' ? creds.licenseErrorReason : undefined,
    });
  },
  {
    legacy: 'reject',
    keepAliveMs: getSseKeepaliveMs(),
    maxRequestBodySize: MAX_MCP_BODY_BYTES,
    onerror: (err) => {
      log.warn({ err: err.message }, 'Modern MCP handler rejection or error');
    },
  },
);

const modernMcpNodeHandler = toNodeHandler(modernMcpHandler, {
  maxRequestBodySize: MAX_MCP_BODY_BYTES,
  onerror: (err) => {
    log.error({ err }, 'Unhandled error in modern MCP Node adapter');
  },
});

app.post('/mcp', async (req, res) => {
  mcpToolCalls.inc();
  const callStart = Date.now();
  res.on('finish', () => mcpToolDuration.observe((Date.now() - callStart) / 1000));

  const contentType = firstHeader(req.headers['content-type']);
  if (!isJsonContentType(contentType ?? null)) {
    res.status(415).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Unsupported Media Type: Content-Type must be application/json',
      },
      id: null,
    });
    return;
  }

  // Dual-era routing: serve 2026-07-28 modern requests (server/discover and
  // per-request _meta-enveloped calls) via createMcpHandler while preserving
  // the sessionful 2025-era Streamable HTTP path for legacy clients.
  const webReq = await toWebRequest(req, req.body, { maxRequestBodySize: MAX_MCP_BODY_BYTES });
  const legacyRequest = await isLegacyRequest(webReq, req.body, {
    maxRequestBodySize: MAX_MCP_BODY_BYTES,
  });
  if (!legacyRequest) {
    await modernMcpNodeHandler(req, res, req.body);
    return;
  }

  const sessionId = firstHeader(req.headers['mcp-session-id']);
  const entry: SessionEntry | undefined = sessionId ? sessions.get(sessionId) : undefined;

  // Per the Streamable HTTP spec, a session ID is only minted in response to
  // an `initialize` request that carries no `mcp-session-id` header. A
  // client that sends an unknown or expired session ID must get an explicit
  // error, not a silently-created replacement session under the same
  // header — the latter looks like success while actually discarding all of
  // that client's prior MCP state (subscriptions, elicitation, etc.).
  if (sessionId && !entry) {
    log.info(
      { sessionId, rpcMethod: extractRpcMethod(req.body), userAgent: req.headers['user-agent'] },
      'Rejected request with unknown or expired mcp-session-id',
    );
    res.status(404).json({
      jsonrpc: '2.0',
      error: {
        code: -32001,
        message: 'Session not found or expired. Re-initialize the MCP session (omit mcp-session-id).',
      },
      id: extractRpcId(req.body),
    });
    return;
  }

  if (!entry) {
    // Reject non-initialize requests without a session ID BEFORE allocating
    // a server/transport/timer so invalid probes never leak sessions.
    if (!isInitializeBody(req.body)) {
      log.info(
        { rpcMethod: extractRpcMethod(req.body), userAgent: req.headers['user-agent'] },
        'Rejected non-initialize POST /mcp without mcp-session-id',
      );
      res.status(400).json({
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message:
            'Bad Request: Server not initialized. Send a JSON-RPC initialize request without mcp-session-id first.',
        },
        id: extractRpcId(req.body),
      });
      return;
    }

    const newId = randomUUID();
    const creds = await resolveHttpCredentials({
      licenseKey: firstHeader(req.headers['x-license-key']),
      authorization: firstHeader(req.headers['authorization']),
      xApiKey: firstHeader(req.headers['x-api-key']),
      // Keyed by MCP session ID rather than req.ip: when this server runs as a
      // hosted Claude directory connector, Claude's backend proxies every
      // end user's request through a shared egress IP, which would otherwise
      // collapse every anonymous user (including reviewers) into a single
      // Free-tier quota bucket keyed on that one IP.
      fallbackClientId: 'session:' + newId,
    });
    const activeTier = creds.activeTier;
    const clientId = creds.clientId;
    let sessionRegistered = false;
    let sessionEntry: SessionEntry | undefined;

    const transport = new NodeStreamableHTTPServerTransport({
      sessionIdGenerator: () => newId,
      keepAliveMs: getSseKeepaliveMs(),
      onsessioninitialized: (sid) => {
        evictOldestSessionIfNeeded();
        const timer = setTimeout(() => {
          disposeSession(sid, 'timeout');
        }, SESSION_TIMEOUT_MS);
        timer.unref?.();
        sessionEntry = {
          transport,
          mcpServer,
          lastActivity: Date.now(),
          timer,
          tier: activeTier,
        };
        sessions.set(sid, sessionEntry);
        sessionRegistered = true;
        log.info({ sessionId: sid, tier: activeTier, clientId }, 'New MCP session created');
      },
    });

    const mcpServer = createServer({
      activeTierOverride: activeTier,
      clientId,
      transportMode: 'http',
      initialLicenseErrorReason: activeTier === 'free' ? creds.licenseErrorReason : undefined,
      getDynamicTier: () => sessionEntry?.tier ?? activeTier,
      onTierUpgrade: (upgradedTier) => {
        if (sessionEntry && TIER_RANK[upgradedTier] > TIER_RANK[sessionEntry.tier]) {
          sessionEntry.tier = upgradedTier;
        }
      },
    });
    await mcpServer.connect(transport);

    transport.onclose = () => {
      if (sessionEntry) clearTimeout(sessionEntry.timer);
      sessions.delete(newId);
      if (sessionRegistered) {
        log.info({ sessionId: newId }, 'Session closed by client');
      }
    };

    try {
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      if (sessionEntry) clearTimeout(sessionEntry.timer);
      sessions.delete(newId);
      transport.close().catch(() => {});
      mcpServer.close().catch(() => {});
      log.error({ err, sessionId: newId }, 'Unhandled error during MCP initialize request');
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal server error' },
          id: extractRpcId(req.body),
        });
      }
      return;
    }

    if (!sessionRegistered) {
      transport.close().catch(() => {});
      mcpServer.close().catch(() => {});
    }
    return;
  }

  const reqLicenseKey = firstHeader(req.headers['x-license-key']);
  if (reqLicenseKey) {
    const creds = await resolveHttpCredentials({
      licenseKey: reqLicenseKey,
      fallbackClientId: 'session:' + sessionId!,
    });
    if (TIER_RANK[creds.licenseTier] > TIER_RANK[entry.tier]) {
      entry.tier = creds.licenseTier;
    }
  }
  touchSession(sessionId!);

  try {
    await entry.transport.handleRequest(req, res, req.body);
  } catch (err) {
    log.error({ err, sessionId, rpcMethod: extractRpcMethod(req.body) }, 'Unhandled error during MCP request');
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal server error' },
        id: extractRpcId(req.body),
      });
    }
  }
});

app.get('/mcp', async (req, res) => {
  const headerSessionId = firstHeader(req.headers['mcp-session-id']);
  const sessionId =
    headerSessionId ||
    (req.query['mcp-session-id'] as string | undefined) ||
    (req.query.sessionId as string | undefined);
  const entry = sessionId ? sessions.get(sessionId) : undefined;
  if (!sessionId || !entry) {
    res.status(400).json({ error: 'Missing or invalid session ID' });
    return;
  }
  // Only inject header when sessionId arrived via query string to avoid duplicating headers
  if (!headerSessionId) {
    req.headers['mcp-session-id'] = sessionId;
    req.rawHeaders.push('mcp-session-id', sessionId);
  }

  touchSession(sessionId);

  const maxDurationMs = getSseMaxDurationMs();
  let rolloverTimer: NodeJS.Timeout | undefined;
  let fallbackEndTimer: NodeJS.Timeout | undefined;

  const cleanupTimers = (): void => {
    if (rolloverTimer) {
      clearTimeout(rolloverTimer);
      rolloverTimer = undefined;
    }
    if (fallbackEndTimer) {
      clearTimeout(fallbackEndTimer);
      fallbackEndTimer = undefined;
    }
  };

  // SSE keepalive comments (`: keepalive\n\n`) are emitted through the transport's
  // serialized ReadableStream via `keepAliveMs`. This rollover timer cleanly closes
  // the standalone SSE stream before Cloud Run's 300s proxy timeout without
  // disposing the session in `sessions`.
  rolloverTimer = setTimeout(() => {
    rolloverTimer = undefined;
    if (
      res.headersSent &&
      !res.writableEnded &&
      !res.destroyed &&
      String(res.getHeader('content-type') ?? '').includes('text/event-stream')
    ) {
      log.info(
        { sessionId, maxDurationMs },
        'Gracefully rolling over GET /mcp SSE stream before proxy timeout',
      );
      try {
        entry.transport.closeStandaloneSSEStream();
      } catch {
        // Fallback timer below guarantees response termination
      }
      fallbackEndTimer = setTimeout(() => {
        fallbackEndTimer = undefined;
        if (!res.writableEnded && !res.destroyed) {
          res.end();
        }
      }, 1000);
      fallbackEndTimer.unref?.();
    }
  }, maxDurationMs);
  rolloverTimer.unref?.();

  res.on('close', cleanupTimers);
  res.on('finish', cleanupTimers);

  try {
    await entry.transport.handleRequest(req, res);
  } catch (err) {
    cleanupTimers();
    log.error({ err, sessionId }, 'Unhandled error during GET /mcp SSE request');
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

app.delete('/mcp', async (req, res) => {
  const sessionId = req.headers['mcp-session-id'] as string | undefined;
  const entry = sessionId ? sessions.get(sessionId) : undefined;
  if (sessionId && entry) {
    clearTimeout(entry.timer);
    try {
      await entry.transport.handleRequest(req, res);
    } catch (err) {
      log.error({ err, sessionId }, 'Unhandled error during DELETE /mcp');
      if (!res.headersSent) {
        res.status(500).json({ error: 'Internal server error' });
      }
    } finally {
      sessions.delete(sessionId);
      entry.mcpServer.close().catch(() => {});
      log.info({ sessionId }, 'Session deleted via DELETE /mcp');
    }
  } else {
    res.status(404).json({ error: 'Session not found' });
  }
});

// ── Health check ───────────────────────────────────────────────────────────

app.get('/health', (_req, res) => {
  mcpActiveSessions.set(sessions.size);
  res.json({
    status: 'ok',
    version: '8.2.0',
    sessions: sessions.size,
    uptime_s: Math.round(process.uptime()),
  });
});

// ── Prometheus metrics ─────────────────────────────────────────────────────
// Always requires a key (independent of the general API_KEY gate above, which
// is skipped entirely when API_KEY is unset for authless public deployments).
// Returns 404 rather than 401 when no key is configured, so the endpoint's
// existence isn't advertised on fully public instances.

const METRICS_KEY = process.env.METRICS_KEY ?? API_KEY;

app.get('/metrics', async (req: Request, res: Response) => {
  if (!METRICS_KEY) {
    res.status(404).end();
    return;
  }
  const xApi = req.headers['x-api-key'];
  const auth = req.headers['authorization'];
  const bearer = typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7) : undefined;
  if (xApi !== METRICS_KEY && bearer !== METRICS_KEY) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  try {
    mcpActiveSessions.set(sessions.size);
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  } catch (err) {
    res.status(500).end(String(err));
  }
});

// ── Terminal JSON error middleware (never emit Express HTML stack traces) ──
app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return;
  if (err instanceof URIError) {
    log.warn({ path: req.path, method: req.method, message: err.message }, 'Malformed URI parameter');
    res.status(400).json({ error: 'Bad Request: Malformed URL parameter' });
    return;
  }
  if (isClientError(err)) {
    const status =
      typeof (err as { statusCode?: unknown }).statusCode === 'number'
        ? (err as { statusCode: number }).statusCode
        : 400;
    const message = formatErrorMessage(err);
    res.status(status).json(
      req.path === '/mcp'
        ? { jsonrpc: '2.0', error: { code: -32602, message }, id: null }
        : { error: message },
    );
    return;
  }
  const statusObj = err as { status?: number; statusCode?: number; message?: string } | null;
  const status =
    typeof statusObj?.status === 'number' && statusObj.status >= 400 && statusObj.status < 500
      ? statusObj.status
      : typeof statusObj?.statusCode === 'number' &&
          statusObj.statusCode >= 400 &&
          statusObj.statusCode < 500
        ? statusObj.statusCode
        : 500;
  if (status >= 500) {
    log.error({ err, path: req.path, method: req.method }, 'Unhandled HTTP server error');
  } else {
    log.warn({ path: req.path, method: req.method, status }, 'HTTP client error');
  }
  res.status(status).json(
    req.path === '/mcp'
      ? {
          jsonrpc: '2.0',
          error: {
            code: status >= 500 ? -32603 : -32000,
            message: status >= 500 ? 'Internal server error' : (statusObj?.message ?? 'Bad Request'),
          },
          id: null,
        }
      : {
          error: status >= 500 ? 'Internal server error' : (statusObj?.message ?? 'Bad Request'),
        },
  );
});

// ── Graceful shutdown ──────────────────────────────────────────────────────

function gracefulShutdown(signal: string): void {
  log.info({ signal }, 'Shutdown signal received — closing sessions');
  closeAllSessions();
  modernMcpHandler.close().catch(() => {});
  process.exit(0);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// ── Start server ───────────────────────────────────────────────────────────

let httpServer: ReturnType<typeof app.listen> | null = null;
if (process.env.NODE_ENV !== 'test') {
  httpServer = app.listen(PORT, HOST, () => {
    log.info(
      { host: HOST, port: PORT, authEnabled: !!API_KEY },
      'Japan Real Estate Intel MCP (HTTP) started',
    );
  });
}

export { app, httpServer, sessions };
