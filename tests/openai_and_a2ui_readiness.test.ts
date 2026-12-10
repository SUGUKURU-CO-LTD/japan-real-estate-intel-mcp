/**
 * Comprehensive verification for:
 * 1. OpenAI ChatGPT Apps SDK & Directory submission standards (serverInfo, instructions,
 *    tool _meta openai/* keys, zero-wildcard CSP, privacy policy disclosure accuracy, tools/list budget)
 * 2. Google A2UI v0.9 protocol integration (a2ui:// resources, application/a2ui+json,
 *    CallToolResult._meta["org.a2ui/ui"], HTTP catalog endpoint, server-card advertisement,
 *    client-side A2UI engine, prototype-pollution guards, and What-If calculator edge cases)
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import type { Express } from 'express';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps';
import { EXTENSION_ID } from '@modelcontextprotocol/ext-apps/server';
import { createServer } from '../src/server.js';
import {
  A2UI_CATALOG_URI,
  A2UI_DOMAIN_CATALOG_ID,
  A2UI_META_KEY,
  A2UI_MIME_TYPE,
  A2UI_SUPPORTED_TOOLS,
  A2UI_SURFACE_URI_PREFIX,
  A2UI_VERSION,
  A2uiServerMessageSchema,
  type A2uiComponent,
  type A2uiServerMessage,
} from '../src/a2ui/index.js';
import {
  applyA2uiMessages,
  buildCashflowRerunArgs,
  buildFallbackA2uiMessages,
  computeCashflowWhatIf,
  resolveBoundValue,
  resolvePointer,
  setPointerImmutable,
} from '../ui-src/src/a2ui/engine.js';
import { LeveragedCashflowInput } from '../src/schemas.js';
import { extractA2uiPayload, mergeToolResult } from '../ui-src/src/bridge/toolResult.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

function assertValidA2uiGraph(messages: A2uiServerMessage[], label: string): void {
  for (const msg of messages) {
    A2uiServerMessageSchema.parse(msg);
  }
  const createMsg = messages.find((m) => 'createSurface' in m);
  expect(createMsg, `${label}: must include createSurface`).toBeDefined();
  const updateCompMsg = messages.find((m) => 'updateComponents' in m);
  expect(updateCompMsg, `${label}: must include updateComponents`).toBeDefined();

  if (!createMsg || !('createSurface' in createMsg) || !updateCompMsg || !('updateComponents' in updateCompMsg)) {
    return;
  }

  const comps = updateCompMsg.updateComponents.components;
  const byId = new Map<string, A2uiComponent>(comps.map((c) => [c.id, c]));
  expect(byId.size, `${label}: component IDs must be unique`).toBe(comps.length);
  const rootId = createMsg.createSurface.rootId ?? 'root';
  expect(byId.has(rootId), `${label}: rootId must exist`).toBe(true);

  const checkRef = (ref: string | undefined, from: string) => {
    if (!ref) return;
    expect(byId.has(ref), `${label}: dangling ref "${ref}" from "${from}"`).toBe(true);
  };

  for (const c of comps) {
    checkRef(c.child, c.id);
    checkRef(c.templateChildId, c.id);
    checkRef(c.trigger, c.id);
    checkRef(c.content, c.id);
    for (const childId of c.children ?? []) {
      checkRef(childId, c.id);
    }
    for (const tab of c.tabs ?? []) {
      checkRef(tab.child, `${c.id}.tab:${tab.id}`);
    }
  }

  // Acyclic traversal check from rootId
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const dfs = (id: string) => {
    expect(visiting.has(id), `${label}: cycle detected at "${id}"`).toBe(false);
    if (visited.has(id)) return;
    visiting.add(id);
    const node = byId.get(id);
    if (node) {
      if (node.child) dfs(node.child);
      if (node.templateChildId) dfs(node.templateChildId);
      if (node.trigger) dfs(node.trigger);
      if (node.content) dfs(node.content);
      for (const cid of node.children ?? []) dfs(cid);
      for (const tab of node.tabs ?? []) dfs(tab.child);
    }
    visiting.delete(id);
    visited.add(id);
  };
  dfs(rootId);
}

describe('OpenAI Apps SDK & Directory review readiness', () => {
  let client: Client;
  let tools: Awaited<ReturnType<Client['listTools']>>['tools'];

  beforeAll(async () => {
    const server = createServer('free');
    client = new Client(
      { name: 'openai-readiness-test', version: '1.0.0' },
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

  it('exposes rich serverInfo (title, description, websiteUrl, icons) and model instructions', () => {
    const info = client.getServerVersion() as Record<string, unknown> | undefined;
    expect(info?.name).toBe('japan-real-estate-intel-mcp');
    expect(info?.title).toBe('Japan Real Estate Intel');
    expect(info?.websiteUrl).toBe('https://realestate-mcp.jp');
    expect(typeof info?.description).toBe('string');
    const icons = info?.icons as Array<{ src: string; mimeType?: string }> | undefined;
    expect(Array.isArray(icons)).toBe(true);
    expect(icons?.some((i) => i.src.endsWith('/assets/logo.svg'))).toBe(true);
    expect(icons?.some((i) => i.src.endsWith('/assets/logo-512.png'))).toBe(true);

    const instructions = client.getInstructions();
    expect(typeof instructions).toBe('string');
    expect(instructions).toContain('10 major Japanese prefectures');
    expect(instructions).toContain('read-only');
    expect(instructions).not.toContain('Japan Real Estate Intel MCP');

    // Tool descriptions must match actual external API disclosures in privacy-policy.html
    const analyzeTool = tools.find((t) => t.name === 'analyze_area');
    expect(analyzeTool?.description).toContain('Google Maps');
    expect(analyzeTool?.description).not.toContain('Gemini');
    expect(analyzeTool?.description).not.toContain('MLIT');
  });

  it('keeps tools/list under 48,000 bytes while carrying MCP Apps, OpenAI Apps SDK, and A2UI v0.9 _meta on all 13 UI tools', () => {
    const bytes = Buffer.byteLength(JSON.stringify({ tools }), 'utf-8');
    expect(tools).toHaveLength(16);
    expect(bytes).toBeLessThanOrEqual(48_000);

    for (const toolName of A2UI_SUPPORTED_TOOLS) {
      const tool = tools.find((t) => t.name === toolName);
      expect(tool, `Missing UI tool ${toolName}`).toBeDefined();
      const meta = (tool?._meta ?? {}) as Record<string, unknown>;

      // MCP Apps standard
      expect((meta.ui as { resourceUri?: string; visibility?: string[] })?.resourceUri).toBe(
        'ui://japan-real-estate-intel/dashboard',
      );
      expect((meta.ui as { visibility?: string[] })?.visibility).toEqual(['model', 'app']);

      // OpenAI Apps SDK compatibility keys
      expect(meta['openai/outputTemplate']).toBe('ui://japan-real-estate-intel/dashboard');
      expect(meta['openai/widgetAccessible']).toBe(true);
      const invoking = meta['openai/toolInvocation/invoking'];
      const invoked = meta['openai/toolInvocation/invoked'];
      expect(typeof invoking).toBe('string');
      expect(typeof invoked).toBe('string');
      expect((invoking as string).length).toBeLessThanOrEqual(64);
      expect((invoked as string).length).toBeLessThanOrEqual(64);

      // A2UI v0.9 extension metadata
      const a2uiMeta = meta[A2UI_META_KEY] as {
        version?: string;
        resourceUri?: string;
        mimeType?: string;
      };
      expect(a2uiMeta?.version).toBe(A2UI_VERSION);
      expect(a2uiMeta?.resourceUri).toBe(`${A2UI_SURFACE_URI_PREFIX}${toolName}`);
      expect(a2uiMeta?.mimeType).toBe(A2UI_MIME_TYPE);
    }
  });

  it('dashboard UI resource declares both _meta.ui and OpenAI widgetCSP with zero wildcards', async () => {
    const res = await client.readResource({ uri: 'ui://japan-real-estate-intel/dashboard' });
    const item = res.contents[0] as {
      mimeType?: string;
      _meta?: Record<string, unknown>;
    };
    expect(item.mimeType).toBe(RESOURCE_MIME_TYPE);

    const uiMeta = item._meta?.ui as {
      csp?: { resourceDomains?: string[]; connectDomains?: string[] };
      domain?: string;
      prefersBorder?: boolean;
    };
    // Omit host-dependent `_meta.ui.domain` so Claude's sandbox validator does not reject custom origins
    expect(uiMeta?.domain).toBeUndefined();
    expect(uiMeta?.prefersBorder).toBe(false);
    expect(uiMeta?.csp?.resourceDomains).toEqual(['https://cyberjapandata.gsi.go.jp']);
    expect(uiMeta?.csp?.connectDomains).toEqual(['https://cyberjapandata.gsi.go.jp']);

    const oaiCsp = item._meta?.['openai/widgetCSP'] as {
      resource_domains?: string[];
      connect_domains?: string[];
    };
    expect(oaiCsp?.resource_domains).toEqual(['https://cyberjapandata.gsi.go.jp']);
    expect(oaiCsp?.connect_domains).toEqual(['https://cyberjapandata.gsi.go.jp']);
    for (const d of [...(oaiCsp?.resource_domains ?? []), ...(oaiCsp?.connect_domains ?? [])]) {
      expect(d, `CSP domain "${d}" must not contain wildcards`).not.toContain('*');
    }

    expect(item._meta?.['openai/widgetDomain']).toBe('https://realestate-mcp.jp');
    expect(item._meta?.['openai/widgetPrefersBorder']).toBe(false);
    expect(typeof item._meta?.['openai/widgetDescription']).toBe('string');
    expect(String(item._meta?.['openai/widgetDescription'])).toContain('A2UI');
  });

  it('privacy-policy.html accurately matches actual third-party services and legal operator name', () => {
    const html = readFileSync(join(ROOT, 'ui', 'privacy-policy.html'), 'utf-8');
    expect(html).toContain('スグクル株式会社');
    expect(html).not.toContain('株式会社スグクル');
    expect(html).toContain('discover_opportunities');
    expect(html).toContain('fred.stlouisfed.org');
    expect(html).toContain('cyberjapandata.gsi.go.jp');
    expect(html).not.toContain('OpenStreetMap Overpass');
    expect(html).not.toContain('tile.openstreetmap.org');
    expect(html).not.toContain('such as <code>analyze_area</code> and <code>generate_area_report</code> are sent to Google');
  });
});

describe('A2UI v0.9 MCP resources, tool result surfaces, HTTP catalog & client engine', () => {
  let client: Client;
  let app: Express;

  beforeAll(async () => {
    const server = createServer('free', 'ephemeral:a2ui-readiness-test');
    client = new Client({ name: 'a2ui-test', version: '1.0.0' });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(st), client.connect(ct)]);

    const mod = await import('../src/http.js');
    if (mod.httpServer) mod.httpServer.close();
    app = mod.app;
  });

  afterAll(async () => {
    await client.close();
  });

  it('serves a2ui:// catalog resource and valid A2UI v0.9 templates for all 13 UI tools', async () => {
    const catalogRes = await client.readResource({ uri: A2UI_CATALOG_URI });
    const catalogJson = JSON.parse(
      (catalogRes.contents[0] as { text?: string }).text ?? '{}',
    ) as { version?: string; catalogId?: string; components?: Record<string, unknown> };
    expect(catalogJson.version).toBe(A2UI_VERSION);
    expect(catalogJson.catalogId).toBe(A2UI_DOMAIN_CATALOG_ID);
    expect(catalogJson.components).toHaveProperty('MetricCard');
    expect(catalogJson.components).toHaveProperty('ScoreBar');
    expect(catalogJson.components).toHaveProperty('DataTable');
    expect(catalogJson.components).toHaveProperty('Tabs');
    expect(catalogJson.components).toHaveProperty('Slider');

    for (const toolName of A2UI_SUPPORTED_TOOLS) {
      const res = await client.readResource({ uri: `${A2UI_SURFACE_URI_PREFIX}${toolName}` });
      const content = res.contents[0] as { mimeType?: string; text?: string };
      expect(content.mimeType).toBe(A2UI_MIME_TYPE);
      const msgs = JSON.parse(content.text ?? '[]') as A2uiServerMessage[];
      assertValidA2uiGraph(msgs, `template:${toolName}`);
    }

    // Edge case: unsupported tool slug returns clean JSON error without throwing
    const badRes = await client.readResource({ uri: `${A2UI_SURFACE_URI_PREFIX}nonexistent_tool` });
    const badText = (badRes.contents[0] as { text?: string }).text ?? '';
    expect(JSON.parse(badText)).toHaveProperty('error');
  });

  it('emits valid A2UI v0.9 messages in CallToolResult._meta["org.a2ui/ui"] across all 13 UI tools', async () => {
    const cases: Array<{ name: string; args: Record<string, unknown>; expectedPointer: string }> = [
      {
        name: 'analyze_area',
        args: { prefecture: 'Tokyo', area: 'Shinjuku' },
        expectedPointer: '/compositeScore',
      },
      {
        name: 'assess_property_risk',
        args: { address: '東京都港区六本木' },
        expectedPointer: '/overallRiskScore',
      },
      {
        name: 'evaluate_store_location',
        args: { prefecture: '愛知県', city: '名古屋市中区', storeType: 'cafe', includeMarkdown: false },
        expectedPointer: '/overallScore',
      },
      {
        name: 'discover_opportunities',
        args: { prefecture: '愛知県', goal: 'investment', limit: 3 },
        expectedPointer: '/cards/length',
      },
      {
        name: 'get_real_estate_macro_snapshot',
        args: { prefecture: '東京都', includeExternalSeries: false },
        expectedPointer: '/prefectureDisplay',
      },
      {
        name: 'detect_arbitrage_signals',
        args: { prefecture: '愛知県', limit: 5 },
        expectedPointer: '/scannedCities',
      },
      {
        name: 'review_purchase_recommendation',
        args: { prefecture: '東京都', city: '新宿区', askingPrice: 60_000_000, currentAnnualRent: 3_600_000 },
        expectedPointer: '/overallScore',
      },
      {
        name: 'simulate_leveraged_cashflow',
        args: {
          prefecture: '福岡県',
          city: '福岡市博多区',
          askingPrice: 50_000_000,
          annualRent: 3_600_000,
          loan: { ltvPct: 75, interestRatePct: 2.0, termYears: 25 },
        },
        expectedPointer: '/summaryKpis/tenYearIrrPct',
      },
      {
        name: 'compare_prefectures',
        args: { prefectures: ['Tokyo', 'Osaka'] },
        expectedPointer: '/bestFor/investment',
      },
      {
        name: 'forecast_market_trend',
        args: { prefecture: '東京都', city: '新宿区', horizon: '5y' },
        expectedPointer: '/priceCagrPct',
      },
      {
        name: 'optimize_portfolio',
        args: {
          properties: [
            { name: 'テストA', prefecture: '愛知県', city: '名古屋市中区', purchasePriceJpy: 35_000_000, annualRentJpy: 2_100_000, propertyType: 'residential' },
            { name: 'テストB', prefecture: '東京都', city: '新宿区', purchasePriceJpy: 70_000_000, annualRentJpy: 4_200_000, propertyType: 'office' },
          ],
        },
        expectedPointer: '/totalAssetsJpy',
      },
      {
        name: 'check_zoning',
        args: { prefecture: '大阪府', city: '大阪市北区' },
        expectedPointer: '/primaryZoneType',
      },
      {
        name: 'open_map_dashboard',
        args: { prefecture: '大阪府', area: '大阪市北区', layer: 'land_price' },
        expectedPointer: '/prefecture',
      },
    ];

    expect(cases.map((c) => c.name).sort()).toEqual([...A2UI_SUPPORTED_TOOLS].sort());

    for (const tc of cases) {
      const result = await client.callTool({ name: tc.name, arguments: tc.args });
      expect(result.isError).not.toBe(true);
      const a2ui = extractA2uiPayload(result);
      expect(a2ui, `${tc.name} must attach _meta["org.a2ui/ui"]`).not.toBeNull();
      assertValidA2uiGraph(a2ui!.messages as A2uiServerMessage[], `callTool:${tc.name}`);

      const surface = applyA2uiMessages(a2ui!.messages);
      expect(surface).not.toBeNull();
      expect(surface?.deleted).toBe(false);
      expect(resolvePointer(surface?.dataModel, tc.expectedPointer)).toBeDefined();

      // Verify every non-optional bound pointer in the emitted A2UI graph resolves against real tool output
      for (const comp of surface!.components.values()) {
        if (comp.hideIfMissing) continue;
        for (const field of ['text', 'value'] as const) {
          const bound = comp[field];
          if (bound && typeof bound === 'object' && 'path' in bound && bound.path.startsWith('/')) {
            // Optional external-only macro policyRate is null when includeExternalSeries=false
            if (tc.name === 'get_real_estate_macro_snapshot' && bound.path === '/policyRate/latestRatePct') {
              continue;
            }
            expect(
              resolvePointer(surface!.dataModel, bound.path),
              `${tc.name}:${comp.id}.${field} (${bound.path}) must resolve`,
            ).not.toBeUndefined();
          }
        }
        if (comp.boundPath) {
          expect(
            resolvePointer(surface!.dataModel, comp.boundPath),
            `${tc.name}:${comp.id}.boundPath (${comp.boundPath}) must resolve`,
          ).not.toBeUndefined();
        }
      }
    }
  });

  it('exposes GET & OPTIONS /a2ui/v0_9/catalog.json with CORS * and advertises A2UI v0.9 + dual icons in server-card.json', async () => {
    const optRes = await request(app)
      .options('/a2ui/v0_9/catalog.json')
      .set('Host', 'realestate-mcp.jp');
    expect(optRes.status).toBe(204);
    expect(optRes.headers['access-control-allow-origin']).toBe('*');

    const catRes = await request(app)
      .get('/a2ui/v0_9/catalog.json')
      .set('Host', 'realestate-mcp.jp');
    expect(catRes.status).toBe(200);
    expect(catRes.headers['access-control-allow-origin']).toBe('*');
    expect(catRes.body.version).toBe(A2UI_VERSION);
    expect(catRes.body.catalogId).toBe(A2UI_DOMAIN_CATALOG_ID);

    const cardRes = await request(app)
      .get('/.well-known/mcp/server-card.json')
      .set('Host', 'realestate-mcp.jp');
    expect(cardRes.status).toBe(200);
    expect(cardRes.body.capabilities?.ui?.openaiAppsSdk).toBe(true);
    expect(cardRes.body.capabilities?.ui?.a2ui?.version).toBe(A2UI_VERSION);
    expect(cardRes.body.capabilities?.ui?.a2ui?.mimeType).toBe(A2UI_MIME_TYPE);
    const icons = cardRes.body.icons as Array<{ src: string }>;
    expect(icons.some((i) => i.src.endsWith('/assets/logo.svg'))).toBe(true);
    expect(icons.some((i) => i.src.endsWith('/assets/logo-512.png'))).toBe(true);

    // Claude Interactive Connectors carousel screenshots served over HTTPS from our domain
    for (const file of [
      'area-analysis-widget.png',
      'inline-widget.png',
      'dashboard-overview.png',
      'investment-mode.png',
      'comparison-mode.png',
    ]) {
      const shotRes = await request(app).get(`/screenshots/${file}`);
      expect(shotRes.status, `/screenshots/${file}`).toBe(200);
      expect(shotRes.headers['content-type']).toContain('image/png');
    }
  });

  it('client A2UI engine handles standard v0.9 plain literals, optional rootId, OpenAI callTool shapes, prototype guards & exact annual What-If math', () => {
    const model = { summaryKpis: { initialEquity: 12_500_000, loanAmount: 37_500_000, ltvPct: 75, year1Noi: 3_420_000 }, assumptions: { termYears: 25, interestRatePct: 2.0 } };

    // Standard A2UI v0.9 plain primitive bound values must resolve without crashing
    expect(resolveBoundValue('Plain v0.9 text', model)).toBe('Plain v0.9 text');
    expect(resolveBoundValue(42, model)).toBe(42);
    expect(resolveBoundValue(true, model)).toBe(true);

    // Standard A2UI v0.9 createSurface without explicit rootId defaults to "root"
    const v09Minimal = applyA2uiMessages([
      { version: A2UI_VERSION, createSurface: { surfaceId: 's1', catalogId: A2UI_DOMAIN_CATALOG_ID } },
      { version: A2UI_VERSION, updateComponents: { surfaceId: 's1', components: [{ id: 'root', component: 'Text', text: 'Hello v0.9' }] } },
    ]);
    expect(v09Minimal?.rootId).toBe('root');
    expect(v09Minimal?.components.has('root')).toBe(true);

    // OpenAI window.openai.callTool return shapes (`result` + `meta`) normalize cleanly
    const oaiMerged = mergeToolResult({ result: JSON.stringify({ prefecture: '東京都', compositeScore: 88 }) });
    expect(oaiMerged).toEqual({ prefecture: '東京都', compositeScore: 88 });
    const oaiExtracted = extractA2uiPayload({
      meta: {
        'org.a2ui/ui': {
          version: A2UI_VERSION,
          surfaceId: 'rei-analyze_area',
          catalogId: A2UI_DOMAIN_CATALOG_ID,
          mimeType: A2UI_MIME_TYPE,
          messages: [{ version: A2UI_VERSION, createSurface: { surfaceId: 'rei-analyze_area', catalogId: A2UI_DOMAIN_CATALOG_ID } }],
        },
      },
    });
    expect(oaiExtracted?.surfaceId).toBe('rei-analyze_area');

    // Prototype pollution attempts must resolve to undefined and never mutate Object.prototype
    expect(resolvePointer(model, '/__proto__/toString')).toBeUndefined();
    expect(resolvePointer(model, '/constructor/prototype')).toBeUndefined();
    const afterPoison = setPointerImmutable(model, '/__proto__/polluted', 'yes');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(afterPoison).toBe(model);

    // Exact baseline parity with server-side annual equal-payment amortization (¥1,920,766)
    const baseline = computeCashflowWhatIf(model, 75, 2.0);
    expect(baseline).not.toBeNull();
    expect(baseline!.annualDebtService).toBe(1_920_766);

    // Normal leveraged What-If at higher interest rate
    const higherRate = computeCashflowWhatIf(model, 75, 4.0);
    expect(higherRate).not.toBeNull();
    expect(higherRate!.annualDebtService).toBeGreaterThan(2_300_000);
    expect(higherRate!.estDscr).toBeGreaterThan(1.0);

    // Zero-LTV (all-cash) edge case
    const allCash = computeCashflowWhatIf(model, 0, 2.0);
    expect(allCash).not.toBeNull();
    expect(allCash!.annualDebtService).toBe(0);
    expect(allCash!.estDscr).toBeNull();
    expect(allCash!.estCocPct).toBe(6.8);

    // Zero-interest edge case
    const zeroRate = computeCashflowWhatIf(model, 50, 0);
    expect(zeroRate).not.toBeNull();
    expect(zeroRate!.annualDebtService).toBe(1_000_000);

    // Missing KPIs edge case
    expect(computeCashflowWhatIf({}, 70, 2.0)).toBeNull();

    // Fallback builder for simulate_leveraged_cashflow emits Tabs with whatif tab so What-If preview works
    const fallbackCf = buildFallbackA2uiMessages('simulate_leveraged_cashflow', model);
    const fallbackCfState = applyA2uiMessages(fallbackCf);
    expect(fallbackCfState?.components.has('cf_tabs')).toBe(true);
    expect(fallbackCfState?.components.has('slider_ltv')).toBe(true);

    // Fallback builder for unknown tool produces valid A2UI v0.9 messages
    const fallback = buildFallbackA2uiMessages('custom_unknown_tool', { foo: 'bar' });
    const fallbackState = applyA2uiMessages(fallback);
    expect(fallbackState?.surfaceId).toBe('rei-custom_unknown_tool');
    expect(fallbackState?.components.has('root')).toBe(true);

    // Live What-If cashflow rerun args builder: preserves lastArgs, drops stale fixed loanAmount,
    // and passes strict LeveragedCashflowInput Zod validation even when lastArgs is absent
    const rerunWithArgs = buildCashflowRerunArgs(
      { prefecture: '愛知県', city: '名古屋市中区', ...model },
      {
        prefecture: 'Aichi',
        city: 'Naka-ku, Nagoya',
        askingPrice: 50_000_000,
        annualRent: 3_800_000,
        loan: { ltvPct: 75, loanAmount: 37_500_000, interestRatePct: 2.0, termYears: 25 },
      },
      80,
      2.5,
    );
    expect(rerunWithArgs).not.toBeNull();
    expect((rerunWithArgs?.loan as Record<string, unknown>)?.loanAmount).toBeUndefined();
    expect((rerunWithArgs?.loan as Record<string, unknown>)?.ltvPct).toBe(80);
    expect((rerunWithArgs?.loan as Record<string, unknown>)?.interestRatePct).toBe(2.5);
    expect(LeveragedCashflowInput.safeParse(rerunWithArgs).success).toBe(true);

    // Fallback reconstruction strictly from structuredContent when host omits toolInput
    const rerunFromResultOnly = buildCashflowRerunArgs(
      {
        prefecture: '東京都',
        city: '新宿区',
        summaryKpis: { initialEquity: 15_000_000, loanAmount: 45_000_000, ltvPct: 75, year1Noi: 3_600_000 },
        assumptions: { simulationYears: 10, termYears: 25, vacancyRate: 5, paymentType: 'equal_payment' },
        yearlyRows: [{ grossRent: 4_200_000, operatingExpense: 300_000, propertyTax: 90_000 }],
      },
      undefined,
      65,
      1.75,
    );
    expect(rerunFromResultOnly).not.toBeNull();
    expect(rerunFromResultOnly?.askingPrice).toBe(60_000_000);
    expect(rerunFromResultOnly?.annualRent).toBe(4_200_000);
    expect(rerunFromResultOnly?.vacancyRate).toBe(0.05);
    expect(LeveragedCashflowInput.safeParse(rerunFromResultOnly).success).toBe(true);

    // Missing required context returns null safely
    expect(buildCashflowRerunArgs({}, undefined, 70, 2.0)).toBeNull();
  });
});
