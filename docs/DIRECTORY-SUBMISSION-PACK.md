# Directory Submission Kit — Japan Real Estate Intel MCP (v8.2.0)

主要 MCP ディレクトリ（Anthropic MCP Registry / Glama / Claude Connectors / OpenAI Apps / Google Antigravity Plugin / Smithery / mcp.so / awesome-mcp-servers）へそのまま提出できるよう、本番確認手順と各ポータル用コピペ値を1ファイルにまとめた統合キットです。

- Claude Connectors 提出用エージェント指示: [AGENT-PROMPT-CLAUDE-SUBMISSION.md](./AGENT-PROMPT-CLAUDE-SUBMISSION.md)
- ChatGPT Apps 提出用エージェント指示: [AGENT-PROMPT-CHATGPT-SUBMISSION.md](./AGENT-PROMPT-CHATGPT-SUBMISSION.md)

---

## 0. 提出前リリース＆本番デプロイ確認チェックリスト

ディレクトリ審査では公開エンドポイント（`https://realestate-mcp.jp`）と公開パッケージ（`npm` / `GHCR`）への実アクセスが行われます。提出前に以下を順に確認してください。

### 0-1. Git タグ公開 & npm / GHCR / Registry 反映

```powershell
# 1. コミット後、v8.1.0 タグを push（release.yml / docker.yml / registry-publish.yml が起動）
.\scripts\publish-release.ps1

# 2. npm 公開反映確認（8.1.0 が返ること）
npm view @sugukuru/japan-real-estate-intel-mcp version

# 3. GitHub Container Registry 確認
docker pull ghcr.io/sugukuru-co-ltd/japan-real-estate-intel-mcp:8.1.0
```

### 0-2. 本番サーバー（`https://realestate-mcp.jp`）再ビルド＆稼働確認

本番 VPS 上で `.env.production` に `API_KEY` が **未設定**（authless 公開運用）であることを確認し、コンテナを再ビルドします:

```bash
git pull
docker compose --profile caddy up -d --build

# 疎通・静的アセット・法的ページ・Streamable HTTP initialize 確認
curl -fsS https://realestate-mcp.jp/health
curl -fsSI https://realestate-mcp.jp/assets/logo.svg
curl -fsSI https://realestate-mcp.jp/privacy-policy.html
curl -fsSI https://realestate-mcp.jp/terms.html
curl -i -X POST https://realestate-mcp.jp/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","clientInfo":{"name":"verify","version":"1.0.0"},"capabilities":{}}}'
```

### 0-3. 審査員用 Pro/Enterprise デモライセンスキー発行（任意）

Claude Connectors 等のレビュアーが Pro 限定 6 ツール（`generate_area_report` PDF / `compare_prefectures` Excel 等）も検証できるよう、本番の `LICENSE_PRIVATE_KEY_PEM` で期限付きキーを発行しレビュー用メモ欄に添えてください:

```bash
pnpm run build:server
LICENSE_PRIVATE_KEY_PEM="$(cat private.pem)" \
  node scripts/generate-license.js "Directory Reviewer" enterprise 3
```

---

## 1. Anthropic Official MCP Registry

- **参照マニフェスト:** [`server.json`](../server.json)（`2025-12-11` schema、16ツール同期を `tests/server_json_tools_sync.test.ts` で保証）
- **Registry 識別子:** `io.github.sugukurukabe/japan-real-estate-intel-mcp`
- **CI 自動公開:** GitHub Release 公開時に [`.github/workflows/registry-publish.yml`](../.github/workflows/registry-publish.yml) が実行（要 `MCP_REGISTRY_TOKEN` シークレット）。手動公開する場合（macOS/Linux/WSL）:

```bash
mcp-publisher login github
mcp-publisher publish --file server.json
curl -s "https://registry.modelcontextprotocol.io/v0.1/servers?search=japan-real-estate-intel"
```

---

## 2. Glama.ai

1. https://glama.ai/mcp/servers へサインイン → **Submit Server**
2. **Ownership ファイル:** [`glama.json`](../glama.json)（配置済み）
3. **Inspection Dockerfile:** [`Dockerfile.glama`](../Dockerfile.glama) を指定（`dist/index.js` stdio + `ui/`・`assets/` 同梱。HTTP 用の `Dockerfile` ではない点に注意）

| 項目 | 入力値 |
|---|---|
| **Repository URL** | `https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp` |
| **Server Name** | `Japan Real Estate Intel` |
| **Category** | `Real Estate` / `Data` |
| **Short Description** | `Cross-analyze Japanese real estate across 10 prefectures: land price, hazard risk, zoning, cashflow, forecasts & inline MCP Apps.` |
| **Logo** | `assets/logo-512.png` |
| **Screenshots** | `docs/screenshots/dashboard-overview.png`, `investment-mode.png`, `comparison-mode.png`, `inline-widget.png` |

