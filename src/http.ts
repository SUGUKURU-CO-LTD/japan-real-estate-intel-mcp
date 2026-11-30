#!/usr/bin/env node
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import { hostHeaderValidation, originValidation } from '@modelcontextprotocol/express';
import { createServer } from './server.js';
import { mcpFetch } from './tools/fetch.js';
import { moduleLogger } from './logger.js';
import { randomUUID } from 'node:crypto';
import { registerStripeWebhookRoutes } from './billing/stripe-webhook.js';
import { getLicenseBySessionId } from './billing/license-store.js';
import { getArtifact } from './artifacts.js';
import { collectDefaultMetrics, register, Counter, Histogram, Gauge } from 'prom-client';
import * as Sentry from '@sentry/node';
import type { Tier } from './tiers.js';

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
const RATE_LIMIT_ENABLED = process.env.RATE_LIMIT_ENABLED !== 'false';
const RATE_LIMIT_WINDOW_MS = parseInt(
  process.env.RATE_LIMIT_WINDOW_MS ?? String(15 * 60 * 1000),
  10,
);
const RATE_LIMIT_MAX = parseInt(process.env.RATE_LIMIT_MAX ?? '100', 10);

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

// Context-aware Origin check + CORS headers for browser-hosted MCP clients (Claude, ChatGPT, Inspector)
app.use('/mcp', (req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Accept, mcp-session-id, mcp-protocol-version, Last-Event-ID, X-License-Key, X-Api-Key, Authorization',
  );
  res.setHeader('Access-Control-Expose-Headers', 'mcp-session-id, mcp-protocol-version');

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

// Security headers: strict CSP for static UI pages, disabled for /mcp JSON
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.path === '/mcp') {
    helmet({ contentSecurityPolicy: false })(req, res, next);
  } else {
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: [
            "'self'",
            'data:',
            'https://tile.openstreetmap.org',
            'https://*.tile.openstreetmap.org',
            'https://cyberjapandata.gsi.go.jp',
          ],
          connectSrc: [
            "'self'",
            'https://tile.openstreetmap.org',
            'https://*.tile.openstreetmap.org',
            'https://cyberjapandata.gsi.go.jp',
          ],
          fontSrc: ["'self'"],
        },
      },
      frameguard: { action: 'sameorigin' },
    })(req, res, next);
  }
});

// Rate limiting (skip /health)
if (RATE_LIMIT_ENABLED) {
  const apiLimiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    max: RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.path === '/health',
    handler: (req, res) => {
      log.warn({ ip: req.ip, path: req.path }, 'Rate limit exceeded');
      res.status(429).json({ error: 'Too Many Requests' });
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

// ── Static UI assets (no auth required) ────────────────────────────────────
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

app.use(express.static(path.join(ROOT, 'ui'), { extensions: ['html'] }));
app.use('/assets', express.static(path.join(ROOT, 'assets')));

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

// Optional API key authentication (applied AFTER static files so dashboard is public)
function isPublicPath(p: string): boolean {
  if (p === '/health' || p === '/' || p === '/favicon.ico' || p === '/favicon.svg') return true;
  if (p === '/.well-known/openai-apps-challenge') return true;
  if (
    p.startsWith('/dashboard') ||
    p.startsWith('/icons/') ||
    p.startsWith('/assets/') ||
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
});

// ── Generated artifact downloads (reports/CSV/XLSX; src/artifacts.ts) ──────
// :id must be a bare UUID (enforced inside getArtifact) and :filename is only
// used for the Content-Disposition header — the ID alone resolves the file,
// so a mismatched/missing filename can't be used to read anything else.
app.get('/artifacts/:id/:filename', (req: Request, res: Response) => {
  const artifact = getArtifact(String(req.params.id));
  if (!artifact) {
    res.status(404).json({ error: 'Artifact not found or expired' });
    return;
  }
  res.set('Content-Type', artifact.metadata.mimeType);
  res.set('Content-Disposition', `attachment; filename="${artifact.metadata.filename}"`);
  res.send(artifact.data);
});

app.get('/r/:id', (req: Request, res: Response) => {
  const id = decodeURIComponent(String(req.params.id ?? ''));
  const result = mcpFetch({ id });
  if (result.title === 'Unknown' || result.title === 'Unknown tool') {
    res.status(404).json({ error: 'Resource not found', id });
    return;
  }
  res.json(result);
});

// ── Session management ─────────────────────────────────────────────────────

interface SessionEntry {
  transport: NodeStreamableHTTPServerTransport;
  lastActivity: number;
  timer: NodeJS.Timeout;
  tier: Tier;
}

const sessions = new Map<string, SessionEntry>();

function touchSession(id: string): void {
  const entry = sessions.get(id);
  if (!entry) return;
  entry.lastActivity = Date.now();
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    log.info({ sessionId: id }, 'Session timed out');
    sessions.delete(id);
  }, SESSION_TIMEOUT_MS);
}

function closeAllSessions(): void {
  for (const [id] of sessions) {
    const entry = sessions.get(id);
    if (entry) clearTimeout(entry.timer);
    sessions.delete(id);
  }
  log.info('All sessions closed');
}

// ── MCP endpoint ───────────────────────────────────────────────────────────

