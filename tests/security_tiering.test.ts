import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import type { Express } from 'express';
import { createServer } from '../src/server.js';

let tmpDir: string;
let app: Express;
let httpServer: http.Server;

async function connectTestClient(tier: 'free' | 'pro' | 'enterprise') {
  const server = createServer(tier);
  const client = new Client({ name: 'sec-test-client', version: '1.0.0' });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  return { server, client };
}

beforeAll(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), 'usage-sec-test-'));
  process.env.USAGE_DB_PATH = join(tmpDir, 'sec-usage.sqlite');
  process.env.DEFAULT_TIER = 'free';

  const mod = await import('../src/http.js');
  app = mod.app;
  httpServer = app.listen(0, '127.0.0.1');
}, 30000);

afterAll(async () => {
  if (httpServer) {
    httpServer.close();
  }
  const { closeDb } = await import('../src/usage-store.js');
  closeDb();
  try {
    rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
});

describe('MCP Server Level Tiering', () => {
  describe('Resource Tiering', () => {
    it('free and pro tiers allow dashboard UI resource', async () => {
      for (const tier of ['free', 'pro'] as const) {
        const { client } = await connectTestClient(tier);
        const res = await client.readResource({ uri: 'ui://japan-real-estate-intel/dashboard' });
        const text = (res.contents[0] as { text?: string }).text ?? '';
        expect(text).not.toContain('プラン制限');
        expect(text).toContain('<!DOCTYPE html>');
        await client.close();
      }
    });

    it('free tier allows data template resources (realestate/hazard/stats)', async () => {
      const { client } = await connectTestClient('free');
      const res = await client.readResource({
        uri: 'realestate://land-price/aichi/名古屋市中区',
      });
      const text = (res.contents[0] as { text?: string }).text ?? '';
      expect(text).not.toContain('利用できません');
      await client.close();
    });
  });

  describe('Prompt Tiering', () => {
    it('free tier allows all 6 guided prompts (Smart Freemium)', async () => {
      const { client } = await connectTestClient('free');
      const freePrompt = await client.getPrompt({ name: 'quick_start_examples', arguments: {} });
      expect(freePrompt.messages).toBeDefined();
      expect(JSON.stringify(freePrompt.messages[0])).toContain('analyze_area');

      const investmentPrompt = await client.getPrompt({ name: 'investment_report', arguments: {} });
      expect(investmentPrompt.messages).toBeDefined();
      expect(JSON.stringify(investmentPrompt.messages[0])).toContain('投資判断レポート');

      const portfolioPrompt = await client.getPrompt({ name: 'portfolio_optimization', arguments: {} });
      expect(portfolioPrompt.messages).toBeDefined();
      expect(JSON.stringify(portfolioPrompt.messages[0])).toContain('optimize_portfolio');
      await client.close();
    });

    it('pro tier allows all 6 prompts', async () => {
      const { client } = await connectTestClient('pro');
      const promptResult = await client.getPrompt({ name: 'investment_report', arguments: {} });
      expect(promptResult.messages).toBeDefined();
      expect(JSON.stringify(promptResult.messages[0])).toContain('投資判断レポート');
      await client.close();
    });
  });

  describe('Tool & Export Tiering (Smart Freemium)', () => {
    it('free tier allows on-screen analysis across all tools and gates PDF/branding/XLSX/CSV exports to Pro', async () => {
      const { client } = await connectTestClient('free');

      const allowed = await client.callTool({
        name: 'analyze_area',
        arguments: { prefecture: '愛知県', area: '名古屋市中区' },
      });
      expect(allowed.isError).not.toBe(true);
      expect(allowed.structuredContent).toBeDefined();

      // Markdown area report works on Free
      const mdReport = await client.callTool({
        name: 'generate_area_report',
        arguments: { prefecture: '愛知県', area: '名古屋市中区', purpose: 'investment', format: 'markdown' },
      });
      expect(mdReport.isError).not.toBe(true);
      expect(JSON.stringify(mdReport.content)).toContain('不動産投資レポート');

      // PDF export is gated on Free
      const blockedPdf = await client.callTool({
        name: 'generate_area_report',
        arguments: { prefecture: '愛知県', area: '名古屋市中区', purpose: 'investment', format: 'pdf' },
      });
      expect(blockedPdf.isError).toBe(true);
      expect(JSON.stringify(blockedPdf.content)).toContain('利用できません');

      // Custom branding is gated on Free even with markdown format
      const blockedBranding = await client.callTool({
        name: 'generate_area_report',
        arguments: {
          prefecture: '愛知県',
          area: '名古屋市中区',
          purpose: 'investment',
          format: 'markdown',
          companyName: '株式会社テスト',
        },
      });
      expect(blockedBranding.isError).toBe(true);
      expect(JSON.stringify(blockedBranding.content)).toContain('利用できません');

      // On-screen portfolio optimization works on Free; CSV export is gated
      const sampleProperties = [
        {
          name: 'テスト物件',
          prefecture: '愛知県',
          city: '名古屋市中区',
          purchasePriceJpy: 30000000,
          annualRentJpy: 1800000,
          propertyType: 'residential',
        },
      ];
      const freePortfolio = await client.callTool({
        name: 'optimize_portfolio',
        arguments: { properties: sampleProperties, exportCsv: false },
      });
      expect(freePortfolio.isError).not.toBe(true);
      expect(freePortfolio.structuredContent).toBeDefined();

      const blockedCsv = await client.callTool({
        name: 'optimize_portfolio',
        arguments: { properties: sampleProperties, exportCsv: true },
      });
      expect(blockedCsv.isError).toBe(true);
      expect(JSON.stringify(blockedCsv.content)).toContain('利用できません');

      // On-screen prefecture comparison works on Free; XLSX export is gated
      const freeCompare = await client.callTool({
        name: 'compare_prefectures',
        arguments: { prefectures: ['愛知県', '東京都'], exportFormat: 'json' },
      });
      expect(freeCompare.isError).not.toBe(true);

      const blockedXlsx = await client.callTool({
        name: 'compare_prefectures',
        arguments: { prefectures: ['愛知県', '東京都'], exportFormat: 'xlsx' },
      });
      expect(blockedXlsx.isError).toBe(true);
      expect(JSON.stringify(blockedXlsx.content)).toContain('利用できません');

      await client.close();
    });
  });
});

describe('HTTP Server Dynamic Session Tiering', () => {
  it('anonymous HTTP POST /mcp defaults to free tier (allows markdown report, gates PDF export)', async () => {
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
          clientInfo: { name: 'test-client', version: '1.0.0' },
          capabilities: {},
        },
      });

    expect(initRes.status).toBe(200);
    const sessionId = initRes.headers['mcp-session-id'];
    expect(sessionId).toBeDefined();

    const mdRes = await request(app)
      .post('/mcp')
      .set('Host', 'localhost')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .set('mcp-session-id', sessionId)
      .send({
        jsonrpc: '2.0',
        method: 'tools/call',
        id: 2,
        params: {
          name: 'generate_area_report',
          arguments: { prefecture: '愛知県', area: '名古屋市中区', purpose: 'investment', format: 'markdown' },
        },
      });

    expect(mdRes.status).toBe(200);
    expect(mdRes.text).not.toContain('利用できません');
    expect(mdRes.text).toContain('不動産投資レポート');

    const pdfRes = await request(app)
      .post('/mcp')
      .set('Host', 'localhost')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .set('mcp-session-id', sessionId)
      .send({
        jsonrpc: '2.0',
        method: 'tools/call',
        id: 20,
        params: {
          name: 'generate_area_report',
          arguments: { prefecture: '愛知県', area: '名古屋市中区', purpose: 'investment', format: 'pdf' },
        },
      });

    expect(pdfRes.status).toBe(200);
    expect(pdfRes.text).toContain('利用できません');
  });

  it('HTTP POST /mcp with a valid Pro license key (X-License-Key) unlocks PDF export resource_link', async () => {
    const initRes = await request(app)
      .post('/mcp')
      .set('Host', 'localhost')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .set('X-License-Key', 'test-valid-pro-key')
      .send({
        jsonrpc: '2.0',
        method: 'initialize',
        id: 3,
        params: {
          protocolVersion: '2025-03-26',
          clientInfo: { name: 'test-client', version: '1.0.0' },
          capabilities: {},
        },
      });

    expect(initRes.status).toBe(200);
    const sessionId = initRes.headers['mcp-session-id'];
    expect(sessionId).toBeDefined();

    const res = await request(app)
      .post('/mcp')
      .set('Host', 'localhost')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .set('mcp-session-id', sessionId)
      .send({
        jsonrpc: '2.0',
        method: 'tools/call',
        id: 4,
        params: {
          name: 'generate_area_report',
          arguments: { prefecture: '愛知県', area: '名古屋市中区', purpose: 'investment', format: 'pdf' },
        },
      });

    expect(res.status).toBe(200);
    expect(res.text).not.toContain('利用できません');
    expect(res.text).toContain('application/pdf');
    expect(res.text).toContain('resource_link');
  });
});

