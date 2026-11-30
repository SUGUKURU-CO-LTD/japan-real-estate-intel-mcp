/**
 * Integration tests for the HTTP MCP server.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Express } from 'express';

let app: Express;

beforeAll(async () => {
  delete process.env.API_KEY;
  const mod = await import('../src/http.js');
  if (mod.httpServer) {
    mod.httpServer.close();
  }
  app = mod.app;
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
    expect(res.body.version).toBe('8.1.2');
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

  it('completes initialize -> tools/list (16 tools) -> Free tool ok -> Pro tool gated -> DELETE /mcp', async () => {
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

    const proCallRes = await request(app)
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
    expect(proCallRes.status).toBe(200);
    const proRpc = parseMcpBody(proCallRes.text);
    expect((proRpc.result as { isError?: boolean }).isError).toBe(true);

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
