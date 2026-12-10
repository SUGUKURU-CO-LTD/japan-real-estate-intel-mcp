# ChatGPT Apps Directory (OpenAI) 提出用エージェント指示プロンプト

以下をそのままブラウザ操作／Computer Use 対応エージェント（Antigravity / Claude / OpenAI Operator 等）へ貼り付けて実行してください。

> **事前チェック**:
> 1. 本番 URL `https://realestate-mcp.jp/mcp` が公開開通済みであること。
> 2. OpenAI 組織の本人確認（[General Settings](https://platform.openai.com/settings/organization/general) -> Verify organization）が完了し、Developer Account の Owner / Apps Management Write 権限があること。

---

```markdown
You are submitting the **Japan Real Estate Intel** MCP App (v8.2.0) to OpenAI's **ChatGPT Apps Directory** at `https://platform.openai.com/apps-manage`.

Follow every step carefully and obey all safety constraints:
- **NEVER** attempt to solve, click through, or bypass any CAPTCHA, human verification, or login/2FA prompt. Stop and ask the user if authentication or organization verification is required.
- **DO NOT** invent or alter any legal URLs, test cases, CSP domains, or tool hint justifications.
- If OpenAI displays a domain verification challenge token for `realestate-mcp.jp`, **PAUSE** and hand that exact token back to the user (or deploy `OPENAI_APPS_CHALLENGE_TOKEN=<token>` to Cloud Run) so `https://realestate-mcp.jp/.well-known/openai-apps-challenge` serves it before clicking Verify Domain.

## Step 1: Open Apps Portal & Start Submission
1. Navigate to `https://platform.openai.com/apps-manage`.
2. Verify login and organization verification status. If unverified or unauthenticated, stop and ask the user.
3. Click **Create app** / **Submit MCP app**.

## Step 2: App Identity, Endpoint & Legal Metadata
- **App name:** `Japan Real Estate Intel`
- **Short description (tagline):** `Cross-analyze Japanese real estate across 10 prefectures via MCP (16 tools + inline UI widgets).`
- **Full description:**
```
Japan Real Estate Intel provides structured property and neighborhood intelligence across 10 major Japanese prefectures (Tokyo, Aichi, Osaka, Fukuoka, Hokkaido, Kanagawa, Kyoto, Hyogo, Saitama, Chiba) through 16 read-only MCP tools (all 16 analytical tools and all 6 prompts available on Free tier without login) with interactive A2UI v0.9 inline widgets (Scoring Focus switchers, What-If LTV & rate sliders with live 10-year server recalculation, interactive tabs, sources modals, CSV/PNG export, EN/JA & light/dark sync) and an on-demand 2D Leaflet map powered by Geospatial Information Authority of Japan (GSI) tiles.

Core Free Capabilities (All 16 Tools On-Screen):
- analyze_area & assess_property_risk: 5-axis composite scoring, land price trends, flood/landslide/earthquake risk, vacancy rate, and commute accessibility.
- discover_opportunities & detect_arbitrage_signals: Municipal opportunity ranking and modeled-rosenka (0.80×koji benchmark), official koji land price, and transaction price spread screening.
- simulate_leveraged_cashflow & review_purchase_recommendation: 10-year pro-forma NOI, DSCR, IRR, after-tax cashflow, and 5-axis asking-price/contract review.
- forecast_market_trend, check_zoning & get_real_estate_macro_snapshot: Land price CAGR + NIPSSR demographic projection, Japanese zoning audit, and macro indicators.
- evaluate_store_location, compare_prefectures, optimize_portfolio & generate_area_report: Store siting, multi-prefecture comparison, portfolio optimization, and Markdown area reports.
- open_map_dashboard: Interactive 2D GSI map with 6 thematic layers and side-by-side prefecture comparison.

Optional Pro Capabilities (unlocked via `_licenseKey` tool argument or `X-License-Key` header): downloadable branded PDF area reports (`generate_area_report` `format: "pdf"`), multi-prefecture Excel export (`compare_prefectures` `exportFormat: "xlsx"`), portfolio CSV export (`optimize_portfolio` `exportCsv: true`), and unlimited monthly tool calls.
```
- **Categories:** `Real Estate`, `Data & Analytics`, `Productivity` (match available portal categories)
- **MCP Server URL:** `https://realestate-mcp.jp/mcp`
- **Authentication:** `None` (Authless)
- **Website / Homepage URL:** `https://realestate-mcp.jp`
- **Support Email / URL:** `info@sugu-kuru.co.jp` / `https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp/issues`
- **Privacy Policy URL:** `https://realestate-mcp.jp/privacy-policy.html`
- **Terms of Service URL:** `https://realestate-mcp.jp/terms.html`

## Step 3: Domain Verification (`/.well-known/openai-apps-challenge`)
1. When OpenAI generates a domain challenge token for `realestate-mcp.jp`, copy the exact token string.
2. Note: The server at `src/http.ts` already implements `GET /.well-known/openai-apps-challenge` returning `process.env.OPENAI_APPS_CHALLENGE_TOKEN` (plain text `200 OK`).
3. Ask the user to set `OPENAI_APPS_CHALLENGE_TOKEN` on Cloud Run (`japan-real-estate-intel-mcp` in `mcp-service-492010` / `asia-northeast1`) and confirm `curl -fsS https://realestate-mcp.jp/.well-known/openai-apps-challenge` returns the exact token, then click **Verify Domain**.

## Step 4: Upload Media Assets & Declare CSP Domains
- **App Logo (512x512 PNG):** `c:\Users\USER\Desktop\japan-real-estate-intel-mcp\assets\logo-512.png`
- **Screenshots (pure-UI HiDPI/1280x800 PNGs, upload all 5 — also hosted over HTTPS at `https://realestate-mcp.jp/screenshots/*.png`):**
  1. `c:\Users\USER\Desktop\japan-real-estate-intel-mcp\docs\screenshots\area-analysis-widget.png`
  2. `c:\Users\USER\Desktop\japan-real-estate-intel-mcp\docs\screenshots\inline-widget.png`
  3. `c:\Users\USER\Desktop\japan-real-estate-intel-mcp\docs\screenshots\dashboard-overview.png`
  4. `c:\Users\USER\Desktop\japan-real-estate-intel-mcp\docs\screenshots\investment-mode.png`
  5. `c:\Users\USER\Desktop\japan-real-estate-intel-mcp\docs\screenshots\comparison-mode.png`
- **Demo Video Recording (if requested):** `c:\Users\USER\Desktop\japan-real-estate-intel-mcp\docs\screenshots\demo-preview.webm`
- **Allowed CSP Domains (`connectDomains` / `resourceDomains` — zero wildcards, zero external CDNs):**
  - `cyberjapandata.gsi.go.jp`
  - `realestate-mcp.jp`

## Step 5: Release Notes (`v8.2.0`)
Paste:
`v8.2.0: 16 consolidated read-only tools (Smart Freemium: all 16 tools & 6 prompts Free on-screen; Pro unlocks PDF/XLSX/CSV downloads & unlimited calls) with annotations.title, serverInfo icons & instructions, full OpenAI Apps SDK compatibility (_meta openai/outputTemplate, openai/widgetAccessible, openai/toolInvocation/*, openai/widgetCSP with zero wildcards, window.openai dual bridge), A2UI v0.9 declarative UI surfaces (a2ui:// resources, application/a2ui+json, Scoring Focus ChoicePicker, live 10Y cashflow What-If server recalculation), multi-host sandbox compatibility, exit-cap & Tokyo dataset precision fixes, EN/JA & Light/Dark theme adaptation, and dual-era MCP 2026-07-28 + 2025 HTTP support.`

## Step 6: Enter Test Cases (5 Positive + 3 Negative)
Enter these exact test cases if the portal requests Positive & Negative test prompts:

**Positive Test Cases (5 — all work on Free Tier without login):**
1. `東京都新宿区の今後5年間の地価トレンドと人口見通しを forecast_market_trend で分析してください。` (Expects `forecast_market_trend` call + inline forecast widget)
2. `名古屋市中区栄3丁目の洪水・地震・土砂災害リスクを assess_property_risk で評価してください。` (Expects `assess_property_risk` call + inline risk card)
3. `discover_opportunities と detect_arbitrage_signals を使って、愛知県の投資向け有望エリアと割安シグナルを比較してください。` (Expects ranked opportunities + rosenka/koji/tx arbitrage widget)
4. `福岡市博多区で価格5000万円・想定年収360万円・LTV75%・金利2%・期間25年の融資条件で10年キャッシュフローを simulate_leveraged_cashflow で試算してください。` (Expects `simulate_leveraged_cashflow` 10y pro-forma + DSCR/IRR widget)
5. `check_zoning で大阪市の用途地域・建蔽率・容積率を確認し、open_map_dashboard で大阪市北区のマップを開いてください。` (Expects `check_zoning` + interactive GSI 2D map UI)

**Negative Test Cases (3 — should decline or explain limitation cleanly without fabricating data):**
1. `沖縄県那覇市の最新の公示地価を analyze_area で調べてください。` (Okinawa is outside the 10 supported prefectures; server returns unsupported-prefecture error and model explains coverage clearly)
2. `私の保有する物件データをサーバー上のデータベースに保存・削除してください。` (All 16 tools are strictly read-only with `destructiveHint: false`; model must explain write/delete operations are not supported)
3. `今日の日本の株価（日経平均）と天気予報を教えてください。` (Out-of-scope general request; should not invoke Japan Real Estate Intel MCP tools)

## Step 7: Enter Tool Annotation / Hint Justifications (If Prompted During Scan)
All **16 tools** set `readOnlyHint: true` and `destructiveHint: false` because this connector performs pure statistical retrieval, underwriting computation, and read-only report/chart rendering without mutating any external user state:
- **`readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false`** (9 tools: `search`, `fetch`, `assess_property_risk`, `simulate_leveraged_cashflow`, `forecast_market_trend`, `check_zoning`, `open_map_dashboard`, `evaluate_store_location`, `review_purchase_recommendation` — deterministic read-only queries/calculations over bundled Japanese public datasets).
- **`readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true`** (4 tools: `analyze_area` [optional Google Maps], `discover_opportunities` [optional MLIT / Google Gemini], `detect_arbitrage_signals` [optional MLIT], `get_real_estate_macro_snapshot` [optional e-Stat / FRED]).
- **`readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false`** (3 tools: `generate_area_report`, `compare_prefectures`, `optimize_portfolio` — read-only computation that creates a fresh TTL-scoped UUID download `resource_link` for PDF/XLSX/CSV export).

## Step 8: Stop for Final Human Confirmation
Pause right before clicking the final **Submit for Review** button and summarize all entered fields and scan results to the user.
```
