#!/usr/bin/env node
/**
 * ローカルの実ブラウザで統合ダッシュボード・MCP Appsインラインウィジェット・
 * 法的ページ(CSPトグル)を読み込み、React初期化・Leaflet地図描画(6レイヤー)・
 * 都道府県比較切替・クイックスタート動作・削除済み3D UI非存在・
 * ウィジェットトーンしきい値・コンソールエラー無しを検証するスモークテスト。
 *
 * Usage: node scripts/verify-dashboard-smoke.mjs
 */
import { chromium } from 'playwright';
import { resolve, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const __dirname = dirname(fileURLToPath(import.meta.url));
const UI_ROOT = resolve(__dirname, '../ui');
const PORT = Number(process.env.SMOKE_PORT ?? 3848);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
};

const WIDGET_TEST_PAYLOAD = {
  prefecture: '愛知県',
  city: '名古屋市中区',
  summary:
    '愛知県 名古屋市中区 試算結果: 1年目CoC 6.2%、10年IRR 9.4%、エクイティ倍率 1.85x。',
  summaryKpis: {
    initialEquity: 12500000,
    loanAmount: 37500000,
    ltvPct: 75.0,
    year1Noi: 3150000,
    annualDebtServiceYear1: 1907000,
    year1Dscr: 1.48,
    year1CashOnCashPct: 6.2,
    tenYearIrrPct: 9.4,
    equityMultiple: 1.85,
  },
  assumptions: {
    simulationYears: 10,
    interestRatePct: 2.0,
    termYears: 25,
  },
  sensitivity: [
    { label: 'ベース (2.0% / 空室5%)', tenYearIrrPct: 9.4, minDscr: 1.48 },
    { label: '金利+1.0% (3.0%)', tenYearIrrPct: 7.8, minDscr: 1.29 },
  ],
  redFlags: [],
  attribution: '出典: 国土交通省 地価公示・不動産情報ライブラリ',
};

const WIDGET_A2UI_META = {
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
            { id: 'methodology_body', component: 'Column', gap: 'sm', children: ['methodology_heading', 'methodology_attribution'] },
            { id: 'methodology_heading', component: 'Text', text: { literalString: '試算前提・データ出典' }, textEn: { literalString: 'Model Assumptions & Attribution' }, usageHint: 'h2' },
            { id: 'methodology_attribution', component: 'Text', text: { path: '/attribution' }, usageHint: 'body' },
            { id: 'btn_open_map', component: 'Button', label: { literalString: '地図で開く' }, labelEn: { literalString: 'Open on Map' }, icon: '🗺️', variant: 'primary', action: { event: { name: 'open_map', context: { layer: 'land_price' } } } },
            { id: 'btn_follow_up', component: 'Button', label: { literalString: 'この結果を深掘り' }, labelEn: { literalString: 'Ask Follow-up' }, icon: '💬', variant: 'ghost', action: { event: { name: 'follow_up', context: { promptJa: '深掘りしてください', promptEn: 'Explain stress risks.' } } } },
          ],
        },
      },
      {
        version: 'v0.9',
        updateDataModel: {
          surfaceId: 'rei-simulate_leveraged_cashflow',
          path: '/',
          value: WIDGET_TEST_PAYLOAD,
        },
      },
    ],
  },
};

const RISK_WIDGET_STRUCTURED_PAYLOAD = {
  prefecture: '東京都',
  city: '港区',
  floodRisk: { level: 'medium', probability: 0.25, description: '中程度の浸水リスク' },
  overallRiskScore: 38,
  recommendations: ['浸水ハザードと避難経路を事前確認してください。'],
  adjustedPriceImpact: -2.5,
};

const RISK_WIDGET_ADDRESS_ONLY_PAYLOAD = {
  floodRisk: { level: 'medium', probability: 0.25, description: '中程度の浸水リスク' },
  overallRiskScore: 38,
  recommendations: ['浸水ハザードと避難経路を事前確認してください。'],
  adjustedPriceImpact: -2.5,
};

function buildWidgetHostHtml({ toolName, toolDescription, toolInput, payload, theme = 'dark', locale, meta }) {
  return `<!DOCTYPE html>
<html lang="ja">
<head><meta charset="UTF-8"><title>Widget Smoke Host</title></head>
<body>
<iframe id="app-frame" style="width:900px;height:600px;border:0"></iframe>
<script>
const iframe = document.getElementById('app-frame');
const toolInput = ${JSON.stringify(toolInput ?? null)};
const payload = ${JSON.stringify(payload)};
const meta = ${JSON.stringify(meta ?? null)};
window.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || msg.jsonrpc !== '2.0') return;
  if (msg.method === 'ui/initialize' && msg.id !== undefined) {
    iframe.contentWindow.postMessage({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: '2026-01-26',
        hostInfo: { name: 'smoke-host', version: '1.0.0' },
        hostCapabilities: { message: {}, downloadFile: {} },
        hostContext: {
          theme: ${JSON.stringify(theme)},
          ${locale ? `locale: ${JSON.stringify(locale)},` : ''}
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
    if (toolInput) {
      iframe.contentWindow.postMessage({
        jsonrpc: '2.0',
        method: 'ui/notifications/tool-input',
        params: { arguments: toolInput }
      }, '*');
    }
    iframe.contentWindow.postMessage({
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: {
        content: [{ type: 'text', text: payload.summary ?? JSON.stringify(payload) }],
        structuredContent: payload,
        ...(meta ? { _meta: meta } : {})
      }
    }, '*');
  }
});
iframe.src = '/dashboard.html';
</script>
</body>
</html>`;
}