> Glama 承認後、PR [#6630](https://github.com/punkpeye/awesome-mcp-servers/pull/6630) に Glama スコアバッジを追記してください。

---

## 3. Claude Connectors Directory (Anthropic)

Claude の申請ポータル [https://claude.ai/directory/manage](https://claude.ai/directory/manage) から Remote MCP Connector として提出します（詳細解説: [claude-connectors-submission.md](./claude-connectors-submission.md) / エージェント指示: [AGENT-PROMPT-CLAUDE-SUBMISSION.md](./AGENT-PROMPT-CLAUDE-SUBMISSION.md)）。

### Connection / Auth

| フィールド | 値 |
|---|---|
| **Server URL** | `https://realestate-mcp.jp/mcp` |
| **Transport** | Streamable HTTP |
| **Authentication** | **`None`（Authless）** |

### Listing

| フィールド | 値 |
|---|---|
| **Server name** | `Japan Real Estate Intel` |
| **URL slug** | `japan-real-estate-intel` |
| **Tagline** (55 chars max) | `Japan real estate analytics across 10 prefectures.` |
| **Categories** | `Real Estate`, `Data & Analytics`, `Research` |
| **Documentation URL** | `https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp#readme` |
| **Privacy Policy URL** | `https://realestate-mcp.jp/privacy-policy.html` |
| **Terms URL** | `https://realestate-mcp.jp/terms.html` |
| **Support Contact** | `info@sugu-kuru.co.jp` |
| **Icon** | `assets/logo-512.png` (512×512 PNG) |
| **Carousel Screenshots** (1280×800) | `docs/screenshots/dashboard-overview.png`, `docs/screenshots/investment-mode.png`, `docs/screenshots/comparison-mode.png`, `docs/screenshots/inline-widget.png` |

**Description (Copy-paste):**

```text
Japan Real Estate Intel provides structured market analysis across 10 major Japanese prefectures (Aichi, Tokyo, Osaka, Fukuoka, Hokkaido, Kanagawa, Kyoto, Hyogo, Saitama, Chiba) through 16 focused, read-only MCP tools (all 16 analytical tools and all 6 prompts available on Free tier without login) with official MCP Apps inline widgets and an on-demand 2D interactive map powered by Geospatial Information Authority of Japan (GSI) tiles.

Key Capabilities (Free Tier — All 16 Tools + 6 Prompts, No Login Required):
- analyze_area: 5-axis composite scoring, land price trend, disaster risk, vacancy rate, and commute accessibility.
- assess_property_risk: Flood, landslide, and earthquake risk assessment.
- discover_opportunities & detect_arbitrage_signals: Municipality investment opportunity ranking and modeled-rosenka (0.80×koji benchmark), official koji land price, and transaction price spread screening.
- simulate_leveraged_cashflow: 10-year pro-forma NOI, DSCR, after-tax cashflow, IRR, and equity multiple.
- forecast_market_trend & check_zoning: Land price CAGR + NIPSSR demographic outlook and Japanese zoning compliance audit.
- evaluate_store_location, get_real_estate_macro_snapshot & review_purchase_recommendation: 8-axis store siting, prefecture macro snapshot, and 5-axis asking price & contract clause audit.
- compare_prefectures, optimize_portfolio & generate_area_report: On-screen JSON/Markdown comparison, portfolio optimization, and area reports.
- open_map_dashboard: On-demand 2D Leaflet dashboard with 6 thematic layers and side-by-side prefecture comparison.

Optional Pro Tier (via signed X-License-Key / _licenseKey): downloadable branded PDF reports (`generate_area_report` `format: "pdf"` / custom branding), OOXML Excel export (`compare_prefectures` `exportFormat: "xlsx"`), CSV export (`optimize_portfolio` `exportCsv: true`), and unlimited monthly tool calls.
```

**Use cases / Data handling / Reviewer Note (Copy-paste):**

```text
Use cases: Read-only market research, investment underwriting, hazard screening, zoning verification, and site evaluation across 10 Japanese prefectures.

Data handling: Curated open-data snapshots sourced from Japanese public agencies (MLIT, e-Stat, NTA, GSI) with automatic attribution fields. Four open-world tools (analyze_area, discover_opportunities, get_real_estate_macro_snapshot, detect_arbitrage_signals) optionally call MLIT, e-Stat, FRED, Google Maps, or Google Gemini APIs when server keys are configured and gracefully fall back to bundled snapshots when keys are absent. No account, OAuth, or personal data collection is required.

Testing notes: Connect authlessly at https://realestate-mcp.jp/mcp and run any of the 16 tools on Free tier (e.g., analyze_area for 東京 新宿区, discover_opportunities for 愛知県, compare_prefectures for Tokyo vs Osaka, or simulate_leveraged_cashflow) plus all 6 guided prompts. Free sessions include a 50 calls/month quota per session ID. To test Pro downloadable artifact exports (`generate_area_report` with `format: "pdf"` / custom branding, `compare_prefectures` with `exportFormat: "xlsx"`, `optimize_portfolio` with `exportCsv: true`), pass this temporary Enterprise reviewer key via X-License-Key header or _licenseKey argument: <INSERT_REVIEWER_LICENSE_KEY>.
```

---

## 4. OpenAI Apps Directory / ChatGPT Apps

提出ポータル: https://platform.openai.com/apps-manage （手順詳細: [openai-apps-submission.md](./openai-apps-submission.md) / エージェント指示: [AGENT-PROMPT-CHATGPT-SUBMISSION.md](./AGENT-PROMPT-CHATGPT-SUBMISSION.md) / ドメイン検証: `/.well-known/openai-apps-challenge`）

| フィールド | 入力値 |
|---|---|
| **App name** | `Japan Real Estate Intel` |
| **Short description** | `Cross-analyze Japanese real estate across 10 prefectures via MCP (16 tools + inline UI widgets).` |
| **MCP Server URL** | `https://realestate-mcp.jp/mcp` |
| **Authentication** | `None` |
| **Privacy policy** | `https://realestate-mcp.jp/privacy-policy.html` |
| **Terms of service** | `https://realestate-mcp.jp/terms.html` |
| **Logo** | `assets/logo-512.png` (512×512) |
| **Screenshots** (4 files, 1280×800) | `dashboard-overview.png`, `investment-mode.png`, `comparison-mode.png`, `inline-widget.png` |
| **Allowed CSP Domains** (`DASHBOARD_CSP`) | `cyberjapandata.gsi.go.jp`, `tile.openstreetmap.org`, `*.tile.openstreetmap.org`, `realestate-mcp.jp` |

**Free Tier Test Prompts (3):**

1. `愛知県名古屋市中区の今後5年間の地価トレンドと人口推移見通しを forecast_market_trend で予測してください。`
2. `名古屋市中区栄3丁目の災害リスク（浸水・地震・土砂災害）を assess_property_risk で評価してください。`
3. `discover_opportunities と detect_arbitrage_signals を使って、愛知県の投資向け有望エリアと割安シグナルを分析してください。`

---

## 5. Smithery.ai / mcp.so / awesome-mcp-servers PR

### Smithery.ai (https://smithery.ai)

- **マニフェスト:** [`smithery.yaml`](../smithery.yaml)（配置済み）
- **Package:** `@sugukuru/japan-real-estate-intel-mcp`
- **Remote URL:** `https://realestate-mcp.jp/mcp`
- **Homepage:** `https://realestate-mcp.jp/dashboard.html`
- **Tags:** `real-estate`, `japan`, `land-price`, `investment`, `mcp`, `mcp-apps`, `zoning`, `cashflow`

### mcp.so (https://mcp.so/submit)

- **Repository URL:** `https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp`
- **Name:** `Japan Real Estate Intel`
- **npm:** `@sugukuru/japan-real-estate-intel-mcp`
- **Homepage:** `https://realestate-mcp.jp/dashboard.html`
- **Description:** `Cross-analyze Japanese real estate across 10 prefectures via 16 MCP tools — land price, hazard risk, zoning, leveraged cashflow, market forecast, and interactive MCP Apps UI.`

### awesome-mcp-servers PR #6630

https://github.com/punkpeye/awesome-mcp-servers/pull/6630

```markdown
- [SUGUKURU-CO-LTD/japan-real-estate-intel-mcp](https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp) 📇 ☁️ 🏠 🍎 🪟 🐧 - Cross-analyze land prices, disaster risk, zoning, leveraged cashflow, market forecasts, and portfolio allocation across 10 Japanese prefectures with 16 MCP tools and inline MCP Apps UI widgets. npm: `@sugukuru/japan-real-estate-intel-mcp`
```

---

## 6. Google Antigravity Native Plugin & MCP App

Google Antigravity 向けの公式バンドル・拡張設定も同梱済みです:

- **プラグイン定義:** [`plugin.json`](../plugin.json)（名前: `japan-real-estate-intel`、ロゴ: `assets/logo.svg`、`suggestedPrompts` 3本）
- **リモートMCP設定:** [`mcp_config.json`](../mcp_config.json)（`https://realestate-mcp.jp/mcp` Streamable HTTP）
- **同梱ワークフロースキル:** [`skills/japan-real-estate-intel/SKILL.md`](../skills/japan-real-estate-intel/SKILL.md)
- **Antigravity UI エントリポイント:** `open_map_dashboard` に `com.google.antigravity/ui.entrypoints`（`aux_pane`「不動産マップ」・`global`「日本不動産マップ」）を宣言済み（`src/server.ts`）
- **ローカル即時インストール:** `~/.gemini/config/plugins/japan-real-estate-intel/` へ本リポジトリ（または `plugin.json` / `mcp_config.json` / `assets/` / `skills/`）を配置するだけで即時認識・利用可能です。