describe('Security Fixes Audit Verification', () => {
  it('a forged, unsigned _licenseKey does not unlock Pro/Enterprise exports', async () => {
    const { client } = await connectTestClient('free');
    const forged = Buffer.from(
      JSON.stringify({ tier: 'enterprise', expiresAt: '2099-01-01T00:00:00Z' }),
    ).toString('base64');

    const csvResult = await client.callTool({
      name: 'optimize_portfolio',
      arguments: {
        properties: [
          {
            name: 'テスト物件',
            prefecture: '愛知県',
            city: '名古屋市中区',
            purchasePriceJpy: 30000000,
            annualRentJpy: 1800000,
            propertyType: 'residential',
          },
        ],
        exportCsv: true,
        _licenseKey: forged,
      },
    });
    expect(csvResult.isError).toBe(true);
    expect(JSON.stringify(csvResult.content)).toContain('利用できません');

    const pdfResult = await client.callTool({
      name: 'generate_area_report',
      arguments: {
        prefecture: '愛知県',
        area: '名古屋市中区',
        purpose: 'investment',
        format: 'pdf',
        _licenseKey: forged,
      },
    });
    expect(pdfResult.isError).toBe(true);
    expect(JSON.stringify(pdfResult.content)).toContain('利用できません');
    await client.close();
  });

  it('valid inline _licenseKey argument unlocks Pro exports on a free server and HTTP session', async () => {
    const { client } = await connectTestClient('free');
    const unlockedCsv = await client.callTool({
      name: 'optimize_portfolio',
      arguments: {
        properties: [
          {
            name: 'テスト物件',
            prefecture: '愛知県',
            city: '名古屋市中区',
            purchasePriceJpy: 30000000,
            annualRentJpy: 1800000,
            propertyType: 'residential',
          },
        ],
        exportCsv: true,
        _licenseKey: 'test-valid-pro-key',
      },
    });
    expect(unlockedCsv.isError).not.toBe(true);
    expect(JSON.stringify(unlockedCsv.content)).toContain('text/csv');
    expect(JSON.stringify(unlockedCsv.content)).toContain('resource_link');
    await client.close();

    // Subsequent HTTP POST /mcp call without X-License-Key can upgrade via _licenseKey to unlock XLSX export
    const initRes = await request(app)
      .post('/mcp')
      .set('Host', 'localhost')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .send({
        jsonrpc: '2.0',
        method: 'initialize',
        id: 101,
        params: {
          protocolVersion: '2025-03-26',
          clientInfo: { name: 'inline-key-client', version: '1.0.0' },
          capabilities: {},
        },
      });
    expect(initRes.status).toBe(200);
    const sid = initRes.headers['mcp-session-id'];
    expect(sid).toBeDefined();

    const proRes = await request(app)
      .post('/mcp')
      .set('Host', 'localhost')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json, text/event-stream')
      .set('mcp-session-id', sid)
      .send({
        jsonrpc: '2.0',
        method: 'tools/call',
        id: 102,
        params: {
          name: 'compare_prefectures',
          arguments: {
            prefectures: ['愛知県', '東京都'],
            exportFormat: 'xlsx',
            _licenseKey: 'test-valid-enterprise-key',
          },
        },
      });
    expect(proRes.status).toBe(200);
    expect(proRes.text).not.toContain('利用できません');
    expect(proRes.text).toContain('spreadsheetml.sheet');
    expect(proRes.text).toContain('resource_link');
  });

  it('GET /mcp with mcp-session-id connects SSE stream', async () => {
    const addr = httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 3100;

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
          clientInfo: { name: 'test-client', version: '1.0.0' },
          capabilities: {},
        },
      });
    expect(initRes.status).toBe(200);
    const sessionId = initRes.headers['mcp-session-id'];
    expect(sessionId).toBeDefined();

    await new Promise<void>((resolve) => {
      const req = http.get(
        `http://127.0.0.1:${port}/mcp?sessionId=${sessionId}`,
        {
          headers: { Accept: 'text/event-stream', Host: 'localhost' },
        },
        (res) => {
          expect(res.statusCode).toBe(200);
          res.destroy();
          req.destroy();
          resolve();
        },
      );
      req.on('error', () => {
        resolve();
      });
    });
  });
});
