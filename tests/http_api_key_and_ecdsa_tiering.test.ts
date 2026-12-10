/**
 * Integration tests verifying:
 * 1. Public discovery endpoints (/llms.txt, /.well-known/mcp/server-card.json, /mcp/server-card)
 *    remain accessible even when API_KEY authentication is enabled.
 * 2. Monotonic tier resolution when API_KEY is combined with invalid or higher-tier X-License-Key
 *    on both modern (2026-07-28) and legacy (2025-03-26) POST /mcp requests.
 * 3. Real ECDSA-signed license keys unlock Pro exports (PDF, branding, XLSX, CSV) while tampered
 *    and expired ECDSA keys are rejected with diagnostic reasons.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import request from 'supertest';
import type { Express } from 'express';
import { closeDb as closeUsageDb } from '../src/usage-store.js';

const TEST_PRIVATE_KEY_PEM = `-----BEGIN PRIVATE KEY-----
MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgJGy05cAJ1bjGMEwc
76HU6OSVBqvk9jlnbShfEUOcRM2hRANCAARRItk8yd8WZgTF91Bo2qyDk3dN0uYc
MhgF6ltJmHDv7HNDWzDFhu6hbcePy3SqLi3PjYmqxtVLEZvcbmSxgx8A
-----END PRIVATE KEY-----`;

function signTestKey(clientName: string, tier: string, expiresAt: string): string {
  const signer = crypto.createSign('SHA256');
  signer.update(`${clientName}:${tier}:${expiresAt}`);
  const signature = signer.sign(TEST_PRIVATE_KEY_PEM, 'hex');
  return Buffer.from(JSON.stringify({ clientName, tier, expiresAt, signature })).toString('base64');
}

const MODERN_META = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {},
  'io.modelcontextprotocol/clientInfo': { name: 'api-key-test', version: '1.0.0' },
};

function parseMcpBody(text: string): Record<string, unknown> {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) return JSON.parse(trimmed) as Record<string, unknown>;
  const dataLines = trimmed
    .split(/\r?\n/)
    .filter((l) => l.startsWith('data:'))
    .map((l) => l.slice(5).trim())
    .filter((d) => d.startsWith('{'));
  return JSON.parse(dataLines[dataLines.length - 1]!) as Record<string, unknown>;
}

describe('HTTP API_KEY + X-License-Key monotonic tiering & ECDSA verification', () => {
  let app: Express;
  let tmpDir: string;
  let prevApiKey: string | undefined;
  let prevDefaultTier: string | undefined;
  let prevUsageDb: string | undefined;

  beforeAll(async () => {
    prevApiKey = process.env.API_KEY;
    prevDefaultTier = process.env.DEFAULT_TIER;
    prevUsageDb = process.env.USAGE_DB_PATH;
    tmpDir = mkdtempSync(join(tmpdir(), 'http-apikey-tier-'));
    process.env.USAGE_DB_PATH = join(tmpDir, 'usage.sqlite');
    process.env.API_KEY = 'test-api-key-secret';
    delete process.env.DEFAULT_TIER;
    closeUsageDb();

    const mod = await import('../src/http.js');
    if (mod.httpServer) mod.httpServer.close();
    app = mod.app;
  }, 30000);

  afterAll(() => {
    closeUsageDb();
    if (prevApiKey === undefined) delete process.env.API_KEY;
    else process.env.API_KEY = prevApiKey;
    if (prevDefaultTier === undefined) delete process.env.DEFAULT_TIER;
    else process.env.DEFAULT_TIER = prevDefaultTier;
    if (prevUsageDb === undefined) delete process.env.USAGE_DB_PATH;
    else process.env.USAGE_DB_PATH = prevUsageDb;
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('keeps /llms.txt, /.well-known/mcp/server-card.json, and /mcp/server-card public while protecting POST /mcp', async () => {
    for (const p of ['/llms.txt', '/.well-known/mcp/server-card.json', '/mcp/server-card']) {
      const res = await request(app).get(p).set('Host', 'realestate-mcp.jp');
      expect(res.status).toBe(200);
    }

    const unauth = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('MCP-Protocol-Version', '2026-07-28')
      .set('Mcp-Method', 'server/discover')
      .send({ jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta: MODERN_META } });
    expect(unauth.status).toBe(401);
  });

  it('does not downgrade a valid API_KEY Pro tier when an invalid X-License-Key is also sent', async () => {
    delete process.env.DEFAULT_TIER;
    const res = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('X-Api-Key', 'test-api-key-secret')
      .set('X-License-Key', 'invalid-expired-garbage')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('MCP-Protocol-Version', '2026-07-28')
      .set('Mcp-Method', 'tools/call')
      .set('Mcp-Name', 'compare_prefectures')
      .send({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'compare_prefectures',
          arguments: { prefectures: ['Tokyo', 'Osaka'], exportFormat: 'xlsx' },
          _meta: MODERN_META,
        },
      });
    expect(res.status).toBe(200);
    const rpc = parseMcpBody(res.text);
    const result = rpc.result as { isError?: boolean; content?: Array<{ type: string }> };
    expect(result.isError).not.toBe(true);
    expect(result.content?.some((c) => c.type === 'resource_link')).toBe(true);
  });

  it('enforces real ECDSA license verification on modern 2026-07-28 and legacy 2025-03-26 exports when DEFAULT_TIER=free', async () => {
    process.env.DEFAULT_TIER = 'free';
    const validProKey = signTestKey('ECDSA Corp', 'pro', new Date(Date.now() + 86_400_000).toISOString());
    const expiredProKey = signTestKey('Expired Corp', 'pro', '2020-01-01T00:00:00Z');
    const tamperedPayload = JSON.parse(Buffer.from(validProKey, 'base64').toString('utf8')) as {
      clientName: string;
      tier: string;
      expiresAt: string;
      signature: string;
    };
    const tamperedKey = Buffer.from(
      JSON.stringify({ ...tamperedPayload, tier: 'enterprise' }),
    ).toString('base64');

    // 1. Expired ECDSA key in X-License-Key header is rejected with explicit expiry reason
    const expiredRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('X-Api-Key', 'test-api-key-secret')
      .set('X-License-Key', expiredProKey)
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('MCP-Protocol-Version', '2026-07-28')
      .set('Mcp-Method', 'tools/call')
      .set('Mcp-Name', 'optimize_portfolio')
      .send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'optimize_portfolio',
          arguments: {
            properties: [
              {
                name: '物件A',
                prefecture: '東京都',
                city: '新宿区',
                purchasePriceJpy: 50_000_000,
                annualRentJpy: 3_000_000,
                propertyType: 'residential',
              },
            ],
            exportCsv: true,
          },
          _meta: MODERN_META,
        },
      });
    expect(expiredRes.status).toBe(200);
    const expResult = parseMcpBody(expiredRes.text).result as {
      isError?: boolean;
      content?: Array<{ text?: string }>;
    };
    expect(expResult.isError).toBe(true);
    expect(expResult.content?.[0]?.text).toContain('有効期限');

    // 2. Tampered ECDSA key is rejected
    const tamperedRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('X-Api-Key', 'test-api-key-secret')
      .set('X-License-Key', tamperedKey)
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('MCP-Protocol-Version', '2026-07-28')
      .set('Mcp-Method', 'tools/call')
      .set('Mcp-Name', 'generate_area_report')
      .send({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'generate_area_report',
          arguments: {
            prefecture: 'Tokyo',
            area: 'Shinjuku',
            purpose: 'investment',
            format: 'markdown',
            companyName: 'Tampered LLC',
          },
          _meta: MODERN_META,
        },
      });
    expect(tamperedRes.status).toBe(200);
    const tampResult = parseMcpBody(tamperedRes.text).result as {
      isError?: boolean;
      content?: Array<{ text?: string }>;
    };
    expect(tampResult.isError).toBe(true);
    expect(tampResult.content?.[0]?.text).toContain('改ざん');

    // 3. Valid ECDSA-signed key unlocks CSV export on modern 2026-07-28
    const okCsvRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('X-Api-Key', 'test-api-key-secret')
      .set('X-License-Key', validProKey)
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('MCP-Protocol-Version', '2026-07-28')
      .set('Mcp-Method', 'tools/call')
      .set('Mcp-Name', 'optimize_portfolio')
      .send({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'optimize_portfolio',
          arguments: {
            properties: [
              {
                name: '物件A',
                prefecture: '東京都',
                city: '新宿区',
                purchasePriceJpy: 50_000_000,
                annualRentJpy: 3_000_000,
                propertyType: 'residential',
              },
            ],
            exportCsv: true,
          },
          _meta: MODERN_META,
        },
      });
    expect(okCsvRes.status).toBe(200);
    const okCsvResult = parseMcpBody(okCsvRes.text).result as {
      isError?: boolean;
      content?: Array<{ type: string; mimeType?: string }>;
    };
    expect(okCsvResult.isError).not.toBe(true);
    expect(okCsvResult.content?.some((c) => c.type === 'resource_link' && c.mimeType === 'text/csv')).toBe(
      true,
    );

    // 4. Valid ECDSA-signed key unlocks PDF + branding on legacy 2025-03-26 session
    const initRes = await request(app)
      .post('/mcp')
      .set('Host', 'realestate-mcp.jp')
      .set('X-Api-Key', 'test-api-key-secret')
      .set('X-License-Key', validProKey)
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send({
        jsonrpc: '2.0',
        id: 6,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          clientInfo: { name: 'legacy-ecdsa', version: '1.0.0' },
          capabilities: {},
        },
      });
    expect(initRes.status).toBe(200);
    const sid = initRes.headers['mcp-session-id'] as string;
    expect(sid).toBeTruthy();

    try {
      const legacyPdf = await request(app)
        .post('/mcp')
        .set('Host', 'realestate-mcp.jp')
        .set('X-Api-Key', 'test-api-key-secret')
        .set('mcp-session-id', sid)
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json, text/event-stream')
        .send({
          jsonrpc: '2.0',
          id: 7,
          method: 'tools/call',
          params: {
            name: 'generate_area_report',
            arguments: {
              prefecture: 'Tokyo',
              area: 'Shinjuku',
              purpose: 'investment',
              format: 'pdf',
              companyName: 'ECDSA Corp',
            },
          },
        });
      expect(legacyPdf.status).toBe(200);
      const legacyResult = parseMcpBody(legacyPdf.text).result as {
        isError?: boolean;
        content?: Array<{ type: string; mimeType?: string }>;
      };
      expect(legacyResult.isError).not.toBe(true);
      expect(
        legacyResult.content?.some((c) => c.type === 'resource_link' && c.mimeType === 'application/pdf'),
      ).toBe(true);
    } finally {
      await request(app)
        .delete('/mcp')
        .set('Host', 'realestate-mcp.jp')
        .set('X-Api-Key', 'test-api-key-secret')
        .set('mcp-session-id', sid);
    }
  });
});
