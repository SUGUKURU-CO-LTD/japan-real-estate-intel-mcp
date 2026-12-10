/**
 * Integration tests for the HTTP MCP server.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Express } from 'express';
import {
  PROTOCOL_VERSION_META_KEY,
  CLIENT_INFO_META_KEY,
  CLIENT_CAPABILITIES_META_KEY,
} from '@modelcontextprotocol/server';

let app: Express;
let sessions: Map<string, unknown>;

beforeAll(async () => {
  delete process.env.API_KEY;
  const mod = await import('../src/http.js');
  if (mod.httpServer) {
    mod.httpServer.close();
  }
  app = mod.app;
  sessions = mod.sessions;
}, 30000);

afterAll(() => {
  // httpServer already closed
});

describe('GET /health', () => {
  it('returns 200 with status ok', async () => {
    const res = await request(app).get('/health').set('Host', 'localhost');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(typeof res.body.version).toBe('string');
    expect(typeof res.body.sessions).toBe('number');
    expect(typeof res.body.uptime_s).toBe('number');
  });
});

describe('Host header validation (DNS rebinding protection)', () => {
  it('rejects untrusted Host headers', async () => {
    const res = await request(app).get('/health').set('Host', 'evil.attacker.example');
    expect(res.status).toBe(403);
  });
});

describe('POST /mcp', () => {
  it('responds to initialize request without server error', async () => {
    const res = await request(app)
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
          clientInfo: { name: 'test-client', version: '1.0.0' },
          capabilities: {},
        },
      });
    expect(res.status).toBeLessThan(500);
  });

  it('returns non-5xx for malformed JSON body', async () => {
    const res = await request(app)
      .post('/mcp')
      .set('Host', 'localhost')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send({ invalid: true });
    expect(res.status).toBeLessThan(500);
  });

  it('rejects an unknown/expired mcp-session-id instead of silently starting a new session', async () => {
    const res = await request(app)
      .post('/mcp')
      .set('Host', 'localhost')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .set('mcp-session-id', 'nonexistent-session-id')
      .send({
        jsonrpc: '2.0',
        method: 'tools/list',
        id: 1,
        params: {},
      });
    expect(res.status).toBe(404);
    expect(res.body.error).toBeDefined();
    expect(res.headers['mcp-session-id']).toBeUndefined();
  });
});

describe('GET /mcp without session', () => {
  it('returns 400 when no session ID is provided', async () => {
    const res = await request(app).get('/mcp').set('Host', 'localhost');
    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });

  it('returns 400 for unknown session ID', async () => {
    const res = await request(app)
      .get('/mcp')
      .set('Host', 'localhost')
      .set('mcp-session-id', 'nonexistent-session-id');
    expect(res.status).toBe(400);
  });
});

describe('DELETE /mcp without session', () => {
  it('returns 404 when session does not exist', async () => {
    const res = await request(app)
      .delete('/mcp')
      .set('Host', 'localhost')
      .set('mcp-session-id', 'nonexistent-id');
    expect(res.status).toBe(404);
  });
});

describe('Security headers', () => {
  it('response includes X-Content-Type-Options and X-Frame-Options from helmet', async () => {
    const res = await request(app).get('/health').set('Host', 'localhost');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBeDefined();
  });
});

describe('Static UI assets & removed legacy files', () => {
  it('GET / redirects to /dashboard.html', async () => {
    const res = await request(app).get('/').set('Host', 'localhost');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/dashboard.html');
  });

  it('GET /dashboard.html returns 200 (HTML)', async () => {
    const res = await request(app).get('/dashboard.html').set('Host', 'localhost');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/html/);
  });

  it('deleted PWA files (/sw.js, /manifest.webmanifest) return 404', async () => {
    const swRes = await request(app).get('/sw.js').set('Host', 'localhost');
    const manRes = await request(app).get('/manifest.webmanifest').set('Host', 'localhost');
    expect(swRes.status).toBe(404);
    expect(manRes.status).toBe(404);
  });
});

describe('GET /r/:id', () => {
  it('returns 200 JSON for valid area resource id', async () => {
    const id = encodeURIComponent('area:aichi:名古屋市中区');
    const res = await request(app).get(`/r/${id}`).set('Host', 'localhost');
    expect(res.status).toBe(200);
    expect(res.body.title).toContain('名古屋市中区');
    expect(res.body.text).toBeTruthy();
  });

  it('returns 404 for unknown resource id', async () => {
    const res = await request(app).get('/r/nonexistent-id').set('Host', 'localhost');
    expect(res.status).toBe(404);
  });
});

describe('GET /artifacts/:id/:filename', () => {
  let artifactTmpDir: string;
  let seededId: string;
  const seededFilename = 'test_report.csv';

  beforeAll(async () => {
    artifactTmpDir = mkdtempSync(join(tmpdir(), 'http-artifacts-test-'));
    process.env.ARTIFACT_DIR = join(artifactTmpDir, 'artifacts');
    process.env.ARTIFACT_DB_PATH = join(artifactTmpDir, 'artifacts.sqlite');
    const { saveArtifact } = await import('../src/artifacts.js');
    const meta = saveArtifact('col1,col2\n1,2\n', seededFilename, 'text/csv');
    seededId = meta.id;
  });

  afterAll(async () => {
    const { closeDb } = await import('../src/artifacts.js');
    closeDb();
    try {
      rmSync(artifactTmpDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    delete process.env.ARTIFACT_DIR;
    delete process.env.ARTIFACT_DB_PATH;
  });

  it('serves a stored artifact with Content-Disposition attachment header', async () => {
    const res = await request(app)
      .get(`/artifacts/${seededId}/${seededFilename}`)
      .set('Host', 'localhost');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.headers['content-disposition']).toContain(
      `attachment; filename="${seededFilename}"`,
    );
    expect(res.text).toContain('col1,col2');
  });

  it('returns 404 for unknown UUID or malformed ID', async () => {
    const r1 = await request(app)
      .get('/artifacts/00000000-0000-0000-0000-000000000000/x.txt')
      .set('Host', 'localhost');
    const r2 = await request(app).get('/artifacts/not-a-uuid/x.txt').set('Host', 'localhost');
    expect(r1.status).toBe(404);
    expect(r2.status).toBe(404);
  });
});

describe('Rate limiting', () => {
  it('rate limit headers are present on /mcp endpoint', async () => {
    const res = await request(app)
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
          clientInfo: { name: 'test', version: '1.0' },
          capabilities: {},
        },
      });
    expect(res.headers['ratelimit-limit'] ?? res.headers['x-ratelimit-limit']).toBeDefined();
  });

  it('/health returns 200', async () => {
    const res = await request(app).get('/health').set('Host', 'localhost');
    expect(res.status).toBe(200);
  });

  it('accepts www.realestate-mcp.jp Host header on /health', async () => {
    const res = await request(app).get('/health').set('Host', 'www.realestate-mcp.jp');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.version).toBe('8.2.0');
  });

  it('accepts Cloud Run .run.app Host header only when K_SERVICE is set', async () => {
    const blocked = await request(app)
      .get('/health')
      .set('Host', 'japan-real-estate-intel-mcp-test.a.run.app');
    expect(blocked.status).toBe(403);

    process.env.K_SERVICE = 'japan-real-estate-intel-mcp';
    try {
      const allowed = await request(app)
        .get('/health')
        .set('Host', 'japan-real-estate-intel-mcp-test.a.run.app');
      expect(allowed.status).toBe(200);
    } finally {
      delete process.env.K_SERVICE;
    }
  });
});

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

describe('Directory readiness: CORS, Origin policy, Streamable HTTP lifecycle, assets', () => {
  it('handles CORS preflight OPTIONS /mcp with mcp-session-id exposed', async () => {
    const res = await request(app)
      .options('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('Origin', 'https://claude.ai');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['access-control-expose-headers']).toContain('mcp-session-id');
  });

  it('allows HTTPS browser origins on public host while blocking untrusted Origin on localhost', async () => {
    const publicRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('Origin', 'https://claude.ai')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send({
        jsonrpc: '2.0',
        method: 'initialize',
        id: 1,
        params: {
          protocolVersion: '2025-03-26',
          clientInfo: { name: 'claude-web', version: '1.0.0' },
          capabilities: {},
        },
      });
    expect(publicRes.status).toBe(200);
    expect(publicRes.headers['mcp-session-id']).toBeTruthy();

    const evilLocalRes = await request(app)
      .post('/mcp')
      .set('Host', 'localhost:3100')
      .set('Origin', 'http://evil.attacker.example')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send({
        jsonrpc: '2.0',
        method: 'initialize',
        id: 2,
        params: {
          protocolVersion: '2025-03-26',
          clientInfo: { name: 'evil', version: '1.0.0' },
          capabilities: {},
        },
      });
    expect(evilLocalRes.status).toBe(403);
  });

  it('completes initialize -> tools/list (16 tools) -> Free tools ok -> Pro export gated -> DELETE /mcp', async () => {
    const initRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send({
        jsonrpc: '2.0',
        method: 'initialize',
        id: 10,
        params: {
          protocolVersion: '2025-03-26',
          clientInfo: { name: 'e2e-http-client', version: '1.0.0' },
          capabilities: {},
        },
      });
    expect(initRes.status).toBe(200);
    const sid = initRes.headers['mcp-session-id'] as string;
    expect(sid).toBeTruthy();

    await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('mcp-session-id', sid)
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} });

    const listRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('mcp-session-id', sid)
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', method: 'tools/list', id: 11, params: {} });
    expect(listRes.status).toBe(200);
    const listRpc = parseMcpBody(listRes.text);
    const tools = (listRpc.result as { tools: Array<{ name: string }> }).tools;
    expect(tools).toHaveLength(16);

    const callRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('mcp-session-id', sid)
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send({
        jsonrpc: '2.0',
        method: 'tools/call',
        id: 12,
        params: { name: 'analyze_area', arguments: { prefecture: '愛知県', area: '名古屋市中区' } },
      });
    expect(callRes.status).toBe(200);
    const callRpc = parseMcpBody(callRes.text);
    const callResult = callRpc.result as { isError?: boolean; structuredContent?: { compositeScore?: number } };
    expect(callResult.isError).not.toBe(true);
    expect(typeof callResult.structuredContent?.compositeScore).toBe('number');

    // On-screen compare_prefectures (json/markdown) works on Free
    const freeCompareRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('mcp-session-id', sid)
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send({
        jsonrpc: '2.0',
        method: 'tools/call',
        id: 13,
        params: { name: 'compare_prefectures', arguments: { prefectures: ['愛知県', '東京都'] } },
      });
    expect(freeCompareRes.status).toBe(200);
    const freeCompareRpc = parseMcpBody(freeCompareRes.text);
    expect((freeCompareRpc.result as { isError?: boolean }).isError).not.toBe(true);

    // Downloadable XLSX export is gated to Pro
    const proExportRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('mcp-session-id', sid)
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send({
        jsonrpc: '2.0',
        method: 'tools/call',
        id: 14,
        params: {
          name: 'compare_prefectures',
          arguments: { prefectures: ['愛知県', '東京都'], exportFormat: 'xlsx' },
        },
      });
    expect(proExportRes.status).toBe(200);
    const proExportRpc = parseMcpBody(proExportRes.text);
    expect((proExportRpc.result as { isError?: boolean }).isError).toBe(true);

    const delRes = await request(app)
      .delete('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('mcp-session-id', sid);
    expect(delRes.status).toBe(200);
  });

  it('serves directory icons, legal docs, and encoded /r/future:* routes', async () => {
    const logoSvg = await request(app).get('/assets/logo.svg').set('Host', 'localhost');
    expect(logoSvg.status).toBe(200);

    const logoPng = await request(app).get('/assets/logo-512.png').set('Host', 'localhost');
    expect(logoPng.status).toBe(200);

    const faviconIco = await request(app).get('/favicon.ico').set('Host', 'localhost');
    expect(faviconIco.status).toBe(200);
    expect(faviconIco.headers['content-type']).toContain('image/x-icon');
    expect(Buffer.isBuffer(faviconIco.body) && faviconIco.body.subarray(0, 4).toString('hex')).toBe(
      '00000100',
    );

    const faviconSvg = await request(app).get('/favicon.svg').set('Host', 'localhost');
    expect(faviconSvg.status).toBe(200);
    expect(faviconSvg.headers['content-type']).toContain('image/svg+xml');

    const privacy = await request(app).get('/privacy-policy.html').set('Host', 'localhost');
    expect(privacy.status).toBe(200);
    expect(privacy.text).toContain('data-lang="ja"');
    expect(privacy.text).not.toContain('assess_exterior_visuals');

    const terms = await request(app).get('/terms.html').set('Host', 'localhost');
    expect(terms.status).toBe(200);
    expect(terms.text).toContain('data-lang="ja"');

    const futureId = encodeURIComponent('future:aichi:リニア中央新幹線 名古屋駅');
    const futureRes = await request(app).get(`/r/${futureId}`).set('Host', 'localhost');
    expect(futureRes.status).toBe(200);
    expect(futureRes.body.title).toContain('リニア中央新幹線');
  });

  it('serves /.well-known/openai-apps-challenge when OPENAI_APPS_CHALLENGE_TOKEN is set and 404 when unset', async () => {
    const prev = process.env.OPENAI_APPS_CHALLENGE_TOKEN;
    delete process.env.OPENAI_APPS_CHALLENGE_TOKEN;
    try {
      const missingRes = await request(app)
        .get('/.well-known/openai-apps-challenge')
        .set('Host', 'realestate-mcp.jp');
      expect(missingRes.status).toBe(404);

      process.env.OPENAI_APPS_CHALLENGE_TOKEN = '  openai-challenge-sample-token-811  ';
      const okRes = await request(app)
        .get('/.well-known/openai-apps-challenge')
        .set('Host', 'realestate-mcp.jp');
      expect(okRes.status).toBe(200);
      expect(okRes.headers['content-type']).toContain('text/plain');
      expect(okRes.text).toBe('openai-challenge-sample-token-811');
    } finally {
      if (prev === undefined) {
        delete process.env.OPENAI_APPS_CHALLENGE_TOKEN;
      } else {
        process.env.OPENAI_APPS_CHALLENGE_TOKEN = prev;
      }
    }
  });
});

describe('MCP 2026-07-28 modern protocol, SSE rollover, session rate-limiting, and AI discovery endpoints', () => {
  const modernMeta = {
    [PROTOCOL_VERSION_META_KEY]: '2026-07-28',
    [CLIENT_INFO_META_KEY]: { name: 'Claude-User', version: '1.0.0' },
    [CLIENT_CAPABILITIES_META_KEY]: {},
  };

  it('handles 2026-07-28 server/discover, stateless tools/list, and stateless tools/call with CORS and tier resolution', async () => {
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
        params: { _meta: modernMeta },
      });
    expect(discoverRes.status).toBe(200);
    expect(discoverRes.headers['access-control-allow-origin']).toBe('*');
    expect(discoverRes.headers['x-content-type-options']).toBe('nosniff');
    expect(discoverRes.body.result?.supportedVersions).toContain('2026-07-28');
    expect(sessions.size).toBe(sessionsBefore);

    const listRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .set('MCP-Protocol-Version', '2026-07-28')
      .set('Mcp-Method', 'tools/list')
      .send({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: { _meta: modernMeta },
      });
    expect(listRes.status).toBe(200);
    expect(listRes.body.result?.tools).toHaveLength(16);
    expect(sessions.size).toBe(sessionsBefore);

    // Stateless Free tools/call succeeds without session
    const callRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .set('MCP-Protocol-Version', '2026-07-28')
      .set('Mcp-Method', 'tools/call')
      .set('Mcp-Name', 'analyze_area')
      .send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'analyze_area',
          arguments: { prefecture: 'Tokyo', area: 'Shinjuku' },
          _meta: modernMeta,
        },
      });
    expect(callRes.status).toBe(200);
    expect(callRes.body.result?.isError).not.toBe(true);
    expect(callRes.body.result?.structuredContent?.area).toBe('新宿区');
    expect(sessions.size).toBe(sessionsBefore);

    // Stateless Pro export is gated without key, unlocked with X-License-Key
    const gatedExport = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .set('MCP-Protocol-Version', '2026-07-28')
      .set('Mcp-Method', 'tools/call')
      .set('Mcp-Name', 'compare_prefectures')
      .send({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'compare_prefectures',
          arguments: { prefectures: ['Tokyo', 'Osaka'], exportFormat: 'xlsx' },
          _meta: modernMeta,
        },
      });
    expect(gatedExport.status).toBe(200);
    expect(gatedExport.body.result?.isError).toBe(true);

    const unlockedExport = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .set('MCP-Protocol-Version', '2026-07-28')
      .set('Mcp-Method', 'tools/call')
      .set('Mcp-Name', 'compare_prefectures')
      .set('X-License-Key', 'test-valid-pro-key')
      .send({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'compare_prefectures',
          arguments: { prefectures: ['Tokyo', 'Osaka'], exportFormat: 'xlsx' },
          _meta: modernMeta,
        },
      });
    expect(unlockedExport.status).toBe(200);
    expect(unlockedExport.body.result?.isError).not.toBe(true);
    expect(JSON.stringify(unlockedExport.body.result?.content)).toContain('resource_link');
    expect(sessions.size).toBe(sessionsBefore);
  });

  it('gracefully closes GET /mcp SSE after SSE_MAX_DURATION_MS while keeping session alive for subsequent POST /mcp', async () => {
    const prevMax = process.env.SSE_MAX_DURATION_MS;
    const prevKa = process.env.SSE_KEEPALIVE_MS;
    process.env.SSE_MAX_DURATION_MS = '220';
    process.env.SSE_KEEPALIVE_MS = '60';

    const server = app.listen(0, '127.0.0.1');
    try {
      await new Promise<void>((resolve) => server.once('listening', resolve));
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3100;

      const initRes = await request(app)
        .post('/mcp')
        .set('Host', 'localhost')
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json, text/event-stream')
        .send({
          jsonrpc: '2.0',
          method: 'initialize',
          id: 50,
          params: {
            protocolVersion: '2025-03-26',
            clientInfo: { name: 'sse-rollover-test', version: '1.0.0' },
            capabilities: {},
          },
        });
      expect(initRes.status).toBe(200);
      const sid = initRes.headers['mcp-session-id'] as string;
      expect(sid).toBeTruthy();

      const sseResult = await new Promise<{ statusCode: number; body: string }>((resolve, reject) => {
        const chunks: string[] = [];
        const req = http.get(
          `http://127.0.0.1:${port}/mcp`,
          {
            headers: {
              Host: 'localhost',
              Accept: 'text/event-stream',
              'mcp-session-id': sid,
            },
          },
          (res) => {
            res.setEncoding('utf8');
            res.on('data', (chunk: string) => chunks.push(chunk));
            res.on('end', () => {
              resolve({ statusCode: res.statusCode ?? 0, body: chunks.join('') });
            });
            res.on('error', reject);
          },
        );
        req.on('error', reject);
      });

      expect(sseResult.statusCode).toBe(200);
      expect(sseResult.body).toContain(': keepalive');
      expect(sessions.has(sid)).toBe(true);

      // Session must still process POST /mcp cleanly after SSE rollover
      const postRes = await request(app)
        .post('/mcp')
        .set('Host', 'localhost')
        .set('mcp-session-id', sid)
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json, text/event-stream')
        .send({ jsonrpc: '2.0', method: 'tools/list', id: 51, params: {} });
      expect(postRes.status).toBe(200);
      const rpc = parseMcpBody(postRes.text);
      expect((rpc.result as { tools: unknown[] }).tools).toHaveLength(16);

      // Clean up session
      await request(app).delete('/mcp').set('Host', 'localhost').set('mcp-session-id', sid);
    } finally {
      server.close();
      if (prevMax === undefined) delete process.env.SSE_MAX_DURATION_MS;
      else process.env.SSE_MAX_DURATION_MS = prevMax;
      if (prevKa === undefined) delete process.env.SSE_KEEPALIVE_MS;
      else process.env.SSE_KEEPALIVE_MS = prevKa;
    }
  });

  it('keys rate limiter by mcp-session-id so distinct sessions on shared proxy IP have separate buckets', async () => {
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
            clientInfo: { name: `rl-client-${id}`, version: '1.0.0' },
            capabilities: {},
          },
        });

    const initA = await mkInit(61);
    const initB = await mkInit(62);
    const sidA = initA.headers['mcp-session-id'] as string;
    const sidB = initB.headers['mcp-session-id'] as string;
    expect(sidA).toBeTruthy();
    expect(sidB).toBeTruthy();

    const rA1 = await request(app)
      .post('/mcp')
      .set('Host', 'localhost')
      .set('mcp-session-id', sidA)
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', method: 'tools/list', id: 63, params: {} });
    const rA2 = await request(app)
      .post('/mcp')
      .set('Host', 'localhost')
      .set('mcp-session-id', sidA)
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', method: 'tools/list', id: 64, params: {} });
    const rB1 = await request(app)
      .post('/mcp')
      .set('Host', 'localhost')
      .set('mcp-session-id', sidB)
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', method: 'tools/list', id: 65, params: {} });

    const remA1 = Number(rA1.headers['ratelimit-remaining']);
    const remA2 = Number(rA2.headers['ratelimit-remaining']);
    const remB1 = Number(rB1.headers['ratelimit-remaining']);
    expect(remA2).toBe(remA1 - 1);
    expect(remB1).toBe(remA1);

    await request(app).delete('/mcp').set('Host', 'localhost').set('mcp-session-id', sidA);
    await request(app).delete('/mcp').set('Host', 'localhost').set('mcp-session-id', sidB);
  });

  it('serves /llms.txt, /.well-known/mcp/server-card.json, and /mcp/server-card aligned with server.json', async () => {
    const llms = await request(app).get('/llms.txt').set('Host', 'realestate-mcp.jp');
    expect(llms.status).toBe(200);
    expect(llms.headers['content-type']).toContain('text/plain');
    expect(llms.text).toContain('https://realestate-mcp.jp/mcp');
    expect(llms.text).toContain('10都府県');
    expect(llms.text).toContain('analyze_area');

    for (const cardPath of ['/.well-known/mcp/server-card.json', '/mcp/server-card']) {
      const card = await request(app).get(cardPath).set('Host', 'realestate-mcp.jp');
      expect(card.status).toBe(200);
      expect(card.headers['content-type']).toContain('application/json');
      expect(card.body.name).toBe('io.github.sugukurukabe/japan-real-estate-intel-mcp');
      expect(card.body.version).toBe('8.2.0');
      expect(card.body.transport?.type).toBe('streamable-http');
      expect(card.body.transport?.endpoint).toBe('https://realestate-mcp.jp/mcp');
      expect(card.body.transport?.protocolVersions).toContain('2026-07-28');
      expect(card.body.authentication?.required).toBe(false);
      expect(card.body.tools).toHaveLength(16);
    }
  });
});
