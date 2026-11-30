#!/usr/bin/env node
/**
 * Record a short dashboard demo (WebM) for marketing & OpenAI Apps submission.
 * Usage: pnpm run build:ui && pnpm run demo:record
 * Convert to GIF: see docs/demo-video-script.md
 */
import { chromium } from 'playwright';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = resolve(__dirname, '../docs/screenshots');
const VIDEO_TMP_DIR = join(OUT_DIR, '.tmp-video');
const UI_ROOT = resolve(__dirname, '../ui');
const PORT = Number(process.env.DEMO_PORT ?? 3849);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function startStaticServer() {
  const server = createServer(async (req, res) => {
    try {
      const cleanPath = (req.url ?? '/').split('?')[0];
      const filePath = join(UI_ROOT, cleanPath === '/' ? 'dashboard.html' : cleanPath.slice(1));
      const body = await readFile(filePath);
      res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });
  return new Promise((resolvePromise) => {
    server.listen(PORT, '127.0.0.1', () => resolvePromise(server));
  });
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  await mkdir(VIDEO_TMP_DIR, { recursive: true });
  const localServer = process.env.DEMO_URL ? null : await startStaticServer();
  const URL =
    process.env.DEMO_URL ??
    `http://127.0.0.1:${PORT}/dashboard.html?prefecture=aichi`;

  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      recordVideo: { dir: VIDEO_TMP_DIR, size: { width: 1280, height: 800 } },
    });
    const page = await context.newPage();

    console.log(`Recording ${URL} (~18s)...`);
    await page.goto(URL, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(1500);

    // Dismiss quickstart if visible
    const close = page.locator('#close-quickstart-btn, button:has-text("閉じる")').first();
    if (await close.isVisible({ timeout: 2000 }).catch(() => false)) {
      await close.click();
      await page.waitForTimeout(500);
    }

    // Cycle current 6 map layers for visual motion
    for (const layer of [
      'flood_risk',
      'population',
      'transport',
      'commercial_facilities',
      'medical_facilities',
      'land_price',
    ]) {
      await page.locator(`.layer-btn[data-layer="${layer}"]`).click().catch(() => {});
      await page.waitForTimeout(1400);
    }

    // Comparison mode toggle
    await page.locator('#mode-toggle-bar [data-mode="comparison"]').click().catch(() => {});
    await page.waitForTimeout(2500);
    await page.locator('#mode-toggle-bar [data-mode="investment"]').click().catch(() => {});
    await page.waitForTimeout(1500);

    const video = page.video();
    const dest = resolve(OUT_DIR, 'demo-preview.webm');
    await page.close();
    if (video) {
      await video.saveAs(dest);
      console.log(`Saved: ${dest}`);
    } else {
      console.log('No video recorded.');
    }
    await context.close();
  } finally {
    await browser.close();
    if (localServer) {
      localServer.close();
    }
    await rm(VIDEO_TMP_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
