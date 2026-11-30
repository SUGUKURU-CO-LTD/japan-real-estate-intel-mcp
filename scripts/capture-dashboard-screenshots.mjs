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
    '愛知県 名古屋市中区（物件価格 ¥50,000,000 / LTV 75% / 金利 2.0%）の10年間レバレッジ試算: 年目DSCR 1.48x、1年目CoC利回り 6.2%、10年税引後IRR 9.4%、エクイティ倍率 1.85x。',
  summaryKpis: {
    initialEquity: 12500000,
    ltvPct: 75.0,
    year1Dscr: 1.48,
    year1CashOnCashPct: 6.2,
    tenYearIrrPct: 9.4,
    equityMultiple: 1.85,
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
  iframe { width: 100%; height: 420px; border: 1px solid #263147; border-radius: 14px; background: #0f172a; }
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
        structuredContent: payload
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
