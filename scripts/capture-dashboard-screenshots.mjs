#!/usr/bin/env node
/**
 * Capture dashboard & inline widget screenshots for README and directory listings.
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
  },
  sensitivity: [
    { label: 'ベース (2.0% / 空室5%)', tenYearIrrPct: 9.4, minDscr: 1.48 },
    { label: '金利+1.0% (3.0%)', tenYearIrrPct: 7.8, minDscr: 1.29 },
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
            { id: 'tab_whatif', component: 'Column', gap: 'sm', children: ['slider_ltv', 'slider_rate'] },
            { id: 'slider_ltv', component: 'Slider', label: { literalString: 'LTV シミュレーション' }, labelEn: { literalString: 'What-If LTV' }, boundPath: '/summaryKpis/ltvPct', min: 0, max: 95, step: 5, unit: '%', action: { event: { name: 'update_what_if', context: { field: 'ltvPct' } } } },
            { id: 'slider_rate', component: 'Slider', label: { literalString: '金利 シミュレーション' }, labelEn: { literalString: 'What-If Interest Rate' }, boundPath: '/assumptions/interestRatePct', min: 0.5, max: 6.0, step: 0.25, unit: '%', action: { event: { name: 'update_what_if', context: { field: 'interestRatePct' } } } },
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

const WIDGET_HOST_HTML = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<title>MCP Apps Inline Widget Host Preview</title>
<style>
  html, body { margin: 0; padding: 24px; background: #0b0f17; height: 100%; box-sizing: border-box; font-family: system-ui, sans-serif; }
  .chat-shell { max-width: 820px; margin: 0 auto; display: flex; flex-direction: column; gap: 12px; }
  .chat-msg { color: #cbd5e1; font-size: 13px; background: #151c2c; border: 1px solid #263147; border-radius: 12px; padding: 12px 16px; }
  iframe { width: 100%; height: 540px; border: 1px solid #263147; border-radius: 14px; background: #0f172a; }
</style>
</head>
<body>
<div class="chat-shell">
  <div class="chat-msg"><strong>Tool:</strong> <code>simulate_leveraged_cashflow</code> &mdash; 名古屋市中区 / ¥50,000,000 / LTV 75% / 2.0% / 25年</div>
  <iframe id="app-frame"></iframe>
</div>
<script>
const iframe = document.getElementById('app-frame');
const payload = ${JSON.stringify(SAMPLE_CASHFLOW_RESULT)};
const meta = ${JSON.stringify(SAMPLE_CASHFLOW_A2UI_META)};
window.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || msg.jsonrpc !== '2.0') return;
  if (msg.method === 'ui/initialize' && msg.id !== undefined) {
    iframe.contentWindow.postMessage({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: '2026-01-26',
        hostInfo: { name: 'screenshot-host', version: '1.0.0' },
        hostCapabilities: { message: {}, downloadFile: {} },
        hostContext: {
          theme: 'dark',
          availableDisplayModes: ['inline'],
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

function startStaticServer(root) {
  return new Promise((resolvePromise) => {
    const server = createServer(async (req, res) => {
      const path = req.url?.split('?')[0] ?? '/';
      if (path === '/smoke-widget-host.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(WIDGET_HOST_HTML);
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
  await page.waitForTimeout(2000);
  await dismissQuickstart(page);
  if (setup) await setup(page);
  await page.waitForTimeout(1500);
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
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
  });

  try {
    await capture(page, 'dashboard-overview.png', `${base}?prefecture=aichi`);

    await capture(page, 'comparison-mode.png', `${base}?prefecture=aichi`, async (p) => {
      await p.click('#mode-toggle-bar [data-mode="comparison"]');
      const sel = p.locator('#comparison-pref-select');
      await sel.waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
      if (await sel.count()) {
        await sel.selectOption('tokyo');
      }
    });

    await capture(page, 'investment-mode.png', `${base}?prefecture=aichi&mode=investment`, async (p) => {
      await p.locator('#area-select').selectOption({ label: '名古屋市中村区' }).catch(() => {});
    });

    await capture(page, 'inline-widget.png', `${origin}/smoke-widget-host.html`, async (p) => {
      const frame = p.frameLocator('#app-frame');
      await frame.locator('.rei-widget-inline .rei-widget').waitFor({ state: 'visible', timeout: 10000 });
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
