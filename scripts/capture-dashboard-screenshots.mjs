#!/usr/bin/env node
/**
 * Capture clean dashboard & inline A2UI widget screenshots for README and directory listings
 * (Claude Interactive Connectors & OpenAI Apps Directory).
 *
 * Guidelines honored:
 * - 5 PNGs (within Claude's 3-5 screenshot requirement), every image >= 1000px wide
 * - Pure interactive app UI only (no chat prompt bars or fake host chrome)
 *
 * Requires: pnpm exec playwright install chromium (one-time)
 * Usage: pnpm run build:ui && pnpm run screenshots
 */
import { chromium } from 'playwright';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { resolve, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(__dirname, '../docs/screenshots');
const UI_ROOT = resolve(__dirname, '../ui');
const PORT = Number(process.env.SCREENSHOT_PORT ?? 3847);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const SAMPLE_CASHFLOW_RESULT = {
  prefecture: '愛知県',
  city: '名古屋市中区',
  summary:
    '愛知県 名古屋市中区（物件価格 ¥50,000,000 / LTV 75% / 金利 2.0%）の10年間レバレッジ試算: 1年目DSCR 1.48x、1年目CoC利回り 6.2%、10年税引後IRR 9.4%、エクイティ倍率 1.85x。',
  summaryKpis: {
    initialEquity: 12500000,
    loanAmount: 37500000,
    ltvPct: 75.0,
    year1Noi: 3150000,
    annualDebtServiceYear1: 1920766,
    year1Dscr: 1.48,
    year1CashOnCashPct: 6.2,
    tenYearIrrPct: 9.4,
    equityMultiple: 1.85,
  },
  assumptions: {
    simulationYears: 10,
    interestRatePct: 2.0,
    termYears: 25,
    vacancyRate: 5,
    paymentType: 'equal_payment',
  },
  sensitivity: [
    { label: 'ベース (2.0% / 空室5%)', tenYearIrrPct: 9.4, minDscr: 1.48 },
    { label: '金利+1.0% (3.0%)', tenYearIrrPct: 7.8, minDscr: 1.29 },
    { label: '空室+5% (10%)', tenYearIrrPct: 8.1, minDscr: 1.36 },
  ],
  redFlags: [],
  attribution: '出典: 国土交通省 地価公示・不動産情報ライブラリ、総務省統計局 e-Stat',
};

const SAMPLE_CASHFLOW_A2UI_META = {
  'org.a2ui/ui': {
    version: 'v0.9',
    surfaceId: 'rei-simulate_leveraged_cashflow',
    catalogId: 'https://realestate-mcp.jp/a2ui/v0_9/catalog.json',
    mimeType: 'application/a2ui+json',
    messages: [
      {
        version: 'v0.9',
        createSurface: {
          surfaceId: 'rei-simulate_leveraged_cashflow',
          catalogId: 'https://realestate-mcp.jp/a2ui/v0_9/catalog.json',
          rootId: 'root',
        },
      },
      {
        version: 'v0.9',
        updateComponents: {
          surfaceId: 'rei-simulate_leveraged_cashflow',
          components: [
            { id: 'root', component: 'Card', child: 'root_col' },
            { id: 'root_col', component: 'Column', children: ['header_row', 'summary_text', 'cf_tabs', 'actions_row'], gap: 'md' },
            { id: 'header_row', component: 'Row', children: ['header_title'], gap: 'sm' },
            { id: 'header_title', component: 'Text', text: { literalString: '💰 レバレッジキャッシュフロー分析' }, textEn: { literalString: '💰 Leveraged Cashflow Simulation' }, usageHint: 'h3' },
            { id: 'summary_text', component: 'Text', text: { path: '/summary' }, usageHint: 'body' },
            {
              id: 'cf_tabs',
              component: 'Tabs',
              tabs: [
                { id: 'kpis', title: { literalString: '収益KPI' }, titleEn: { literalString: 'KPI Summary' }, child: 'kpi_grid' },
                { id: 'whatif', title: { literalString: '感応度・What-If' }, titleEn: { literalString: 'Sensitivity & What-If' }, child: 'tab_whatif' },
              ],
            },
            { id: 'kpi_grid', component: 'Row', columns: 2, gap: 'sm', children: ['kpi_equity', 'kpi_ltv', 'kpi_dscr', 'kpi_coc', 'kpi_irr', 'kpi_em'] },
            { id: 'kpi_equity', component: 'MetricCard', label: { literalString: '自己資金' }, labelEn: { literalString: 'Initial Equity' }, value: { path: '/summaryKpis/initialEquity' }, format: 'currency-jpy' },
            { id: 'kpi_ltv', component: 'MetricCard', label: { literalString: 'LTV' }, labelEn: { literalString: 'LTV' }, value: { path: '/summaryKpis/ltvPct' }, format: 'percent' },
            { id: 'kpi_dscr', component: 'MetricCard', label: { literalString: '1年目DSCR' }, labelEn: { literalString: 'Year-1 DSCR' }, value: { path: '/summaryKpis/year1Dscr' }, format: 'number', tone: 'good-high' },
            { id: 'kpi_coc', component: 'MetricCard', label: { literalString: '1年目CoC利回り' }, labelEn: { literalString: 'Year-1 CoC' }, value: { path: '/summaryKpis/year1CashOnCashPct' }, format: 'percent', tone: 'good-high' },
            { id: 'kpi_irr', component: 'MetricCard', label: { literalString: '10年IRR' }, labelEn: { literalString: '10Y IRR' }, value: { path: '/summaryKpis/tenYearIrrPct' }, format: 'percent', tone: 'good-high' },
            { id: 'kpi_em', component: 'MetricCard', label: { literalString: 'エクイティ倍率' }, labelEn: { literalString: 'Equity Multiple' }, value: { path: '/summaryKpis/equityMultiple' }, format: 'number', tone: 'good-high' },
            { id: 'tab_whatif', component: 'Column', gap: 'sm', children: ['slider_ltv', 'slider_rate', 'sensitivity_table'] },
            { id: 'slider_ltv', component: 'Slider', label: { literalString: 'LTV シミュレーション' }, labelEn: { literalString: 'What-If LTV' }, boundPath: '/summaryKpis/ltvPct', min: 0, max: 95, step: 5, unit: '%', action: { event: { name: 'update_what_if', context: { field: 'ltvPct' } } } },
            { id: 'slider_rate', component: 'Slider', label: { literalString: '金利 シミュレーション' }, labelEn: { literalString: 'What-If Interest Rate' }, boundPath: '/assumptions/interestRatePct', min: 0.5, max: 6.0, step: 0.25, unit: '%', action: { event: { name: 'update_what_if', context: { field: 'interestRatePct' } } } },
            {
              id: 'sensitivity_table',
              component: 'DataTable',
              caption: { literalString: '金利・空室率 感応度分析' },
              captionEn: { literalString: 'Rate & Vacancy Sensitivity Matrix' },
              itemsPath: '/sensitivity',
              columnsDef: [
                { key: 'label', label: 'シナリオ', labelEn: 'Scenario' },
                { key: 'tenYearIrrPct', label: '10年IRR', labelEn: '10Y IRR', format: 'percent', align: 'right' },
                { key: 'minDscr', label: '最低DSCR', labelEn: 'Min DSCR', format: 'number', align: 'right' },
              ],
            },
            { id: 'actions_row', component: 'Row', gap: 'sm', wrap: true, children: ['btn_open_map', 'btn_follow_up', 'methodology_modal'] },
            { id: 'methodology_modal', component: 'Modal', label: { literalString: '前提・出典' }, labelEn: { literalString: 'Assumptions & Sources' }, trigger: 'btn_methodology', content: 'methodology_body' },
            { id: 'btn_methodology', component: 'Button', label: { literalString: '出典・注記' }, labelEn: { literalString: 'Sources' }, icon: 'ℹ️', variant: 'ghost' },
            { id: 'methodology_body', component: 'Text', text: { path: '/attribution' }, usageHint: 'body' },
            { id: 'btn_open_map', component: 'Button', label: { literalString: '地図で開く' }, labelEn: { literalString: 'Open on Map' }, icon: '🗺️', variant: 'primary', action: { event: { name: 'open_map', context: { layer: 'land_price' } } } },
            { id: 'btn_follow_up', component: 'Button', label: { literalString: 'この結果を深掘り' }, labelEn: { literalString: 'Ask Follow-up' }, icon: '💬', variant: 'ghost', action: { event: { name: 'follow_up', context: { promptJa: '金利上昇時の耐性を分析してください。', promptEn: 'Analyze rate hike stress resilience.' } } } },
          ],
        },
      },
      {
        version: 'v0.9',
        updateDataModel: {
          surfaceId: 'rei-simulate_leveraged_cashflow',
          path: '/',
          value: SAMPLE_CASHFLOW_RESULT,
        },
      },
    ],
  },
};

const SAMPLE_ANALYZE_AREA_RESULT = {
  prefecture: '東京都',
  area: '新宿区',
  focus: 'investment',
  tier: 'Tier A',
  compositeScore: 84,
  investmentScore: 86,
  riskScore: 31,
  landPricePerSqm: 2150000,
  priceChangeRate: 5.4,
  vacancyRate: 9.8,
  summary:
    '東京都 新宿区（投資重視視点）: 総合スコア 84/100（Tier A）。地価トレンド +5.4%/年、主要ハブへの通勤アクセスと流動性が極めて高い中核エリア。',
  axes: [
    { label: '地価成長・流動性', score: 91, rawValue: '+5.4% YoY' },
    { label: '交通・通勤アクセス', score: 96, rawValue: '東京駅 14分' },
    { label: '賃貸需給・空室耐性', score: 82, rawValue: '空室率 9.8%' },
    { label: '災害安全性', score: 69, rawValue: 'リスク 31/100' },
    { label: '商業・生活利便', score: 93, rawValue: '都心商業集積' },
  ],
  keyInsights: ['主要ターミナル直結で高い賃貸需要を維持', '公示地価は直近3年連続で上昇トレンド'],
  commuteDestinations: [
    { name: '東京駅', estimatedTimeMin: 14, distanceKm: 6.4 },
    { name: '渋谷駅', estimatedTimeMin: 7, distanceKm: 3.4 },
  ],
  attribution: '出典: 国土交通省 地価公示・不動産情報ライブラリ、総務省統計局 e-Stat、国土地理院',
};

const SAMPLE_ANALYZE_AREA_A2UI_META = {
  'org.a2ui/ui': {
    version: 'v0.9',
    surfaceId: 'rei-analyze_area',
    catalogId: 'https://realestate-mcp.jp/a2ui/v0_9/catalog.json',
    mimeType: 'application/a2ui+json',
    messages: [
      {
        version: 'v0.9',
        createSurface: {
          surfaceId: 'rei-analyze_area',
          catalogId: 'https://realestate-mcp.jp/a2ui/v0_9/catalog.json',
          rootId: 'root',
        },
      },
      {
        version: 'v0.9',
        updateComponents: {
          surfaceId: 'rei-analyze_area',
          components: [
            { id: 'root', component: 'Card', child: 'root_col' },
            { id: 'root_col', component: 'Column', children: ['header_row', 'summary_text', 'focus_picker', 'main_tabs', 'actions_row'], gap: 'md' },
            { id: 'header_row', component: 'Row', children: ['header_title', 'header_badge'], gap: 'sm' },
            { id: 'header_title', component: 'Text', text: { literalString: '🏆 エリア総合分析 — 東京都 新宿区' }, textEn: { literalString: '🏆 Area Intelligence — Shinjuku, Tokyo' }, usageHint: 'h3' },
            { id: 'header_badge', component: 'Badge', text: { path: '/tier' }, variant: 'info' },
            { id: 'summary_text', component: 'Text', text: { path: '/summary' }, usageHint: 'body' },
            {
              id: 'focus_picker',
              component: 'ChoicePicker',
              label: { literalString: '分析視点' },
              labelEn: { literalString: 'Scoring Focus' },
              boundPath: '/focus',
              options: [
                { value: 'balanced', label: { literalString: 'バランス' }, labelEn: { literalString: 'Balanced' } },
                { value: 'investment', label: { literalString: '投資重視' }, labelEn: { literalString: 'Investment' } },
                { value: 'family', label: { literalString: 'ファミリー' }, labelEn: { literalString: 'Family' } },
                { value: 'corporate', label: { literalString: '法人・商業' }, labelEn: { literalString: 'Corporate' } },
              ],
              action: { event: { name: 'call_tool', context: { toolName: 'analyze_area', paramKey: 'focus' } } },
            },
            {
              id: 'main_tabs',
              component: 'Tabs',
              tabs: [
                { id: 'overview', title: { literalString: 'KPI・5軸' }, titleEn: { literalString: 'KPIs & Axes' }, child: 'tab_overview' },
                { id: 'insights', title: { literalString: 'インサイト・通勤' }, titleEn: { literalString: 'Insights & Transit' }, child: 'tab_insights' },
              ],
            },
            { id: 'tab_overview', component: 'Column', children: ['kpi_grid', 'axes_title', 'axes_list'], gap: 'sm' },
            { id: 'kpi_grid', component: 'Row', columns: 3, gap: 'sm', children: ['kpi_composite', 'kpi_investment', 'kpi_risk', 'kpi_price', 'kpi_change', 'kpi_vacancy'] },
            { id: 'kpi_composite', component: 'MetricCard', label: { literalString: '総合スコア' }, labelEn: { literalString: 'Composite Score' }, value: { path: '/compositeScore' }, format: 'score', tone: 'good-high' },
            { id: 'kpi_investment', component: 'MetricCard', label: { literalString: '投資スコア' }, labelEn: { literalString: 'Investment Score' }, value: { path: '/investmentScore' }, format: 'score', tone: 'good-high' },
            { id: 'kpi_risk', component: 'MetricCard', label: { literalString: '災害リスク' }, labelEn: { literalString: 'Hazard Risk' }, value: { path: '/riskScore' }, format: 'score', tone: 'good-low' },
            { id: 'kpi_price', component: 'MetricCard', label: { literalString: '平均地価(㎡)' }, labelEn: { literalString: 'Land Price (/sqm)' }, value: { path: '/landPricePerSqm' }, format: 'currency-jpy' },
            { id: 'kpi_change', component: 'MetricCard', label: { literalString: '地価変化率' }, labelEn: { literalString: 'Price YoY' }, value: { path: '/priceChangeRate' }, format: 'percent', tone: 'good-high' },
            { id: 'kpi_vacancy', component: 'MetricCard', label: { literalString: '空き家率' }, labelEn: { literalString: 'Vacancy Rate' }, value: { path: '/vacancyRate' }, format: 'percent', tone: 'good-low' },
            { id: 'axes_title', component: 'Text', text: { literalString: '5軸評価' }, textEn: { literalString: '5-Axis Breakdown' }, usageHint: 'caption' },
            { id: 'axes_list', component: 'List', itemsPath: '/axes', templateChildId: 'axis_bar_tpl', limit: 5 },
            { id: 'axis_bar_tpl', component: 'ScoreBar', label: { path: 'label' }, value: { path: 'score' }, subtitle: { path: 'rawValue' }, tone: 'good-high' },
            { id: 'tab_insights', component: 'Column', children: ['insights_list'], gap: 'sm' },
            { id: 'insights_list', component: 'List', itemsPath: '/keyInsights', templateChildId: 'insight_text_tpl', limit: 4 },
            { id: 'insight_text_tpl', component: 'Text', text: { path: '.' }, usageHint: 'body' },
            { id: 'actions_row', component: 'Row', gap: 'sm', wrap: true, children: ['btn_open_map', 'btn_check_risk', 'btn_follow_up', 'methodology_modal'] },
            { id: 'methodology_modal', component: 'Modal', label: { literalString: '算出根拠・出典' }, labelEn: { literalString: 'Methodology & Sources' }, trigger: 'btn_methodology', content: 'methodology_body' },
            { id: 'btn_methodology', component: 'Button', label: { literalString: '出典' }, labelEn: { literalString: 'Sources' }, icon: 'ℹ️', variant: 'ghost' },
            { id: 'methodology_body', component: 'Text', text: { path: '/attribution' }, usageHint: 'body' },
            { id: 'btn_open_map', component: 'Button', label: { literalString: '地図で開く' }, labelEn: { literalString: 'Open on Map' }, icon: '🗺️', variant: 'primary', action: { event: { name: 'open_map', context: { layer: 'land_price' } } } },
            { id: 'btn_check_risk', component: 'Button', label: { literalString: '災害リスク詳細' }, labelEn: { literalString: 'Inspect Hazards' }, icon: '🛡️', variant: 'secondary', action: { event: { name: 'call_tool', context: { toolName: 'assess_property_risk' } } } },
            { id: 'btn_follow_up', component: 'Button', label: { literalString: 'この結果を深掘り' }, labelEn: { literalString: 'Ask Follow-up' }, icon: '💬', variant: 'ghost', action: { event: { name: 'follow_up', context: { promptJa: '深掘りしてください', promptEn: 'Deep dive.' } } } },
          ],
        },
      },
      {
        version: 'v0.9',
        updateDataModel: {
          surfaceId: 'rei-analyze_area',
          path: '/',
          value: SAMPLE_ANALYZE_AREA_RESULT,
        },
      },
    ],
  },
};

function buildCleanWidgetHostHtml({ toolName, toolDescription, payload, meta, theme = 'dark', locale = 'ja-JP', iframeHeight = 680 }) {
  return `<!DOCTYPE html>
<html lang="${locale.startsWith('en') ? 'en' : 'ja'}">
<head>
<meta charset="UTF-8">
<title>MCP App Preview</title>
<style>
  html, body {
    margin: 0;
    padding: 20px;
    background: ${theme === 'light' ? '#f8fafc' : '#0b0f17'};
    min-height: 100%;
    box-sizing: border-box;
  }
  iframe {
    display: block;
    width: 720px;
    height: ${iframeHeight}px;
    margin: 0 auto;
    border: 0;
    background: transparent;
  }
</style>
</head>
<body>
<iframe id="app-frame"></iframe>
<script>
const iframe = document.getElementById('app-frame');
const payload = ${JSON.stringify(payload)};
const meta = ${JSON.stringify(meta)};
window.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || msg.jsonrpc !== '2.0') return;
  if (msg.method === 'ui/initialize' && msg.id !== undefined) {
    iframe.contentWindow.postMessage({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: '2026-01-26',
        hostInfo: { name: 'claude-desktop-preview', version: '1.0.0' },
        hostCapabilities: { message: {}, serverTools: {}, downloadFile: {}, updateModelContext: {} },
        hostContext: {
          theme: ${JSON.stringify(theme)},
          locale: ${JSON.stringify(locale)},
          availableDisplayModes: ['inline', 'fullscreen'],
          toolInfo: {
            tool: {
              name: ${JSON.stringify(toolName)},
              description: ${JSON.stringify(toolDescription)},
              inputSchema: { type: 'object', properties: {} }
            }
          }
        }
      }
    }, '*');
  } else if (msg.method === 'ui/notifications/initialized') {
    iframe.contentWindow.postMessage({
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: {
        content: [{ type: 'text', text: payload.summary }],
        structuredContent: payload,
        _meta: meta
      }
    }, '*');
  }
});
iframe.src = '/dashboard.html';
</script>
</body>
</html>`;
}

const CASHFLOW_WIDGET_HOST_HTML = buildCleanWidgetHostHtml({
  toolName: 'simulate_leveraged_cashflow',
  toolDescription: 'Leveraged cashflow simulation',
  payload: SAMPLE_CASHFLOW_RESULT,
  meta: SAMPLE_CASHFLOW_A2UI_META,
  iframeHeight: 740,
});

const AREA_WIDGET_HOST_HTML = buildCleanWidgetHostHtml({
  toolName: 'analyze_area',
  toolDescription: 'Area intelligence analysis',
  payload: SAMPLE_ANALYZE_AREA_RESULT,
  meta: SAMPLE_ANALYZE_AREA_A2UI_META,
  iframeHeight: 760,
});

function startStaticServer(root) {
  return new Promise((resolvePromise) => {
    const server = createServer(async (req, res) => {
      const path = req.url?.split('?')[0] ?? '/';
      if (path === '/smoke-widget-host.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(CASHFLOW_WIDGET_HOST_HTML);
        return;
      }
      if (path === '/smoke-area-widget-host.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(AREA_WIDGET_HOST_HTML);
        return;
      }
      const file = join(root, path === '/' ? 'dashboard.html' : path.replace(/^\//, ''));
      try {
        const body = await readFile(file);
        res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
        res.end(body);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    });
    server.listen(PORT, () => resolvePromise(server));
  });
}

async function dismissQuickstart(page) {
  const close = page.locator('#close-quickstart-btn, #quickstart-close, button:has-text("閉じる")').first();
  if (await close.isVisible({ timeout: 2500 }).catch(() => false)) {
    await close.click();
    await page.waitForTimeout(300);
  }
}

async function capture(page, file, url, setup) {
  console.log(`Capturing ${file} ← ${url}`);
  await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForTimeout(1800);
  await dismissQuickstart(page);
  if (setup) await setup(page);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: resolve(OUT, file), fullPage: false });
}

async function main() {
  await mkdir(OUT, { recursive: true });
  // Remove obsolete v6/v7 screenshots that no longer exist in v8
  await rm(resolve(OUT, '3d-view.png'), { force: true });
  await rm(resolve(OUT, 'cashflow-mode.png'), { force: true });

  const server = await startStaticServer(UI_ROOT);
  const origin = `http://127.0.0.1:${PORT}`;
  const base = `${origin}/dashboard.html`;

  const browser = await chromium.launch();
  const mapPage = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
  });
  // HiDPI 2x widget viewport -> produces crisp 1520px-wide (>=1000px) pure-UI PNGs with zero chat chrome
  const widgetPage = await browser.newPage({
    viewport: { width: 760, height: 780 },
    deviceScaleFactor: 2,
  });

  try {
    await capture(mapPage, 'dashboard-overview.png', `${base}?prefecture=aichi`, async (p) => {
      await p.locator('#area-select').selectOption({ label: '名古屋市中区' }).catch(() => {});
    });

    await capture(mapPage, 'comparison-mode.png', `${base}?prefecture=aichi`, async (p) => {
      await p.click('#mode-toggle-bar [data-mode="comparison"]');
      const sel = p.locator('#comparison-pref-select');
      await sel.waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
      if (await sel.count()) {
        await sel.selectOption('tokyo');
      }
    });

    await capture(mapPage, 'investment-mode.png', `${base}?prefecture=aichi&mode=investment`, async (p) => {
      await p.locator('#area-select').selectOption({ label: '名古屋市中村区' }).catch(() => {});
    });

    await capture(widgetPage, 'inline-widget.png', `${origin}/smoke-widget-host.html`, async (p) => {
      const frame = p.frameLocator('#app-frame');
      await frame.locator('.rei-widget-inline .rei-widget').waitFor({ state: 'visible', timeout: 10000 });
      await frame.locator('[role="tab"]').nth(1).click();
      await frame.locator('.a2ui-slider input[type="range"]').first().fill('80');
      await frame.locator('.a2ui-whatif-rerun').waitFor({ state: 'visible', timeout: 5000 });
      const cardHeight = await frame.locator('.rei-widget-inline').evaluate((el) => Math.ceil(el.scrollHeight));
      const frameH = Math.max(600, cardHeight + 12);
      await p.evaluate((h) => {
        const ifr = document.getElementById('app-frame');
        if (ifr) ifr.style.height = `${h}px`;
      }, frameH);
      await p.setViewportSize({ width: 760, height: frameH + 40 });
    });

    await capture(widgetPage, 'area-analysis-widget.png', `${origin}/smoke-area-widget-host.html`, async (p) => {
      const frame = p.frameLocator('#app-frame');
      await frame.locator('.rei-widget-inline .rei-widget').waitFor({ state: 'visible', timeout: 10000 });
      await frame.locator('.a2ui-scorebar').first().waitFor({ state: 'visible', timeout: 5000 });
      const cardHeight = await frame.locator('.rei-widget-inline').evaluate((el) => Math.ceil(el.scrollHeight));
      const frameH = Math.max(600, cardHeight + 12);
      await p.evaluate((h) => {
        const ifr = document.getElementById('app-frame');
        if (ifr) ifr.style.height = `${h}px`;
      }, frameH);
      await p.setViewportSize({ width: 760, height: frameH + 40 });
    });
  } finally {
    await browser.close();
    server.close();
  }

  console.log(`Done. Files written to ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
