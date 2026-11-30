import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { resolve } from 'node:path';

/**
 * MCP Apps ダッシュボードのビルド設定。
 * Build config for the MCP Apps dashboard.
 * Konfigurasi build untuk dashboard MCP Apps.
 *
 * `text/html;profile=mcp-app` リソースとして配信するため、JS/CSSを単一HTMLに
 * インライン化する(vite-plugin-singlefile)。外部CDNへの依存を排除し、
 * サーバー側のCSP(`_meta.ui.csp`)を最小化できるようにする。
 */
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  plugins: [react(), viteSingleFile({ removeViteModuleLoader: true })],
  build: {
    outDir: resolve(import.meta.dirname, '..', 'ui'),
    emptyOutDir: false,
    cssCodeSplit: false,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    rollupOptions: {
      input: resolve(import.meta.dirname, 'index.html'),
      output: {
        entryFileNames: 'dashboard-assets/[name].js',
        chunkFileNames: 'dashboard-assets/[name].js',
        assetFileNames: 'dashboard-assets/[name].[ext]',
      },
    },
    target: 'es2020',
  },
});