app.post('/mcp', async (req, res) => {
  mcpToolCalls.inc();
  const callStart = Date.now();
  res.on('finish', () => mcpToolDuration.observe((Date.now() - callStart) / 1000));
  
  // Extract real-time license key from HTTP headers
  const reqLicenseKey = req.headers['x-license-key'] as string | undefined;
  let clientTierOverride: Tier = 'free';

  if (reqLicenseKey) {
    const { verifyLicenseKeyOffline } = await import('./auth/license.js');
    // Pre-bypass demo keys — only in non-production environments
    if (process.env.NODE_ENV !== 'production') {
      if (reqLicenseKey === 'demo-pro-key' || reqLicenseKey === 'test-valid-pro-key') {
        clientTierOverride = 'pro';
      } else if (reqLicenseKey === 'demo-enterprise-key') {
        clientTierOverride = 'enterprise';
      }
    }
    if (clientTierOverride === 'free') {
      const verifyResult = verifyLicenseKeyOffline(reqLicenseKey);
      if (verifyResult.success) {
        clientTierOverride = verifyResult.tier;
        log.info({ client: verifyResult.clientName, tier: verifyResult.tier }, 'Dynamic HTTP session license verification succeeded');
      } else {
        log.warn({ reason: verifyResult.reason }, 'Dynamic HTTP session license verification rejected');
      }
    }
  }

  const sessionId = req.headers['mcp-session-id'] as string | undefined;
  let entry: SessionEntry | undefined = sessionId ? sessions.get(sessionId) : undefined;

  // Per the Streamable HTTP spec, a session ID is only minted in response to
  // an `initialize` request that carries no `mcp-session-id` header. A
  // client that sends an unknown or expired session ID must get an explicit
  // error, not a silently-created replacement session under the same
  // header — the latter looks like success while actually discarding all of
  // that client's prior MCP state (subscriptions, elicitation, etc.).
  if (sessionId && !entry) {
    res.status(404).json({
      jsonrpc: '2.0',
      error: {
        code: -32001,
        message: 'Session not found or expired. Re-initialize the MCP session (omit mcp-session-id).',
      },
      id: null,
    });
    return;
  }

  if (!entry) {
    const newId = randomUUID();
    const transport = new NodeStreamableHTTPServerTransport({
      sessionIdGenerator: () => newId,
    });
    const timer = setTimeout(() => {
      log.info({ sessionId: newId }, 'New session timed out');
      sessions.delete(newId);
    }, SESSION_TIMEOUT_MS);

    const auth = req.headers['authorization'];
    const bearer = typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7) : undefined;
    const xApi = req.headers['x-api-key'];
    let tier: Tier | undefined = undefined;
    let clientId: string | undefined = undefined;

    if (API_KEY && (bearer === API_KEY || xApi === API_KEY)) {
      tier = (process.env.DEFAULT_TIER as Tier) ?? 'pro';
      clientId = 'api_key_owner';
    }

    if (!clientId) {
      // Keyed by MCP session ID rather than req.ip: when this server runs as a
      // hosted Claude directory connector, Claude's backend proxies every
      // end user's request through a shared egress IP, which would otherwise
      // collapse every anonymous user (including reviewers) into a single
      // Free-tier quota bucket keyed on that one IP.
      clientId = 'session:' + newId;
    }

    const activeTier = reqLicenseKey ? clientTierOverride : (tier ?? 'free');
    const sessionEntry: SessionEntry = {
      transport,
      lastActivity: Date.now(),
      timer,
      tier: activeTier,
    };
    entry = sessionEntry;
    sessions.set(newId, entry);

    const mcpServer = createServer({
      activeTierOverride: activeTier,
      clientId,
      transportMode: 'http',
      getDynamicTier: () => sessionEntry.tier,
      onTierUpgrade: (upgradedTier) => {
        sessionEntry.tier = upgradedTier;
      },
    });
    await mcpServer.connect(transport);
    log.info({ sessionId: newId, tier: activeTier, clientId }, 'New MCP session created');

    transport.onclose = () => {
      clearTimeout(timer);
      sessions.delete(newId);
      log.info({ sessionId: newId }, 'Session closed by client');
    };
  } else {
    if (reqLicenseKey && clientTierOverride !== 'free') {
      entry.tier = clientTierOverride;
    }
    touchSession(sessionId!);
  }

  await entry.transport.handleRequest(req, res, req.body);
});

app.get('/mcp', async (req, res) => {
  const sessionId =
    (req.headers['mcp-session-id'] as string | undefined) ||
    (req.query['mcp-session-id'] as string | undefined) ||
    (req.query.sessionId as string | undefined);
  if (!sessionId || !sessions.has(sessionId)) {
    res.status(400).json({ error: 'Missing or invalid session ID' });
    return;
  }
  // Inject into headers and rawHeaders to satisfy the MCP SDK's Hono conversion
  req.headers['mcp-session-id'] = sessionId;
  req.rawHeaders.push('mcp-session-id', sessionId);

  touchSession(sessionId);
  await sessions.get(sessionId)!.transport.handleRequest(req, res);
});

app.delete('/mcp', async (req, res) => {
  const sessionId = req.headers['mcp-session-id'] as string | undefined;
  const entry = sessionId ? sessions.get(sessionId) : undefined;
  if (sessionId && entry) {
    clearTimeout(entry.timer);
    await entry.transport.handleRequest(req, res);
    sessions.delete(sessionId);
    log.info({ sessionId }, 'Session deleted via DELETE /mcp');
  } else {
    res.status(404).json({ error: 'Session not found' });
  }
});

// ── Health check ───────────────────────────────────────────────────────────

app.get('/health', (_req, res) => {
  mcpActiveSessions.set(sessions.size);
  res.json({
    status: 'ok',
    version: '8.1.2',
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

// ── Graceful shutdown ──────────────────────────────────────────────────────

function gracefulShutdown(signal: string): void {
  log.info({ signal }, 'Shutdown signal received — closing sessions');
  closeAllSessions();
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
