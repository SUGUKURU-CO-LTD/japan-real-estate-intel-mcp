> **公開終了 / Retired / Dihentikan（2026-12-17）**
>
> この MCP の公開は終了しました。`https://realestate-mcp.jp` は停止します。npm パッケージ `@sugukuru/japan-real-estate-intel-mcp` は deprecated です。新しい接続を追加しないでください。出力は鑑定評価ではなく、重要事項説明の代わりにもなりません（不動産の鑑定評価に関する法律第2条・第36条、宅建業法第35条。調査レポート R5、確認日 2026-10-12）。
>
> This public MCP is retired. `https://realestate-mcp.jp` is being shut down. The npm package `@sugukuru/japan-real-estate-intel-mcp` is deprecated. Do not add new client connections. Outputs are not a licensed real-estate appraisal and do not replace a statutory disclosure statement.
>
> MCP publik ini dihentikan. `https://realestate-mcp.jp` akan dimatikan. Paket npm `@sugukuru/japan-real-estate-intel-mcp` sudah deprecated. Jangan menambah koneksi klien baru. Keluaran ini bukan penilaian resmi dan tidak menggantikan penjelasan penting secara hukum.
>
> 詳細 / Details / Rincian: **[docs/sunset.md](docs/sunset.md)**

<p align="center">
  <a href="https://realestate-mcp.jp/dashboard.html?prefecture=aichi">
    <img src="docs/screenshots/dashboard-overview.png" width="900" alt="Japan Real Estate Intel dashboard — land price map and investment score for Aichi">
  </a>
</p>

<p align="center">
  <img src="assets/logo.svg" width="120" alt="RE Intel JP Logo">
</p>

# Japan Real Estate Intel MCP