const WIDGET_HOST_HTML = buildWidgetHostHtml({
  toolName: 'simulate_leveraged_cashflow',
  toolDescription: 'Leveraged cashflow',
  payload: WIDGET_TEST_PAYLOAD,
  meta: WIDGET_A2UI_META,
});

const LIGHT_EN_WIDGET_HOST_HTML = buildWidgetHostHtml({
  toolName: 'simulate_leveraged_cashflow',
  toolDescription: 'Leveraged cashflow',
  payload: WIDGET_TEST_PAYLOAD,
  theme: 'light',
  locale: 'en-US',
  meta: WIDGET_A2UI_META,
});

const ANALYZE_AREA_BALANCED_PAYLOAD = {
  prefecture: '東京都',
  area: '新宿区',
  focus: 'balanced',
  tier: 'A',
  compositeScore: 78,
  investmentScore: 76,
  riskScore: 34,
  landPricePerSqm: 1580000,
  priceChangeRate: 4.2,
  vacancyRate: 10.5,
  summary: '東京都 新宿区 総合スコア 78/100 (balanced)',
  axes: [{ label: '地価成長', score: 82, rawValue: '+4.2%' }],
  keyInsights: ['主要ハブへのアクセスが極めて良好'],
  commuteDestinations: [{ name: '東京駅', estimatedTimeMin: 14, distanceKm: 6.4 }],
  attribution: '出典: 国土交通省',
};

const ANALYZE_AREA_INVESTMENT_PAYLOAD = {
  ...ANALYZE_AREA_BALANCED_PAYLOAD,
  focus: 'investment',
  compositeScore: 86,
  summary: '東京都 新宿区 総合スコア 86/100 (investment)',
};

function buildAnalyzeAreaMeta(payload) {
  return {
    'org.a2ui/ui': {
      version: 'v0.9',
      surfaceId: 'rei-analyze_area',
      catalogId: 'https://realestate-mcp.jp/a2ui/v0_9/catalog.json',
      mimeType: 'application/a2ui+json',
      messages: [
        { version: 'v0.9', createSurface: { surfaceId: 'rei-analyze_area', catalogId: 'https://realestate-mcp.jp/a2ui/v0_9/catalog.json', rootId: 'root' } },
        {
          version: 'v0.9',
          updateComponents: {
            surfaceId: 'rei-analyze_area',
            components: [
              { id: 'root', component: 'Card', child: 'root_col' },
              { id: 'root_col', component: 'Column', gap: 'md', children: ['header_row', 'summary_text', 'focus_picker', 'kpi_composite'] },
              { id: 'header_row', component: 'Row', gap: 'sm', children: ['header_title'] },
              { id: 'header_title', component: 'Text', text: { literalString: '🏆 エリア総合分析' }, textEn: { literalString: '🏆 Area Intelligence' }, usageHint: 'h3' },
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
                ],
                action: { event: { name: 'call_tool', context: { toolName: 'analyze_area', paramKey: 'focus' } } },
              },
              { id: 'kpi_composite', component: 'MetricCard', label: { literalString: '総合スコア' }, labelEn: { literalString: 'Composite Score' }, value: { path: '/compositeScore' }, format: 'score', tone: 'good-high' },
            ],
          },
        },
        { version: 'v0.9', updateDataModel: { surfaceId: 'rei-analyze_area', path: '/', value: payload } },
      ],
    },
  };
}

