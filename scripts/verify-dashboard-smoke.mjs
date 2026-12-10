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
    ltvPct: 75.0,
    year1Dscr: 1.48,
    year1CashOnCashPct: 6.2,
    tenYearIrrPct: 9.4,
    equityMultiple: 1.85,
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

function buildWidgetHostHtml({ toolName, toolDescription, toolInput, payload }) {
  return `<!DOCTYPE html>
<html lang="ja">
<head><meta charset="UTF-8"><title>Widget Smoke Host</title></head>
<body>
<iframe id="app-frame" style="width:900px;height:600px;border:0"></iframe>
<script>
const iframe = document.getElementById('app-frame');
const toolInput = ${JSON.stringify(toolInput ?? null)};
const payload = ${JSON.stringify(payload)};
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
          theme: 'dark',
          availableDisplayModes: ['inline'],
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
        structuredContent: payload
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
      const goodToneCount = await frame.locator('.rei-widget-kpi-value.tone-good').count();
      const badToneCount = await frame.locator('.rei-widget-kpi-value.tone-bad').count();
      goodToneCount >= 3 && badToneCount === 0
        ? pass(`Format-aware KPI tones applied (tone-good=${goodToneCount}, tone-bad=${badToneCount})`)
        : fail(`Unexpected KPI tones (tone-good=${goodToneCount}, tone-bad=${badToneCount})`);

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