[![npm version](https://img.shields.io/npm/v/@sugukuru/japan-real-estate-intel-mcp)](https://www.npmjs.com/package/@sugukuru/japan-real-estate-intel-mcp) [![npm downloads](https://img.shields.io/npm/dm/@sugukuru/japan-real-estate-intel-mcp)](https://www.npmjs.com/package/@sugukuru/japan-real-estate-intel-mcp) [![CI](https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp/actions/workflows/ci.yml) [![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL_3.0-blue.svg)](LICENSE) [![Node.js >= 20](https://img.shields.io/badge/node-%E2%89%A520-brightgreen)](https://nodejs.org) [![Docker](https://img.shields.io/badge/GHCR-available-blue)](https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp/pkgs/container/japan-real-estate-intel-mcp) [![MCP Registry](https://img.shields.io/badge/MCP_Registry-listed-blueviolet)](https://registry.modelcontextprotocol.io/v0.1/servers?search=japan-real-estate-intel) [![Glama](https://glama.ai/mcp/servers/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp/badges/score.svg)](https://glama.ai/mcp/servers/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp)

**Real estate intelligence across 10 Japanese prefectures via MCP (`@modelcontextprotocol/server` v2 + `@modelcontextprotocol/ext-apps`).** Analyze area scores, land prices, disaster hazard risk, zoning compliance, arbitrage spreads, store siting, 10-year leveraged cashflow, and portfolio allocation through Claude, ChatGPT, Cursor, or any MCP client.

**Registry:** `io.github.sugukurukabe/japan-real-estate-intel-mcp` (`server.json` follows the `2025-12-11` registry schema; tool list lives in `_meta["io.modelcontextprotocol.registry/publisher-provided"].tools`).

## Who This Is For (Target Audience)

- **Primary Target — Income-Property Investors, Acquisitions Teams & Investment Brokers（収益不動産投資家・仕入・投資売買仲介）:** Run 60-second pre-acquisition screening across 10 major Japanese prefectures — combining official land prices, disaster hazard risk, zoning rules, 10-year leveraged cashflow (`DSCR`/`IRR`), and client-ready PDF/Excel outputs in one thread.
- **Secondary Targets — Store Development & Real Estate AI Builders（店舗開発・不動産AI開発者）:** Evaluate retail/clinic catchment traffic (`evaluate_store_location`, `check_zoning`), or connect an authless Streamable HTTP MCP server (`https://realestate-mcp.jp/mcp`) with built-in `@modelcontextprotocol/ext-apps` inline UI cards.
- **Not Designed For（対象外）:** Live consumer rental/for-sale property portal listings (individual unit vacancies/brochures), prefectures outside the 10 supported regions, or legally binding appraisals/tax filings.

## Try in 60 seconds (Free tier — no login required)

Copy into Claude, Cursor, or ChatGPT after installing:

```
analyze_area で「東京都 新宿区」を投資視点（focus: "investment"）で分析して
```

```
discover_opportunities で愛知県の investment 向けエリアを探して。limit=5
```

Interactive 2D Map: [Dashboard (Aichi)](https://realestate-mcp.jp/dashboard.html?prefecture=aichi)

### Try Online Before Installing (Glama & MCP Inspector)

Visit our [Glama MCP server listing](https://glama.ai/mcp/servers/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp) (and [hosted Remote Connector](https://glama.ai/mcp/connectors/io.github.sugukurukabe/japan-real-estate-intel-mcp)) to:
- browse all 16 read-only tools and check the server's quality score
- test live queries online with [MCP Inspector](https://glama.ai/mcp/inspector) without installing anything locally

> **Smart Freemium — Zero dead-end paywalls:** Free tier includes **all 16 analytical tools** (on-screen JSON/Markdown/UI widgets) and **all 6 guided prompts** with no login required (up to 50 tool calls / month per session UTC). **Pro / Enterprise** (`X-License-Key` header or `_licenseKey` argument) unlocks downloadable **PDF** (`generate_area_report` `format: "pdf"` & custom branding), **Excel `.xlsx`** (`compare_prefectures` `exportFormat: "xlsx"`), **CSV** (`optimize_portfolio` `exportCsv: true`) artifacts, and **unlimited** monthly tool calls.

## Data Freshness & Trust

| Item | Detail |
|------|--------|
| **Coverage** | 10 prefectures: Aichi, Tokyo, Osaka, Fukuoka, Hokkaido, Kanagawa, Kyoto, Hyogo, Saitama, Chiba |
| **Bundled Data** | Curated representative snapshots (`data/<prefecture>/` CSV / JSON / GeoJSON / TopoJSON) for fast, offline-capable analysis and demonstrations |
| **Live Refresh** | Run `npm run data:fetch` with `MLIT_API_KEY` / `ESTAT_APP_ID` to refresh official government data locally |
| **Optional Live Enrichment** | `detect_arbitrage_signals` (`includeLive: true` with `MLIT_API_KEY`), `discover_opportunities` (`includeExternalFreshness: true` with `MLIT_API_KEY`), and `get_real_estate_macro_snapshot` (`includeExternalSeries: true` with optional `ESTAT_APP_ID` / keyless FRED CSV) enrich bundled snapshots with live public statistics |
| **SQLite Runtime** | Uses `better-sqlite3` when available, with automatic fallback to Node built-in `node:sqlite` (`DatabaseSync`) |

## Quick Install

**Claude Desktop / stdio (`npx`):**
```bash
npx @sugukuru/japan-real-estate-intel-mcp
```

**Remote Connector (Streamable HTTP — authless):**
```json
{
  "mcpServers": {
    "japan-real-estate-intel": {
      "url": "https://realestate-mcp.jp/mcp"
    }
  }
}
```
> `https://realestate-mcp.jp/mcp` requires no OAuth or login. Optional `X-Api-Key` only applies to self-hosted deployments that set `API_KEY`. `X-License-Key` / `_licenseKey` activates Pro/Enterprise tiers.

**Cursor (`.cursor/mcp.json`):**
```json
{
  "mcpServers": {
    "japan-real-estate-intel": {
      "command": "npx",
      "args": ["@sugukuru/japan-real-estate-intel-mcp"]
    }
  }
}
```

## Key Features

- **16 Consolidated Tools (All 16 Free On-Screen; Pro Unlocks PDF/XLSX/CSV Exports & Unlimited Calls)** with strict Zod `inputSchema` / `outputSchema`, `output_mode` (`compact` default for token efficiency, or `detailed`), bilingual descriptions (`EN | JA`), and official MCP tool annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`).
- **6 Guided Prompts** with `completable()` prefecture and city auto-completion.
- **7 Resources** (`realestate://land-price/{prefecture}/{area}`, `hazard://flood/{prefecture}/{area}`, `stats://population-trend/{prefecture}/{area}`, `artifact://{id}`, `ui://japan-real-estate-intel/dashboard`, `a2ui://japan-real-estate-intel/catalog`, and `a2ui://japan-real-estate-intel/surface/{tool}`).
- **Inline-First MCP Apps + OpenAI Apps SDK + A2UI v0.9 UI (`@modelcontextprotocol/ext-apps` + `org.a2ui/ui`)**:
  - Single-tool calls emit declarative **A2UI v0.9** (`application/a2ui+json`) surfaces rendered inline with accessible `Tabs`, `ScoreBar`, `DataTable`, `ChoicePicker`, and live leveraged-cashflow What-If `Slider`s, full **Light/Dark** & **EN/JA** host sync, `window.openai` dual-bridge fallback, client-side **CSV / PNG export**, and an on-demand **「地図で開く / Open on Map」** switch.
  - Zero-wildcard, least-privilege CSP (`https://cyberjapandata.gsi.go.jp` only; zero external CDNs).
  - Interactive **2D Leaflet Dashboard** (`open_map_dashboard`) with **6 verified map layers** (`land_price`, `flood_risk`, `population`, `transport`, `commercial_facilities`, `medical_facilities`) and **side-by-side prefecture comparison**.

---

## ツール一覧（全 16 統合ツール）

正確なツール一覧は [`server.json`](server.json) の `_meta["io.modelcontextprotocol.registry/publisher-provided"].tools` および [`src/tiers.ts`](src/tiers.ts) で定義されています。

### 全 16 ツール（Free プランで全ツール画面・Markdown分析が利用可能）

| ツール名 | 役割 | Pro 拡張 |
|---|---|---|
| `search` | 10都府県・市区町村・町丁目・データソース・ツールカタログを横断検索 | 月間上限解除 |
| `fetch` | `search` で取得した ID（`area:...`, `pref:...`, `tool:...` 等）の詳細を取得 | 月間上限解除 |
| `analyze_area` | 地価・総合5軸スコア・災害リスク・空き家率・人流・教育・企業・通勤アクセスを一括統合分析（ウィジェット対応） | 月間上限解除 |
| `assess_property_risk` | 浸水・土砂災害・想定地震震度による物件リスク評価と価格調整率を算出（ウィジェット対応） | 月間上限解除 |
| `discover_opportunities` | 投資・店舗出店・ファミリー・オフィスの目的に応じて有望エリアを発掘（ウィジェット対応） | 月間上限解除 |
| `detect_arbitrage_signals` | 路線価（推計/NTA）× 公示地価 × 実勢取引価格の乖離から割安・過熱シグナルを検知（ウィジェット対応） | 月間上限解除 |
| `forecast_market_trend` | 地価CAGR予測とNIPSSR将来人口推計・高齢化率推移を統合予測（ウィジェット対応） | 月間上限解除 |
| `check_zoning` | 用途地域・建蔽率・容積率・高さ制限の照会と建築計画適合チェックを一括実行（ウィジェット対応） | 月間上限解除 |
| `simulate_leveraged_cashflow` | 借入条件を含む10年レバレッジキャッシュフロー（NOI・DSCR・IRR・税引後CF・感応度）を試算（ウィジェット対応） | 月間上限解除 |
| `open_map_dashboard` | 10都府県・6レイヤー対応のインタラクティブ2D Leaflet地図ダッシュボードを開く | 月間上限解除 |
| `evaluate_store_location` | コンビニ・カフェ・ファミレス・ドラッグストア・スーパーの出店適地を8軸で評価（ウィジェット対応） | 月間上限解除 |
| `get_real_estate_macro_snapshot` | 都道府県単位のマクロ不動産指標（地価YoY・取引・人口動態・任意でe-Stat/FRED）を取得（ウィジェット対応） | 月間上限解除 |
| `review_purchase_recommendation` | 売出価格・利回り・災害リスク・契約条項（違約金・現況引渡し等）を5軸で審査（ウィジェット対応） | 月間上限解除 |
| `compare_prefectures` | 2〜5都道府県を横並び比較し、レーダーチャート・ランキング・Markdown比較表を出力（ウィジェット対応） | **Excel (`.xlsx`) 出力** |
| `optimize_portfolio` | 複数保有・検討物件のポートフォリオ配分・リスク調整後リターンを最適化（ウィジェット対応） | **CSV 出力** |
| `generate_area_report` | 投資・開発・賃貸・管理向けの包括的エリアレポート（Markdown）を生成 | **PDF 出力・自社ブランディング** |

## プロンプト一覧（全 6 種・Free プラン対応）

- `quick_start_examples`: ユースケース別の実践プロンプト例を案内
- `investment_report`: 都道府県・市区町村の投資判断レポート作成フロー
- `store_location_evaluation`: 店舗出店適地評価テンプレート
- `prefecture_comparison`: 都道府県比較テンプレート
- `market_trend_forecast`: 地価・人口動態の将来予測テンプレート
- `portfolio_optimization`: ポートフォリオ最適化テンプレート

## リソース URI（7 種）

| URI | 説明 |
|---|---|
| `realestate://land-price/{prefecture}/{area}` | 地価公示データ (JSON) |
| `hazard://flood/{prefecture}/{area}` | 浸水想定区域データ (JSON) |
| `stats://population-trend/{prefecture}/{area}` | 人口推移データ (JSON) |
| `artifact://{id}` | `generate_area_report` / `compare_prefectures` / `optimize_portfolio` が生成した PDF / XLSX / CSV ダウンロード |
| `ui://japan-real-estate-intel/dashboard` | MCP Apps / OpenAI Apps SDK 統合 UI リソース（単一 HTML バンドル） |
| `a2ui://japan-real-estate-intel/catalog` | A2UI v0.9 コンポーネント＆アクションカタログ定義 (JSON) |
| `a2ui://japan-real-estate-intel/surface/{tool}` | 各ツール対応の A2UI v0.9 宣言的サーフェステンプレート (`application/a2ui+json`) |

---

## 開発・検証

```bash
pnpm install
pnpm run lint          # tsc --noEmit
pnpm run lint:ui       # tsc -p ui-src/tsconfig.json
pnpm run lint:eslint   # eslint src/ ui-src/src/ tests/
pnpm run build         # TypeScript + Vite単一バンドル (ui/dashboard.html)
pnpm run test          # Vitest スイート
pnpm run test:coverage # Vitest カバレッジ検証
pnpm run verify:ui     # Playwright ヘッドレス Chromium スモークテスト
```

## 都道府県の追加手順

1. `data/<key>/` に基本データセット（`land_price.csv`, `population.csv`, `flood.geojson`, `earthquake.json`, `municipalities.topojson` 等）を配置
2. `src/data-loaders/<key>-loader.ts` を作成（`BaseLoader` 継承・`capabilities` 宣言）
3. `src/data-loaders/index.ts` に登録し、`src/prefecture/resolver.ts` にエイリアスを追加

## ライセンス

AGPL-3.0-only（[LICENSE](LICENSE) 参照）