const CHOICE_SERVER_TOOLS_HOST_HTML = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>ChoicePicker ServerTools Host</title></head>
<body>
<iframe id="app-frame" style="width:900px;height:640px;border:0"></iframe>
<script>
const iframe = document.getElementById('app-frame');
const balanced = ${JSON.stringify(ANALYZE_AREA_BALANCED_PAYLOAD)};
const investment = ${JSON.stringify(ANALYZE_AREA_INVESTMENT_PAYLOAD)};
const balancedMeta = ${JSON.stringify(buildAnalyzeAreaMeta(ANALYZE_AREA_BALANCED_PAYLOAD))};
const investmentMeta = ${JSON.stringify(buildAnalyzeAreaMeta(ANALYZE_AREA_INVESTMENT_PAYLOAD))};
window.__calledTools = [];
window.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || msg.jsonrpc !== '2.0') return;
  if (msg.method === 'ui/initialize' && msg.id !== undefined) {
    iframe.contentWindow.postMessage({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: '2026-01-26',
        hostInfo: { name: 'smoke-servertools-host', version: '1.0.0' },
        hostCapabilities: { message: {}, serverTools: {} },
        hostContext: {
          theme: 'light',
          locale: 'en-US',
          availableDisplayModes: ['inline', 'fullscreen'],
          toolInfo: {
            tool: {
              name: 'analyze_area',
              description: 'Analyze area',
              inputSchema: { type: 'object', properties: {} }
            }
          }
        }
      }
    }, '*');
  } else if (msg.method === 'ui/notifications/initialized') {
    iframe.contentWindow.postMessage({
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-input',
      params: { arguments: { prefecture: 'Tokyo', area: 'Shinjuku', propertyType: 'office' } }
    }, '*');
    iframe.contentWindow.postMessage({
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: {
        content: [{ type: 'text', text: balanced.summary }],
        structuredContent: balanced,
        _meta: balancedMeta
      }
    }, '*');
  } else if (msg.method === 'tools/call' && msg.id !== undefined) {
    window.__calledTools.push(msg.params);
    const focus = msg.params?.arguments?.focus;
    if (focus === 'investment') {
      iframe.contentWindow.postMessage({
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          content: [{ type: 'text', text: investment.summary }],
          structuredContent: investment,
          _meta: investmentMeta
        }
      }, '*');
    } else {
      iframe.contentWindow.postMessage({
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          isError: true,
          content: [{ type: 'text', text: 'Simulated family focus upstream error' }]
        }
      }, '*');
    }
  }
});
iframe.src = '/dashboard.html';
</script>
</body>
</html>`;

const CASHFLOW_SERVER_TOOLS_HOST_HTML = `<!DOCTYPE html>
<html lang="ja">
<head><meta charset="UTF-8"><title>Cashflow What-If ServerTools Host</title></head>
<body>
<iframe id="app-frame" style="width:900px;height:660px;border:0"></iframe>
<script>
const iframe = document.getElementById('app-frame');
const initialPayload = ${JSON.stringify(WIDGET_TEST_PAYLOAD)};
const initialMeta = ${JSON.stringify(WIDGET_A2UI_META)};
const updatedPayload = {
  ...initialPayload,
  summary: '愛知県 名古屋市中区（LTV 85% / 金利 2.5%）再計算: 10年IRR 10.8%、1年目DSCR 1.24x。',
  summaryKpis: {
    ...initialPayload.summaryKpis,
    initialEquity: 7500000,
    loanAmount: 42500000,
    ltvPct: 85.0,
    year1Dscr: 1.24,
    year1CashOnCashPct: 7.4,
    tenYearIrrPct: 10.8,
    equityMultiple: 2.04,
  },
  assumptions: { ...initialPayload.assumptions, interestRatePct: 2.5 },
};
const updatedMeta = {
  'org.a2ui/ui': {
    ...initialMeta['org.a2ui/ui'],
    messages: [
      initialMeta['org.a2ui/ui'].messages[0],
      initialMeta['org.a2ui/ui'].messages[1],
      { version: 'v0.9', updateDataModel: { surfaceId: 'rei-simulate_leveraged_cashflow', path: '/', value: updatedPayload } },
    ],
  },
};
window.__calledTools = [];
window.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || msg.jsonrpc !== '2.0') return;
  if (msg.method === 'ui/initialize' && msg.id !== undefined) {
    iframe.contentWindow.postMessage({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: '2026-01-26',
        hostInfo: { name: 'cf-smoke-host', version: '1.0.0' },
        hostCapabilities: { message: {}, serverTools: {}, updateModelContext: {} },
        hostContext: {
          theme: 'dark',
          locale: 'ja-JP',
          availableDisplayModes: ['inline', 'fullscreen'],
          toolInfo: {
            tool: {
              name: 'simulate_leveraged_cashflow',
              description: 'Leveraged cashflow',
              inputSchema: { type: 'object', properties: {} }
            }
          }
        }
      }
    }, '*');
  } else if (msg.method === 'ui/notifications/initialized') {
    iframe.contentWindow.postMessage({
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-input',
      params: {
        arguments: {
          prefecture: '愛知県',
          city: '名古屋市中区',
          askingPrice: 50000000,
          annualRent: 3800000,
          loan: { ltvPct: 75, loanAmount: 37500000, interestRatePct: 2.0, termYears: 25 }
        }
      }
    }, '*');
    iframe.contentWindow.postMessage({
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: {
        content: [{ type: 'text', text: initialPayload.summary }],
        structuredContent: initialPayload,
        _meta: initialMeta
      }
    }, '*');
  } else if (msg.method === 'tools/call' && msg.id !== undefined) {
    window.__calledTools.push(msg.params);
    iframe.contentWindow.postMessage({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        content: [{ type: 'text', text: updatedPayload.summary }],
        structuredContent: updatedPayload,
        _meta: updatedMeta
      }
    }, '*');
  } else if (msg.method === 'ui/update-model-context' && msg.id !== undefined) {
    iframe.contentWindow.postMessage({ jsonrpc: '2.0', id: msg.id, result: {} }, '*');
  }
});
iframe.src = '/dashboard.html';
</script>
</body>
</html>`;

const FALLBACK_CASHFLOW_HOST_HTML = buildWidgetHostHtml({
  toolName: 'simulate_leveraged_cashflow',
  toolDescription: 'Leveraged cashflow (fallback without _meta)',
  payload: WIDGET_TEST_PAYLOAD,
});

const RISK_STRUCTURED_HOST_HTML = buildWidgetHostHtml({
  toolName: 'assess_property_risk',
  toolDescription: 'Assess property risk',
  toolInput: { address: '東京都港区六本木' },
  payload: RISK_WIDGET_STRUCTURED_PAYLOAD,
});

const RISK_ADDRESS_FALLBACK_HOST_HTML = buildWidgetHostHtml({
  toolName: 'assess_property_risk',
  toolDescription: 'Assess property risk',
  toolInput: { address: '東京都港区六本木' },
  payload: RISK_WIDGET_ADDRESS_ONLY_PAYLOAD,
});

function startStaticServer(root) {
  return new Promise((resolvePromise) => {
    const server = createServer(async (req, res) => {
      const path = req.url?.split('?')[0] ?? '/';
      if (path === '/smoke-widget-host.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(WIDGET_HOST_HTML);
        return;
      }
      if (path === '/smoke-light-en-host.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(LIGHT_EN_WIDGET_HOST_HTML);
        return;
      }
      if (path === '/smoke-choice-servertools.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(CHOICE_SERVER_TOOLS_HOST_HTML);
        return;
      }
      if (path === '/smoke-cashflow-rerun.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(CASHFLOW_SERVER_TOOLS_HOST_HTML);
        return;
      }
      if (path === '/smoke-fallback-cashflow.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(FALLBACK_CASHFLOW_HOST_HTML);
        return;
      }
      if (path === '/smoke-risk-structured.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(RISK_STRUCTURED_HOST_HTML);
        return;
      }
      if (path === '/smoke-risk-address-fallback.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(RISK_ADDRESS_FALLBACK_HOST_HTML);
        return;
      }
      const file = join(root, path === '/' ? 'dashboard.html' : path.replace(/^\//, ''));
      try {
        const body = await readFile(file);
        const headers = {
          'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
        };
        if (path.endsWith('privacy-policy.html') || path.endsWith('terms.html')) {
          headers['Content-Security-Policy'] =
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; script-src-attr 'none'";
        }
        res.writeHead(200, headers);
        res.end(body);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    });
    server.listen(PORT, () => resolvePromise(server));
  });
}

const errors = [];
let ok = true;

function fail(msg) {
  ok = false;
  console.error(`✗ ${msg}`);
}
function pass(msg) {
  console.log(`✓ ${msg}`);
}

async function main() {
  const server = await startStaticServer(UI_ROOT);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));

  try {
    // 1. Standalone Map Mode
    await page.goto(`http://127.0.0.1:${PORT}/dashboard.html?prefecture=aichi`, {
      waitUntil: 'networkidle',
      timeout: 30000,
    });
    await page.waitForTimeout(1500);

    const rootHasContent = await page.evaluate(() => {
      const root = document.getElementById('root');
      return !!root && root.children.length > 0;
    });
    rootHasContent ? pass('React mounted content into #root') : fail('React #root is empty');

    const mapReady = await page
      .locator('.leaflet-container')
      .first()
      .isVisible({ timeout: 10000 })
      .catch(() => false);
    mapReady ? pass('Leaflet map container rendered') : fail('Leaflet map container did not render');

    const count3dBtn = await page.locator('#btn-switch-3d').count();
    const countPlateau = await page.locator('#plateau-view').count();
    count3dBtn === 0 && countPlateau === 0
      ? pass('Removed 3D UI (#btn-switch-3d / #plateau-view) absent')
      : fail(`Removed 3D elements still present: btn=${count3dBtn}, view=${countPlateau}`);

    const quickstartClose = page.locator('#close-quickstart-btn').first();
    if (await quickstartClose.isVisible({ timeout: 3000 }).catch(() => false)) {
      await quickstartClose.click();
      await page.waitForTimeout(250);
      pass('Dismissed first-run quickstart overlay');
    }

    await page.click('#btn-quickstart');
    await page.waitForTimeout(250);
    await page.locator('.qs-card').first().click();
    await page.waitForTimeout(400);
    const prefVal = await page.locator('#pref-select').inputValue();
    const insightText = await page.locator('#insight-panel').innerText();
    prefVal === 'tokyo' && insightText.includes('新宿区')
      ? pass('QuickStart card switches #pref-select to tokyo and updates #insight-panel')
      : fail(`QuickStart card failed to jump map (pref=${prefVal})`);

    const layerBtns = await page.locator('.layer-control .layer-btn').count();
    layerBtns === 6
      ? pass('Layer control renders exact 6 layers')
      : fail(`Expected 6 layer buttons, got ${layerBtns}`);

    await page.click('#mode-toggle-bar [data-mode="comparison"]');
    await page.waitForTimeout(400);
    const comparisonSplitVisible = await page.locator('#map-wrapper.comparison-split').count();
    const secondaryMapVisible = await page.locator('#map-container-secondary').isVisible().catch(() => false);
    comparisonSplitVisible === 1 && secondaryMapVisible
      ? pass('Comparison mode mounts #map-container-secondary side-by-side')
      : fail('Comparison mode failed to mount secondary map');

    await page.click('#mode-toggle-bar [data-mode="investment"]');
    await page.waitForTimeout(300);
    const splitAfterReset = await page.locator('#map-wrapper.comparison-split').count();
    splitAfterReset === 0
      ? pass('Returned cleanly to single-map investment mode')
      : fail('Comparison split class lingered after switching back to investment mode');

    const bridgeInstalled = await page.evaluate(() => typeof window.__mcpBridge === 'object');
    bridgeInstalled ? pass('window.__mcpBridge legacy shim installed') : fail('window.__mcpBridge shim missing');

    // 2. MCP Apps Inline Widget Handshake Mode (in iframe)
    // Open dashboard in strict sandboxed host simulation: note Helmet CSP on dashboard.html isn't what breaks widgets,
    // use raw static route without stripping styles/scripts
    const widgetPage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    widgetPage.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`[widget] ${msg.text()}`);
    });
    widgetPage.on('pageerror', (err) => errors.push(`[widget] ${String(err)}`));

    await widgetPage.goto(`http://127.0.0.1:${PORT}/smoke-widget-host.html`, {
      waitUntil: 'networkidle',
      timeout: 30000,
    });
    const frame = widgetPage.frameLocator('#app-frame');
    const widgetVisible = await frame
      .locator('.rei-widget-inline .rei-widget')
      .waitFor({ state: 'visible', timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    widgetVisible ? pass('Inline MCP Apps widget rendered inside host iframe') : fail('Inline widget did not render in iframe');

    if (widgetVisible) {
      const a2uiAttr = await frame.locator('[data-a2ui-version="v0.9"]').count();
      a2uiAttr === 1
        ? pass('A2UI v0.9 declarative surface rendered ([data-a2ui-version="v0.9"])')
        : fail(`Expected A2UI v0.9 surface element, got count=${a2uiAttr}`);

      const goodToneCount = await frame.locator('.rei-widget-kpi-value.tone-good').count();
      const badToneCount = await frame.locator('.rei-widget-kpi-value.tone-bad').count();
      goodToneCount >= 3 && badToneCount === 0
        ? pass(`Format-aware KPI tones applied (tone-good=${goodToneCount}, tone-bad=${badToneCount})`)
        : fail(`Unexpected KPI tones (tone-good=${goodToneCount}, tone-bad=${badToneCount})`);

      // Test A2UI Tabs keyboard navigation + interactive What-If Slider
      const firstTab = frame.locator('[role="tab"]').first();
      await firstTab.focus();
      await firstTab.press('ArrowRight');
      const sliderVisible = await frame.locator('.a2ui-slider input[type="range"]').first().isVisible().catch(() => false);
      if (sliderVisible) {
        await frame.locator('.a2ui-slider input[type="range"]').first().fill('80');
        const whatIfBoxVisible = await frame.locator('.a2ui-whatif-box').isVisible().catch(() => false);
        whatIfBoxVisible
          ? pass('A2UI Tabs keyboard ArrowRight + What-If LTV slider renders live DSCR/CoC preview')
          : fail('What-If preview box did not appear after adjusting LTV slider');
      } else {
        fail('A2UI Tabs ArrowRight failed to reveal What-If sliders');
      }

      // Test A2UI Modal (<dialog closedby="any">) open & close
      const modalTrigger = frame.locator('[data-a2ui-modal-trigger="methodology_modal"]');
      await modalTrigger.click();
      const modalOpen = await frame.locator('dialog.a2ui-dialog[open]').isVisible().catch(() => false);
      const modalClosedBy = await frame.locator('dialog.a2ui-dialog').getAttribute('closedby');
      if (modalOpen && modalClosedBy === 'any') {
        await frame.locator('dialog.a2ui-dialog button[type="submit"]').click();
        const stillOpen = await frame.locator('dialog.a2ui-dialog[open]').count();
        stillOpen === 0
          ? pass('A2UI Modal (<dialog closedby="any">) opens and closes cleanly via form[method="dialog"]')
          : fail('A2UI Modal failed to close');
      } else {
        fail(`A2UI Modal failed to open cleanly (open=${modalOpen}, closedby=${modalClosedBy})`);
      }

      const initialMapCount = await frame.locator('.leaflet-container').count();
      initialMapCount === 0
        ? pass('Inline widget keeps Leaflet unmounted until user clicks 地図で開く')
        : fail('Leaflet mounted prematurely in inline widget mode');

      await frame.locator('button:has-text("地図で開く")').click();
      const escalatedMap = await frame
        .locator('.leaflet-container')
        .waitFor({ state: 'visible', timeout: 10000 })
        .then(() => true)
        .catch(() => false);
      escalatedMap
        ? pass('Clicking 地図で開く smoothly mounts the 2D Leaflet map')
        : fail('Clicking 地図で開く did not mount Leaflet map');
    }
    await widgetPage.close();

    // 2a. Light Theme + English Locale (OpenAI ChatGPT reviewer environment check)
    const lightEnPage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    lightEnPage.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`[light-en] ${msg.text()}`);
    });
    lightEnPage.on('pageerror', (err) => errors.push(`[light-en] ${String(err)}`));
    await lightEnPage.goto(`http://127.0.0.1:${PORT}/smoke-light-en-host.html`, {
      waitUntil: 'networkidle',
      timeout: 30000,
    });
    const lightEnFrame = lightEnPage.frameLocator('#app-frame');
    await lightEnFrame.locator('[data-a2ui-version="v0.9"]').waitFor({ state: 'visible', timeout: 10000 });
    const enMapBtn = await lightEnFrame.locator('button:has-text("Open on Map")').count();
    const enFollowBtn = await lightEnFrame.locator('button:has-text("Ask Follow-up")').count();
    const lightThemeAttr = await lightEnFrame.locator('html').getAttribute('data-theme');
    const enLangAttr = await lightEnFrame.locator('html').getAttribute('lang');
    enMapBtn === 1 && enFollowBtn === 1 && lightThemeAttr === 'light' && enLangAttr === 'en'
      ? pass('Light theme + en-US locale renders English A2UI card with data-theme="light"')
      : fail(`Light/EN check failed (mapBtn=${enMapBtn}, followBtn=${enFollowBtn}, theme=${lightThemeAttr}, lang=${enLangAttr})`);

    // Escalate to 2D Map in English locale and verify English map chrome
    await lightEnFrame.locator('button:has-text("Open on Map")').click();
    await lightEnFrame.locator('.leaflet-container').waitFor({ state: 'visible', timeout: 10000 });
    const enMapH1 = await lightEnFrame.locator('#header h1').innerText();
    const enBackBtn = await lightEnFrame.locator('button:has-text("Back to Card")').count();
    const enLayerText = await lightEnFrame.locator('.layer-control .layer-btn[data-layer="land_price"]').innerText();
    enMapH1.includes('Japan Real Estate Intel') && enBackBtn === 1 && enLayerText.includes('Land Price')
      ? pass('English MapView escalation renders English header, back button, and layer controls')
      : fail(`English MapView check failed (h1=${enMapH1}, back=${enBackBtn}, layer=${enLayerText})`);
    await lightEnPage.close();

    // 2a-bis. OpenAI window.openai bridge mode (notifyIntrinsicHeight + fullscreen exit + stale A2UI replacement)
    const oaiPage = await browser.newPage({ viewport: { width: 1024, height: 700 } });
    oaiPage.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`[window.openai] ${msg.text()}`);
    });
    oaiPage.on('pageerror', (err) => errors.push(`[window.openai] ${String(err)}`));
    await oaiPage.addInitScript(({ payload, meta }) => {
      window.__oaiFollowUps = [];
      window.__oaiHeights = [];
      window.__oaiModes = [];
      window.openai = {
        theme: 'light',
        locale: 'en-US',
        displayMode: 'fullscreen',
        maxHeight: 540,
        toolOutput: payload,
        toolResponseMetadata: meta,
        notifyIntrinsicHeight: (h) => {
          window.__oaiHeights.push(h);
        },
        requestDisplayMode: async ({ mode }) => {
          window.__oaiModes.push(mode);
          window.openai.displayMode = mode;
          window.dispatchEvent(new Event('openai:set_globals'));
          return { mode };
        },
        sendFollowUpMessage: async ({ prompt }) => {
          window.__oaiFollowUps.push(prompt);
          return { ok: true };
        },
        setWidgetState: async () => {},
      };
    }, { payload: WIDGET_TEST_PAYLOAD, meta: WIDGET_A2UI_META });
    await oaiPage.goto(`http://127.0.0.1:${PORT}/dashboard.html`, {
      waitUntil: 'networkidle',
      timeout: 30000,
    });
    await oaiPage.locator('[data-a2ui-version="v0.9"]').waitFor({ state: 'visible', timeout: 10000 });
    await oaiPage.waitForTimeout(150);
    await oaiPage.locator('button:has-text("Ask Follow-up")').click();
    await oaiPage.locator('button:has-text("Inline")').click();
    const oaiFollowCount = await oaiPage.evaluate(() => window.__oaiFollowUps.length);
    const oaiTheme = await oaiPage.evaluate(() => document.documentElement.dataset.theme);
    const oaiHeightCalls = await oaiPage.evaluate(() => window.__oaiHeights.length);
    const oaiRequestedModes = await oaiPage.evaluate(() => window.__oaiModes);
    oaiFollowCount === 1 &&
    oaiTheme === 'light' &&
    oaiHeightCalls >= 1 &&
    oaiRequestedModes[0] === 'inline'
      ? pass('OpenAI window.openai dual bridge dispatches sendFollowUpMessage, notifyIntrinsicHeight & fullscreen->inline toggle')
      : fail(`window.openai check failed (followUps=${oaiFollowCount}, theme=${oaiTheme}, heights=${oaiHeightCalls}, modes=${JSON.stringify(oaiRequestedModes)})`);

    // Dispatch openai:set_globals with a different tool WITHOUT toolResponseMetadata -> must NOT keep stale A2UI
    await oaiPage.evaluate((riskPayload) => {
      window.openai.toolOutput = riskPayload;
      window.openai.toolResponseMetadata = null;
      window.dispatchEvent(new Event('openai:set_globals'));
    }, RISK_WIDGET_STRUCTURED_PAYLOAD);
    await oaiPage.waitForTimeout(150);
    const switchedSurface = await oaiPage.locator('[data-a2ui-surface]').getAttribute('data-a2ui-surface');
    switchedSurface === 'rei-assess_property_risk'
      ? pass('openai:set_globals toolOutput switch clears stale prev.a2ui and renders new tool fallback surface')
      : fail(`openai:set_globals retained stale surface: ${switchedSurface}`);
    await oaiPage.close();

    // 2a-ter. ChoicePicker serverTools call_tool round-trip (success + isError rollback)
    const choicePage = await browser.newPage({ viewport: { width: 1024, height: 700 } });
    choicePage.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`[choice-servertools] ${msg.text()}`);
    });
    choicePage.on('pageerror', (err) => errors.push(`[choice-servertools] ${String(err)}`));
    await choicePage.goto(`http://127.0.0.1:${PORT}/smoke-choice-servertools.html`, {
      waitUntil: 'networkidle',
      timeout: 30000,
    });
    const choiceFrame = choicePage.frameLocator('#app-frame');
    await choiceFrame.locator('.a2ui-choice-btn').first().waitFor({ state: 'visible', timeout: 10000 });
    await choiceFrame.locator('.a2ui-choice-btn:has-text("Investment")').click();
    await choicePage.waitForTimeout(200);
    const updatedScore = await choiceFrame.locator('.rei-widget-kpi-value').first().innerText();
    const calledArgs = await choicePage.evaluate(() => window.__calledTools);
    const preservedPropType = calledArgs[0]?.arguments?.propertyType === 'office';

    // Now trigger simulated isError on "Family" -> must preserve score 86, revert pressed state to Investment, show alert, and unlock buttons
    await choiceFrame.locator('.a2ui-choice-btn:has-text("Family")').click();
    await choicePage.waitForTimeout(200);
    const alertText = await choiceFrame.locator('.a2ui-action-alert[role="alert"]').innerText().catch(() => '');
    const investPressedAfterErr = await choiceFrame.locator('.a2ui-choice-btn:has-text("Investment")').getAttribute('aria-pressed');
    const scoreAfterErr = await choiceFrame.locator('.rei-widget-kpi-value').first().innerText();
    const btnStillDisabled = await choiceFrame.locator('.a2ui-choice-btn:has-text("Balanced")').isDisabled();
    updatedScore === '86' &&
    preservedPropType &&
    alertText.includes('Simulated family focus upstream error') &&
    investPressedAfterErr === 'true' &&
    scoreAfterErr === '86' &&
    !btnStillDisabled
      ? pass('ChoicePicker serverTools round-trip updates on success, preserves lastArgs, and rolls back cleanly on isError')
      : fail(`ChoicePicker serverTools failed (score=${updatedScore}, preserved=${preservedPropType}, alert=${alertText}, investPressed=${investPressedAfterErr}, scoreAfterErr=${scoreAfterErr}, disabled=${btnStillDisabled})`);
    await choicePage.close();

    // 2a-quater. Fallback mode (no _meta["org.a2ui/ui"]) What-If slider preview
    const fbPage = await browser.newPage({ viewport: { width: 1024, height: 700 } });
    fbPage.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`[fallback-cf] ${msg.text()}`);
    });
    fbPage.on('pageerror', (err) => errors.push(`[fallback-cf] ${String(err)}`));
    await fbPage.goto(`http://127.0.0.1:${PORT}/smoke-fallback-cashflow.html`, {
      waitUntil: 'networkidle',
      timeout: 30000,
    });
    const fbFrame = fbPage.frameLocator('#app-frame');
    await fbFrame.locator('[role="tab"]').nth(1).click();
    await fbFrame.locator('.a2ui-slider input[type="range"]').first().fill('80');
    const fbWhatIfVisible = await fbFrame.locator('.a2ui-whatif-box').isVisible().catch(() => false);
    fbWhatIfVisible
      ? pass('Fallback cashflow A2UI surface (stripped _meta) renders Tabs + live What-If preview box')
      : fail('Fallback cashflow A2UI surface failed to show live What-If preview box');
    await fbPage.close();

    // 2a-quinquies. Cashflow What-If live server recalculation round-trip (Re-run 10Y Model)
    const cfPage = await browser.newPage({ viewport: { width: 1024, height: 740 } });
    cfPage.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`[cashflow-rerun] ${msg.text()}`);
    });
    cfPage.on('pageerror', (err) => errors.push(`[cashflow-rerun] ${String(err)}`));
    await cfPage.goto(`http://127.0.0.1:${PORT}/smoke-cashflow-rerun.html`, {
      waitUntil: 'networkidle',
      timeout: 30000,
    });
    const cfFrame = cfPage.frameLocator('#app-frame');
    await cfFrame.locator('[role="tab"]').nth(1).click();
    await cfFrame.locator('.a2ui-slider input[type="range"]').nth(0).fill('85');
    await cfFrame.locator('.a2ui-slider input[type="range"]').nth(1).fill('2.5');
    const rerunBtn = cfFrame.locator('.a2ui-whatif-rerun');
    await rerunBtn.waitFor({ state: 'visible', timeout: 5000 });
    await rerunBtn.click();
    await cfPage.waitForTimeout(250);
    const cfCalled = await cfPage.evaluate(() => window.__calledTools);
    const cfSuccessText = await cfFrame.locator('.a2ui-action-success').innerText().catch(() => '');
    const cfBodyText = await cfFrame.locator('.rei-widget').innerText().catch(() => '');
    const sentLoan = cfCalled[0]?.arguments?.loan;
    cfCalled[0]?.name === 'simulate_leveraged_cashflow' &&
    sentLoan?.ltvPct === 85 &&
    sentLoan?.interestRatePct === 2.5 &&
    sentLoan?.loanAmount === undefined &&
    cfSuccessText.includes('LTV 85%') &&
    cfBodyText.includes('10.8%')
      ? pass('Cashflow What-If Re-run 10Y Model invokes serverTools with updated LTV/rate, drops stale loanAmount, and refreshes KPIs')
      : fail(`Cashflow What-If rerun failed (called=${JSON.stringify(cfCalled)}, notice=${cfSuccessText})`);
    await cfPage.close();

    // 2b & 2c. assess_property_risk -> 地図で開く opens analyzed prefecture/ward on flood_risk layer
    // (both with structured prefecture/city and via lastArgs.address fallback without defaulting to Aichi)
    for (const riskCase of [
      { route: '/smoke-risk-structured.html', label: 'assess_property_risk (structured prefecture/city)' },
      { route: '/smoke-risk-address-fallback.html', label: 'assess_property_risk (lastArgs.address fallback)' },
    ]) {
      const riskPage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      riskPage.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(`[${riskCase.label}] ${msg.text()}`);
      });
      riskPage.on('pageerror', (err) => errors.push(`[${riskCase.label}] ${String(err)}`));

      await riskPage.goto(`http://127.0.0.1:${PORT}${riskCase.route}`, {
        waitUntil: 'networkidle',
        timeout: 30000,
      });
      const riskFrame = riskPage.frameLocator('#app-frame');
      const riskWidgetReady = await riskFrame
        .locator('.rei-widget-inline .rei-widget')
        .waitFor({ state: 'visible', timeout: 10000 })
        .then(() => true)
        .catch(() => false);
      if (!riskWidgetReady) {
        fail(`${riskCase.label}: inline widget did not render`);
      } else {
        await riskFrame.locator('button:has-text("地図で開く")').click();
        await riskFrame.locator('.leaflet-container').waitFor({ state: 'visible', timeout: 10000 });
        await riskPage.waitForTimeout(400);
        const prefSelected = await riskFrame.locator('#pref-select').inputValue();
        const areaSelected = await riskFrame.locator('#area-select').inputValue();
        const floodActive = await riskFrame
          .locator('.layer-control .layer-btn.active[data-layer="flood_risk"]')
          .count();
        const insight = await riskFrame.locator('#insight-panel').innerText();
        prefSelected === 'tokyo' &&
        areaSelected === '港区' &&
        floodActive === 1 &&
        insight.includes('東京都') &&
        insight.includes('港区')
          ? pass(`${riskCase.label} → 地図で開く targets tokyo / 港区 on flood_risk layer`)
          : fail(
              `${riskCase.label} → 地図で開く wrong target (pref=${prefSelected}, area=${areaSelected}, floodActive=${floodActive})`,
            );
      }
      await riskPage.close();
    }

    // 3. Legal Pages (CSP script-src-attr 'none' language toggle + no stale tools)
    for (const legalFile of ['privacy-policy.html', 'terms.html']) {
      const legalPage = await browser.newPage({ viewport: { width: 1024, height: 768 } });
      legalPage.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(`[${legalFile}] ${msg.text()}`);
      });
      legalPage.on('pageerror', (err) => errors.push(`[${legalFile}] ${String(err)}`));

      await legalPage.goto(`http://127.0.0.1:${PORT}/${legalFile}`, { waitUntil: 'domcontentloaded' });
      const bodyText = await legalPage.locator('body').innerText();
      if (bodyText.includes('assess_exterior_visuals')) {
        fail(`${legalFile} still mentions deleted tool assess_exterior_visuals`);
      } else {
        pass(`${legalFile} free of deleted tool disclosures`);
      }

      await legalPage.locator('button[data-lang="ja"]').click();
      const jaVisible = await legalPage.locator('#ja.active').isVisible().catch(() => false);
      jaVisible
        ? pass(`${legalFile} language toggle works under CSP script-src-attr 'none'`)
        : fail(`${legalFile} language toggle failed to activate #ja`);
      await legalPage.close();
    }

    if (errors.length > 0) {
      fail(`${errors.length} console/page error(s) captured:`);
      for (const e of errors.slice(0, 20)) console.error(`  - ${e}`);
    } else {
      pass('No console/page errors across map, inline widget, and legal pages');
    }
  } finally {
    await browser.close();
    server.close();
  }

  if (!ok) {
    console.error('\nSmoke test FAILED');
    process.exit(1);
  }
  console.log('\nSmoke test PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
