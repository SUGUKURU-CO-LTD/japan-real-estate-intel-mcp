/**
 * Targeted tests for Round 2 improvements:
 * 1. Dual-era MCP 2026-07-28 (server/discover + stateless _meta-enveloped calls) alongside 2025 sessions
 * 2. GET /mcp SSE periodic keepalive + graceful max-duration rollover without session disposal
 * 3. Session-keyed rate limiting (independent buckets per mcp-session-id + IP fallback)
 * 4. Discovery endpoints (/llms.txt, /.well-known/mcp/server-card.json, /mcp/server-card)
 * 5. tools/list byte budget (< 50 KB) + bilingual & inputSchema completeness
 * 6. Residual analysis & UI fixes (generate_area_report comparables, leveraged_cashflow balloon warning,
 *    compare_prefectures cross-prefecture fallback, assess_property_risk resolved prefecture/city,
 *    bilingual dashboard HTML metadata)
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import crypto from 'node:crypto';
import http from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import type { Express } from 'express';
import { Client, InMemoryTransport, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createServer } from '../src/server.js';
import { openSqliteDatabase } from '../src/db/sqlite.js';
import { closeDb as closeUsageDb } from '../src/usage-store.js';
import * as pdfExport from '../src/export/pdf.js';
import { generateAreaReport } from '../src/tools/generate_area_report.js';
import { simulateLeveragedCashflow } from '../src/analysis/leveraged_cashflow.js';
import { comparePrefectures } from '../src/tools/compare_prefectures.js';
import { assessPropertyRisk } from '../src/tools/assess_property_risk.js';
import {
  AssessRiskInput,
  AssessRiskOutput,
  ComparePrefecturesInput,
  GenerateReportInput,
  LeveragedCashflowInput,
} from '../src/schemas.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

// Test ECDSA P-256 private key matching NODE_ENV=test PUBLIC_KEY_PEM in src/auth/license.ts
const TEST_PRIVATE_KEY_PEM = `-----BEGIN PRIVATE KEY-----
MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgJGy05cAJ1bjGMEwc
76HU6OSVBqvk9jlnbShfEUOcRM2hRANCAARRItk8yd8WZgTF91Bo2qyDk3dN0uYc
MhgF6ltJmHDv7HNDWzDFhu6hbcePy3SqLi3PjYmqxtVLEZvcbmSxgx8A
-----END PRIVATE KEY-----`;

function signTestLicenseKey(clientName: string, tier: string, expiresAt: string): string {
  const signer = crypto.createSign('SHA256');
  signer.update(`${clientName}:${tier}:${expiresAt}`);
  const signature = signer.sign(TEST_PRIVATE_KEY_PEM, 'hex');
  return Buffer.from(JSON.stringify({ clientName, tier, expiresAt, signature })).toString('base64');
}

const MODERN_META = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {},
  'io.modelcontextprotocol/clientInfo': { name: 'modern-test-client', version: '1.0.0' },
};

function parseMcpBody(text: string): Record<string, unknown> {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed) as Record<string, unknown>;
  }
  const dataLines = trimmed
    .split(/\r?\n/)
    .filter((l) => l.startsWith('data:'))
    .map((l) => l.slice(5).trim())
    .filter((d) => d.startsWith('{'));
  if (dataLines.length === 0) {
    throw new Error(`Unable to parse MCP response body: ${trimmed.slice(0, 200)}`);
  }
  return JSON.parse(dataLines[dataLines.length - 1]!) as Record<string, unknown>;
}

describe('HTTP Dual-Era MCP 2026-07-28, SSE Rollover, Session Rate Limit & Discovery', () => {
  let app: Express;
  let sessions: Map<string, unknown>;
  let liveServer: http.Server;
  let livePort: number;
  let tmpUsageDir: string;
  let prevUsageDbPath: string | undefined;

  beforeAll(async () => {
    delete process.env.API_KEY;
    prevUsageDbPath = process.env.USAGE_DB_PATH;
    tmpUsageDir = mkdtempSync(join(tmpdir(), 'modern-http-usage-'));
    process.env.USAGE_DB_PATH = join(tmpUsageDir, 'usage.sqlite');
    closeUsageDb();
    const mod = await import('../src/http.js');
    if (mod.httpServer) {
      mod.httpServer.close();
    }
    app = mod.app;
    sessions = mod.sessions;
    await new Promise<void>((resolve) => {
      liveServer = app.listen(0, '127.0.0.1', () => {
        const addr = liveServer.address();
        livePort = typeof addr === 'object' && addr ? addr.port : 3100;
        resolve();
      });
    });
  }, 30000);

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      liveServer.close(() => resolve());
    });
    closeUsageDb();
    if (prevUsageDbPath === undefined) delete process.env.USAGE_DB_PATH;
    else process.env.USAGE_DB_PATH = prevUsageDbPath;
    rmSync(tmpUsageDir, { recursive: true, force: true });
  });

  it('serves 2026-07-28 server/discover, stateless tools/list, prompts/list, resources/list, and tools/call with 200 OK', async () => {
    const sessionsBefore = sessions.size;

    const discoverRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('Origin', 'https://claude.ai')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .set('MCP-Protocol-Version', '2026-07-28')
      .set('Mcp-Method', 'server/discover')
      .send({
        jsonrpc: '2.0',
        id: 1,
        method: 'server/discover',
        params: { _meta: MODERN_META },
      });

    expect(discoverRes.status).toBe(200);
    expect(discoverRes.headers['access-control-allow-origin']).toBe('*');
    const discoverRpc = parseMcpBody(discoverRes.text);
    const discoverResult = discoverRpc.result as {
      supportedVersions?: string[];
      capabilities?: Record<string, unknown>;
    };
    expect(discoverResult.supportedVersions).toContain('2026-07-28');
    expect(discoverResult.capabilities?.tools).toBeDefined();
    expect(sessions.size).toBe(sessionsBefore);

    const listRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('MCP-Protocol-Version', '2026-07-28')
      .set('Mcp-Method', 'tools/list')
      .send({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: { _meta: MODERN_META },
      });
    expect(listRes.status).toBe(200);
    const listRpc = parseMcpBody(listRes.text);
    const tools = (listRpc.result as { tools: Array<{ name: string }> }).tools;
    expect(tools).toHaveLength(16);

    const promptsRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('MCP-Protocol-Version', '2026-07-28')
      .set('Mcp-Method', 'prompts/list')
      .send({
        jsonrpc: '2.0',
        id: 3,
        method: 'prompts/list',
        params: { _meta: MODERN_META },
      });
    expect(promptsRes.status).toBe(200);
    const promptsRpc = parseMcpBody(promptsRes.text);
    expect((promptsRpc.result as { prompts: unknown[] }).prompts).toHaveLength(6);

    const resourcesRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('MCP-Protocol-Version', '2026-07-28')
      .set('Mcp-Method', 'resources/list')
      .send({
        jsonrpc: '2.0',
        id: 4,
        method: 'resources/list',
        params: { _meta: MODERN_META },
      });
    expect(resourcesRes.status).toBe(200);

    const callRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('MCP-Protocol-Version', '2026-07-28')
      .set('Mcp-Method', 'tools/call')
      .set('Mcp-Name', 'analyze_area')
      .send({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'analyze_area',
          arguments: { prefecture: 'Tokyo', area: 'Shinjuku' },
          _meta: MODERN_META,
        },
      });
    expect(callRes.status).toBe(200);
    const callRpc = parseMcpBody(callRes.text);
    const callResult = callRpc.result as {
      isError?: boolean;
      structuredContent?: { prefecture?: string; area?: string; compositeScore?: number };
    };
    expect(callResult.isError).not.toBe(true);
    expect(callResult.structuredContent?.prefecture).toBe('東京都');
    expect(callResult.structuredContent?.area).toBe('新宿区');
    expect(typeof callResult.structuredContent?.compositeScore).toBe('number');

    // Modern anonymous stateless Free calls must NOT leak ephemeral UUID rows into SQLite
    const dbCheck = openSqliteDatabase(process.env.USAGE_DB_PATH!);
    const tables = dbCheck
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='client_usage'")
      .all();
    const leakedRows =
      tables.length > 0
        ? (dbCheck.prepare('SELECT client_id FROM client_usage').all() as Array<{ client_id: string }>)
        : [];
    dbCheck.close();
    expect(leakedRows.filter((r) => r.client_id.startsWith('modern:'))).toHaveLength(0);

    // Modern request without key gates PDF export; real ECDSA-signed Pro key unlocks PDF resource_link
    const gatedPdfRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('MCP-Protocol-Version', '2026-07-28')
      .set('Mcp-Method', 'tools/call')
      .set('Mcp-Name', 'generate_area_report')
      .send({
        jsonrpc: '2.0',
        id: 60,
        method: 'tools/call',
        params: {
          name: 'generate_area_report',
          arguments: { prefecture: 'Tokyo', area: 'Shinjuku', purpose: 'investment', format: 'pdf' },
          _meta: MODERN_META,
        },
      });
    expect(gatedPdfRes.status).toBe(200);
    expect((parseMcpBody(gatedPdfRes.text).result as { isError?: boolean }).isError).toBe(true);

    const signedProKey = signTestLicenseKey(
      'Modern E2E Pro Client',
      'pro',
      new Date(Date.now() + 86_400_000).toISOString(),
    );
    const proCallRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('X-License-Key', signedProKey)
      .set('MCP-Protocol-Version', '2026-07-28')
      .set('Mcp-Method', 'tools/call')
      .set('Mcp-Name', 'generate_area_report')
      .send({
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'generate_area_report',
          arguments: { prefecture: 'Tokyo', area: 'Shinjuku', purpose: 'investment', format: 'pdf' },
          _meta: MODERN_META,
        },
      });
    expect(proCallRes.status).toBe(200);
    const proRpc = parseMcpBody(proCallRes.text);
    const proResult = proRpc.result as { isError?: boolean; content?: Array<{ type: string; mimeType?: string }> };
    expect(proResult.isError).not.toBe(true);
    expect(proResult.content?.some((c) => c.type === 'resource_link' && c.mimeType === 'application/pdf')).toBe(
      true,
    );
    expect(sessions.size).toBe(sessionsBefore);
  });

  it('negotiates 2026-07-28 end-to-end with official @modelcontextprotocol/client StreamableHTTPClientTransport and rejects untrusted client-id SQLite injection', async () => {
    const sessionsBefore = sessions.size;
    const mcpUrl = new URL(`http://127.0.0.1:${livePort}/mcp`);

    // 1. Official MCP SDK client auto-negotiation selects 2026-07-28 stateless mode
    const client = new Client(
      { name: 'official-sdk-e2e', version: '1.0.0' },
      { versionNegotiation: { mode: 'auto' } },
    );
    const transport = new StreamableHTTPClientTransport(mcpUrl, {
      requestInit: {
        headers: {
          'X-Mcp-Client-Id': 'untrusted-client-id-should-not-persist',
        },
      },
    });
    await client.connect(transport);
    try {
      expect(transport.protocolVersion).toBe('2026-07-28');
      expect(transport.sessionId).toBeUndefined();
      expect(sessions.size).toBe(sessionsBefore);

      const listed = await client.listTools();
      expect(listed.tools).toHaveLength(16);

      const areaRes = await client.callTool({
        name: 'analyze_area',
        arguments: { prefecture: 'Tokyo', area: 'Shinjuku' },
      });
      expect(areaRes.isError).not.toBe(true);
      expect((areaRes.structuredContent as { area?: string })?.area).toBe('新宿区');

      const pdfBlocked = await client.callTool({
        name: 'generate_area_report',
        arguments: { prefecture: 'Tokyo', area: 'Shinjuku', purpose: 'investment', format: 'pdf' },
      });
      expect(pdfBlocked.isError).toBe(true);
    } finally {
      await client.close();
    }

    // Untrusted X-Mcp-Client-Id must NOT create arbitrary rows in client_usage SQLite table
    const dbCheck = openSqliteDatabase(process.env.USAGE_DB_PATH!);
    const tables = dbCheck
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='client_usage'")
      .all();
    const persisted =
      tables.length > 0
        ? (dbCheck.prepare('SELECT client_id FROM client_usage').all() as Array<{ client_id: string }>)
        : [];
    dbCheck.close();
    expect(persisted.some((r) => r.client_id.includes('untrusted-client-id'))).toBe(false);

    // 2. Official MCP SDK client with ECDSA-signed X-License-Key unlocks Pro PDF on 2026-07-28
    const signedProKey = signTestLicenseKey(
      'Official SDK Pro Client',
      'pro',
      new Date(Date.now() + 86_400_000).toISOString(),
    );
    const proClient = new Client(
      { name: 'official-sdk-pro-e2e', version: '1.0.0' },
      { versionNegotiation: { mode: 'auto' } },
    );
    const proTransport = new StreamableHTTPClientTransport(mcpUrl, {
      requestInit: { headers: { 'X-License-Key': signedProKey } },
    });
    await proClient.connect(proTransport);
    try {
      expect(proTransport.protocolVersion).toBe('2026-07-28');
      const pdfUnlocked = await proClient.callTool({
        name: 'generate_area_report',
        arguments: { prefecture: 'Tokyo', area: 'Shinjuku', purpose: 'investment', format: 'pdf' },
      });
      expect(pdfUnlocked.isError).not.toBe(true);
      expect(
        (pdfUnlocked.content as Array<{ type: string; mimeType?: string }>).some(
          (c) => c.type === 'resource_link' && c.mimeType === 'application/pdf',
        ),
      ).toBe(true);
    } finally {
      await proClient.close();
    }
    expect(sessions.size).toBe(sessionsBefore);
  });

  it('returns 415 Unsupported Media Type for non-JSON POST /mcp and exposes SEP-2243 headers in CORS', async () => {
    const corsRes = await request(app)
      .options('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('Origin', 'https://claude.ai');
    expect(corsRes.status).toBe(204);
    const allowHeaders = String(corsRes.headers['access-control-allow-headers'] ?? '').toLowerCase();
    expect(allowHeaders).toContain('mcp-protocol-version');
    expect(allowHeaders).toContain('mcp-method');
    expect(allowHeaders).toContain('mcp-name');

    const badCt = await request(app)
      .post('/mcp')
      .set('Host', 'localhost')
      .set('Content-Type', 'text/plain')
      .send('hello');
    expect(badCt.status).toBe(415);
    expect(badCt.body.jsonrpc).toBe('2.0');
  });

  it('sends SSE keepalive and gracefully rolls over GET /mcp before proxy timeout without deleting the session', async () => {
    const prevMax = process.env.SSE_MAX_DURATION_MS;
    const prevKeepalive = process.env.SSE_KEEPALIVE_MS;
    process.env.SSE_KEEPALIVE_MS = '40';
    process.env.SSE_MAX_DURATION_MS = '180';

    try {
      const initRes = await request(app)
        .post('/mcp')
        .set('Host', 'localhost')
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json, text/event-stream')
        .send({
          jsonrpc: '2.0',
          method: 'initialize',
          id: 1,
          params: {
            protocolVersion: '2025-03-26',
            clientInfo: { name: 'sse-rollover-test', version: '1.0.0' },
            capabilities: {},
          },
        });
      expect(initRes.status).toBe(200);
      const sid = initRes.headers['mcp-session-id'] as string;
      expect(sid).toBeTruthy();
      expect(sessions.has(sid)).toBe(true);

      let secondGetStatus = 0;
      const sseResult = await new Promise<{ statusCode: number; body: string }>((resolve, reject) => {
        const req = http.get(
          `http://127.0.0.1:${livePort}/mcp`,
          {
            headers: {
              Host: 'localhost',
              Accept: 'text/event-stream',
              'mcp-session-id': sid,
            },
          },
          (res) => {
            let chunks = '';
            res.setEncoding('utf8');
            res.on('data', (chunk: string) => {
              chunks += chunk;
            });
            res.on('end', () => {
              resolve({ statusCode: res.statusCode ?? 0, body: chunks });
            });
            // A concurrent 2nd GET /mcp on the same session must return 409 without interrupting stream #1
            void request(app)
              .get('/mcp')
              .set('Host', 'localhost')
              .set('Accept', 'text/event-stream')
              .set('mcp-session-id', sid)
              .then((r) => {
                secondGetStatus = r.status;
              });
          },
        );
        req.on('error', reject);
      });

      expect(sseResult.statusCode).toBe(200);
      expect(secondGetStatus).toBe(409);
      expect(sseResult.body).toContain(': keepalive');

      // Session MUST remain alive after graceful SSE rollover
      expect(sessions.has(sid)).toBe(true);

      // Subsequent POST /mcp on the same session continues to succeed
      const postAfter = await request(app)
        .post('/mcp')
        .set('Host', 'localhost')
        .set('mcp-session-id', sid)
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json, text/event-stream')
        .send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
      expect(postAfter.status).toBe(200);

      // Reconnecting GET /mcp immediately after rollover succeeds (not 409 Conflict)
      const reconnectResult = await new Promise<{ statusCode: number }>((resolve, reject) => {
        const req = http.get(
          `http://127.0.0.1:${livePort}/mcp`,
          {
            headers: {
              Host: 'localhost',
              Accept: 'text/event-stream',
              'mcp-session-id': sid,
            },
          },
          (res) => {
            res.resume();
            res.on('end', () => resolve({ statusCode: res.statusCode ?? 0 }));
          },
        );
        req.on('error', reject);
      });
      expect(reconnectResult.statusCode).toBe(200);

      await request(app).delete('/mcp').set('Host', 'localhost').set('mcp-session-id', sid);
    } finally {
      if (prevMax === undefined) delete process.env.SSE_MAX_DURATION_MS;
      else process.env.SSE_MAX_DURATION_MS = prevMax;
      if (prevKeepalive === undefined) delete process.env.SSE_KEEPALIVE_MS;
      else process.env.SSE_KEEPALIVE_MS = prevKeepalive;
    }
  });

  it('keys rate limiting per verified active mcp-session-id while preventing spoofed-header bypass', async () => {
    const mkInit = (id: number) =>
      request(app)
        .post('/mcp')
        .set('Host', 'localhost')
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json, text/event-stream')
        .send({
          jsonrpc: '2.0',
          method: 'initialize',
          id,
          params: {
            protocolVersion: '2025-03-26',
            clientInfo: { name: `rl-active-${id}`, version: '1.0.0' },
            capabilities: {},
          },
        });

    const initA = await mkInit(101);
    const initB = await mkInit(102);
    const sidA = initA.headers['mcp-session-id'] as string;
    const sidB = initB.headers['mcp-session-id'] as string;
    expect(sidA).toBeTruthy();
    expect(sidB).toBeTruthy();

    try {
      const rA1 = await request(app)
        .post('/mcp')
        .set('Host', 'localhost')
        .set('mcp-session-id', sidA)
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json, text/event-stream')
        .send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
      const rA2 = await request(app)
        .post('/mcp')
        .set('Host', 'localhost')
        .set('mcp-session-id', sidA)
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json, text/event-stream')
        .send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
      const rB1 = await request(app)
        .post('/mcp')
        .set('Host', 'localhost')
        .set('mcp-session-id', sidB)
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json, text/event-stream')
        .send({ jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} });

      const remA1 = Number(rA1.headers['ratelimit-remaining']);
      const remA2 = Number(rA2.headers['ratelimit-remaining']);
      const remB1 = Number(rB1.headers['ratelimit-remaining']);

      expect(Number.isFinite(remA1)).toBe(true);
      expect(remA2).toBe(remA1 - 1);
      expect(remB1).toBe(remA1);

      // Spoofed/unknown mcp-session-id values must fall back to the shared IP bucket
      // so rotating random session IDs cannot bypass IP rate limiting.
      const fake1 = await request(app)
        .post('/mcp')
        .set('Host', 'localhost')
        .set('mcp-session-id', 'spoofed-a-' + Date.now())
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json, text/event-stream')
        .send({ jsonrpc: '2.0', id: 4, method: 'tools/list', params: {} });
      const fake2 = await request(app)
        .post('/mcp')
        .set('Host', 'localhost')
        .set('mcp-session-id', 'spoofed-b-' + Date.now())
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json, text/event-stream')
        .send({ jsonrpc: '2.0', id: 5, method: 'tools/list', params: {} });
      expect(fake1.status).toBe(404);
      expect(fake2.status).toBe(404);
      expect(Number(fake2.headers['ratelimit-remaining'])).toBe(
        Number(fake1.headers['ratelimit-remaining']) - 1,
      );
    } finally {
      await request(app).delete('/mcp').set('Host', 'localhost').set('mcp-session-id', sidA);
      await request(app).delete('/mcp').set('Host', 'localhost').set('mcp-session-id', sidB);
    }
  });

  it('serves /llms.txt, /.well-known/mcp/server-card.json, and /mcp/server-card', async () => {
    const llms = await request(app).get('/llms.txt').set('Host', 'realestate-mcp.jp');
    expect(llms.status).toBe(200);
    expect(llms.headers['content-type']).toMatch(/text\/plain/);
    expect(llms.text).toContain('https://realestate-mcp.jp/mcp');
    expect(llms.text).toContain('analyze_area');
    expect(llms.text).toContain('simulate_leveraged_cashflow');
    expect(llms.text).toContain('東京都');

    const wellKnownCard = await request(app)
      .get('/.well-known/mcp/server-card.json')
      .set('Host', 'realestate-mcp.jp');
    expect(wellKnownCard.status).toBe(200);
    expect(wellKnownCard.headers['content-type']).toMatch(/application\/json/);
    expect(wellKnownCard.headers['access-control-allow-origin']).toBe('*');

    const aliasCard = await request(app).get('/mcp/server-card').set('Host', 'realestate-mcp.jp');
    expect(aliasCard.status).toBe(200);
    expect(aliasCard.body).toEqual(wellKnownCard.body);

    // /mcp/server-card must match /.well-known/mcp/server-card.json CORS behavior even on localhost
    const localCardWithOrigin = await request(app)
      .get('/mcp/server-card')
      .set('Host', 'localhost')
      .set('Origin', 'https://directory.example');
    expect(localCardWithOrigin.status).toBe(200);
    expect(localCardWithOrigin.headers['access-control-allow-origin']).toBe('*');

    // Production Dockerfile must bundle server.json so server-card tools stay aligned in Cloud Run
    const dockerfile = readFileSync(join(ROOT, 'Dockerfile'), 'utf-8');
    expect(dockerfile).toContain('COPY --from=builder /app/server.json ./server.json');

    const serverJson = JSON.parse(readFileSync(join(ROOT, 'server.json'), 'utf-8')) as {
      name: string;
      version: string;
      _meta: Record<string, { tools: string[] }>;
    };
    expect(wellKnownCard.body.name).toBe(serverJson.name);
    expect(wellKnownCard.body.version).toBe(serverJson.version);
    expect(wellKnownCard.body.authentication?.type).toBe('none');
    expect(wellKnownCard.body.authentication?.required).toBe(false);
    expect(wellKnownCard.body.transport?.endpoint).toBe('https://realestate-mcp.jp/mcp');
    expect(wellKnownCard.body.transport?.protocolVersions).toContain('2026-07-28');
    expect(wellKnownCard.body.capabilities?.completions).toEqual({});
    expect(wellKnownCard.body.tools).toEqual(
      serverJson._meta['io.modelcontextprotocol.registry/publisher-provided'].tools,
    );
  });
});

describe('tools/list byte budget (< 50 KB) & residual analysis/UI fixes', () => {
  it('keeps tools/list serialized payload under 50 KB while preserving bilingual descriptions and full input descriptions', async () => {
    const server = createServer('enterprise');
    const client = new Client({ name: 'budget-test', version: '1.0.0' });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(st), client.connect(ct)]);
    try {
      const listed = await client.listTools();
      const byteLength = Buffer.byteLength(JSON.stringify(listed), 'utf-8');
      expect(listed.tools).toHaveLength(16);
      expect(byteLength).toBeLessThanOrEqual(48_000);
      for (const tool of listed.tools) {
        expect(tool.description).toContain(' | ');
      }
    } finally {
      await client.close();
    }
  });

  it('generate_area_report uses filterByCity(resolvedArea) for comparables and resolvedArea in PDF title', async () => {
    const pdfSpy = vi.spyOn(pdfExport, 'markdownToPdfBase64');
    try {
      const shinjukuPdf = await generateAreaReport(
        GenerateReportInput.parse({
          prefecture: 'Tokyo',
          area: 'Shinjuku',
          purpose: 'investment',
          format: 'pdf',
          includeTransactionComparables: true,
        }),
      );
      expect(shinjukuPdf.pdfBase64).toBeTruthy();
      const pdfBuf = Buffer.from(shinjukuPdf.pdfBase64!, 'base64');
      expect(pdfBuf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(shinjukuPdf.markdownReport).toContain('新宿区');

      expect(pdfSpy).toHaveBeenCalledTimes(1);
      const [, shinjukuTitle, , shinjukuComparables] = pdfSpy.mock.calls[0]!;
      expect(shinjukuTitle).toBe('新宿区 不動産調査レポート');
      expect(shinjukuComparables?.length ?? 0).toBeGreaterThan(0);
      expect(shinjukuComparables?.every((c) => c.city === '新宿区')).toBe(true);

      // Collision guard: 堺市北区 must use resolved title and never pull Osaka City 北区 comparables
      const sakaiPdf = await generateAreaReport(
        GenerateReportInput.parse({
          prefecture: '大阪府',
          area: '堺市北区',
          purpose: 'investment',
          format: 'pdf',
          includeTransactionComparables: true,
        }),
      );
      expect(sakaiPdf.pdfBase64).toBeTruthy();
      expect(pdfSpy).toHaveBeenCalledTimes(2);
      const [, sakaiTitle, , sakaiComparables] = pdfSpy.mock.calls[1]!;
      expect(sakaiTitle).toBe('堺市北区 不動産調査レポート');
      expect(sakaiComparables?.some((c) => c.city === '大阪市北区' || c.city === '北区')).toBe(
        false,
      );
    } finally {
      pdfSpy.mockRestore();
    }
  });

  it('simulateLeveragedCashflow emits balloon repayment redFlag when interestOnlyYears >= termYears', async () => {
    const balloon = await simulateLeveragedCashflow(
      LeveragedCashflowInput.parse({
        prefecture: '東京都',
        city: '新宿区',
        askingPrice: 60_000_000,
        annualRent: 4_200_000,
        loan: {
          ltvPct: 75,
          interestRatePct: 2.0,
          termYears: 5,
          interestOnlyYears: 5,
        },
      }),
    );
    expect(balloon.redFlags.some((f) => f.includes('バルーン') || f.includes('一括返済'))).toBe(
      true,
    );
    expect(balloon.yearlyRows[0].principalPayment).toBe(0);

    // Zero-loan (all cash) deal should not emit a balloon loan warning
    const allCash = await simulateLeveragedCashflow(
      LeveragedCashflowInput.parse({
        prefecture: '東京都',
        city: '新宿区',
        askingPrice: 60_000_000,
        annualRent: 4_200_000,
        loan: {
          ltvPct: 0,
          interestRatePct: 2.0,
          termYears: 5,
          interestOnlyYears: 5,
        },
      }),
    );
    expect(allCash.redFlags.some((f) => f.includes('バルーン'))).toBe(false);
  });

  it('comparePrefectures falls back to defaultArea with explanatory note when explicit area does not match a prefecture', () => {
    const res = comparePrefectures(
      ComparePrefecturesInput.parse({
        prefectures: ['Tokyo', 'Osaka'],
        area: 'Shinjuku',
      }),
    );
    const tokyo = res.scores.find((s) => s.prefectureKey === 'tokyo');
    const osaka = res.scores.find((s) => s.prefectureKey === 'osaka');

    expect(tokyo?.area).toBe('新宿区');
    expect(tokyo?.metrics.price).toBeGreaterThan(1_000_000);
    expect(osaka?.area).toBe('大阪市北区');
    expect(osaka?.metrics.price).not.toBeNull();
    expect(osaka?.metrics.riskScore).not.toBeNull();
    expect(
      res.unsupportedNotes.some((n) => n.includes('大阪府') && n.includes('Shinjuku')),
    ).toBe(true);
  });

  it('assessPropertyRisk populates resolved prefecture and city on output (normal and fallback)', () => {
    const roppongi = assessPropertyRisk(
      AssessRiskInput.parse({ address: '東京都港区六本木' }),
    );
    const parsedRoppongi = AssessRiskOutput.parse(roppongi);
    expect(parsedRoppongi.prefecture).toBe('東京都');
    expect(parsedRoppongi.city).toBe('港区');

    const shinjuku = assessPropertyRisk(
      AssessRiskInput.parse({ prefecture: 'Tokyo', address: 'Shinjuku-ku' }),
    );
    expect(shinjuku.prefecture).toBe('東京都');
    expect(shinjuku.city).toBe('新宿区');

    const unknown = assessPropertyRisk(
      AssessRiskInput.parse({ prefecture: '東京都', address: '存在しない架空町999' }),
    );
    expect(unknown.prefecture).toBe('東京都');
    expect(unknown.city).toBeTruthy();
  });

  it('ui/dashboard.html includes bilingual EN + JA title, meta description, and OG metadata', () => {
    const html = readFileSync(join(ROOT, 'ui', 'dashboard.html'), 'utf-8');
    expect(html).toContain('<title>Japan Real Estate Intel');
    expect(html).toContain('日本不動産インテリジェンス</title>');
    expect(html).toMatch(/meta name="description"[^>]*Japan Real Estate Intel/i);
    expect(html).toMatch(/meta property="og:title"[^>]*Japan Real Estate Intel/i);
    expect(html).toMatch(/meta property="og:description"[^>]*10/i);
  });
});
