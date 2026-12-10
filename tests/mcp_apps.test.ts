import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps';
import { getUiCapability, EXTENSION_ID } from '@modelcontextprotocol/ext-apps/server';
import { createServer } from '../src/server.js';
import { getDashboardHtml } from '../src/resources/ui_dashboard.js';
import {
  AnalyzeAreaInput,
  ForecastMarketTrendInput,
  GenerateReportInput,
  OpenMapDashboardInput,
} from '../src/schemas.js';

let client: Client;
let tools: Awaited<ReturnType<Client['listTools']>>['tools'];

beforeAll(async () => {
  const server = createServer('pro');
  client = new Client(
    { name: 'mcp-apps-test', version: '1.0.0' },
    {
      capabilities: {
        extensions: {
          [EXTENSION_ID]: { mimeTypes: [RESOURCE_MIME_TYPE] },
        },
      } as Record<string, unknown>,
    },
  );
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  tools = (await client.listTools()).tools;
});

afterAll(async () => {
  await client.close();
});

describe('MCP Apps integration', () => {
  it('open_map_dashboard and widget tools declare ui.resourceUri metadata', () => {
    for (const name of [
      'open_map_dashboard',
      'analyze_area',
      'check_zoning',
      'forecast_market_trend',
      'optimize_portfolio',
    ]) {
      const tool = tools.find((t) => t.name === name);
      expect(tool, `Tool "${name}" must be registered`).toBeDefined();
      const meta = tool?._meta as Record<string, unknown> | undefined;
      expect((meta?.ui as { resourceUri?: string })?.resourceUri).toBe(
        'ui://japan-real-estate-intel/dashboard',
      );
      expect(tool?.annotations?.readOnlyHint).toBe(true);
    }
  });

  it('getUiCapability helper detects MCP App client capabilities', () => {
    expect(
      getUiCapability({
        extensions: { [EXTENSION_ID]: { mimeTypes: [RESOURCE_MIME_TYPE] } },
      }),
    ).toBeDefined();
  });

  it('unified dashboard HTML embeds official MCP Apps SDK bridge and excludes removed bloat', () => {
    const html = getDashboardHtml();
    expect(html).toContain('__mcpBridge');
    expect(html).toContain('ui/initialize');
    expect(html).toContain('2026-01-26');
    expect(html).toContain('btn-analyze');
    expect(html).toContain('btn-generate-report');
    expect(html).toContain('mode-toggle-bar');
    expect(html).toContain('price-triangle-panel');
    expect(html).toContain('rei-widget-overlay-controls');
    expect(html).toContain('CSVでダウンロード');
    expect(html).toContain('画像(PNG)でダウンロード');

    // Removed 3D/PWA/pro-nag artifacts must not remain
    expect(html).not.toContain('PlateauView');
    expect(html).not.toContain('demo-pro-key');
    expect(html).not.toContain('/sw.js');
    expect(html).not.toContain('<!-- JS_PLACEHOLDER -->');
    expect(html).not.toContain('Dashboard not built');
  });

  it('dashboard UI resource specifies MCP App MIME type, prefersBorder=false, and minimal CSP', async () => {
    const res = await client.readResource({ uri: 'ui://japan-real-estate-intel/dashboard' });
    const item = res.contents[0] as {
      uri: string;
      mimeType?: string;
      text?: string;
      _meta?: {
        ui?: {
          csp?: { resourceDomains?: string[]; connectDomains?: string[] };
          domain?: string;
          prefersBorder?: boolean;
        };
      };
    };

    expect(item.mimeType).toBe(RESOURCE_MIME_TYPE);
    // Omit host-dependent `_meta.ui.domain` so Claude's sandbox validator assigns a valid default origin
    expect(item._meta?.ui?.domain).toBeUndefined();
    expect(item._meta?.ui?.prefersBorder).toBe(false);
    expect(item._meta?.ui?.csp?.resourceDomains).toContain('https://cyberjapandata.gsi.go.jp');
    expect(item._meta?.ui?.csp?.resourceDomains).not.toContain('https://cdn.jsdelivr.net');
  });

  it('dashboard action payloads validate against current Zod input schemas', () => {
    AnalyzeAreaInput.parse({
      prefecture: 'aichi',
      area: '名古屋市中区',
      focus: 'balanced',
      propertyType: 'residential',
    });

    OpenMapDashboardInput.parse({
      prefecture: 'aichi',
      area: '名古屋市中区',
      layer: 'land_price',
    });

    GenerateReportInput.parse({
      prefecture: 'aichi',
      area: '名古屋市中区',
      purpose: 'investment',
      includeCharts: true,
      format: 'markdown',
    });

    ForecastMarketTrendInput.parse({
      prefecture: 'aichi',
      city: '名古屋市中区',
      horizon: '5y',
    });
  });
});
