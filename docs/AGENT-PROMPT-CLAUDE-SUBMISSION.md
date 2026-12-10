# Claude Connectors Directory 提出用エージェント指示プロンプト

以下をそのままブラウザ操作／Computer Use 対応エージェント（Antigravity / Claude / OpenAI Operator 等）へ貼り付けて実行してください。

> **事前チェック**: 本番URL `https://realestate-mcp.jp/mcp` が公開開通済み（Cloud Run `allUsers` IAM 許可 + DNS 整理完了）で、Claude.ai の Pro / Max / Team / Enterprise アカウント（Organization 管理ポータル利用権限あり）で Chrome にサインイン済みであることを確認してください。

---

```markdown
You are submitting the **Japan Real Estate Intel** remote MCP server & MCP App (v8.2.0) to Anthropic's **Claude Connectors Directory** at `https://claude.ai/directory/manage`.

Follow every step carefully and obey all safety constraints:
- **NEVER** attempt to solve, click through, or bypass any CAPTCHA, human verification, or password/2FA login screen. If login, 2FA, or CAPTCHA appears, STOP immediately and ask the user to complete it manually.
- **NEVER** invent or alter legal URLs, contact details, license keys, or tool capabilities.
- **STOP AND ASK FOR FINAL CONFIRMATION** right before clicking the final binding "Submit for Review" button so the human owner can verify the compliance checkboxes and submit.

## Step 1: Pre-flight Live Endpoint Verification (Optional if browser-only)
Verify these public endpoints return HTTP 200 (or report immediately if blocked):
- `GET https://realestate-mcp.jp/health` -> JSON with `"status":"ok"` and `"version":"8.2.0"`
- `GET https://realestate-mcp.jp/privacy-policy.html` -> HTTP 200
- `GET https://realestate-mcp.jp/terms.html` -> HTTP 200
- `GET https://realestate-mcp.jp/assets/logo-512.png` & `/favicon.ico` -> HTTP 200
- `POST https://realestate-mcp.jp/mcp` (`initialize` JSON-RPC) -> HTTP 200 with `mcp-session-id` header

## Step 2: Open Submission Portal
1. Navigate to `https://claude.ai/directory/manage`.
2. If not signed in or lacking Directory submission permission (requires Pro/Max/Team/Enterprise plan with directory access), stop and ask the user to sign in.
3. Click **Submit connector** / **New submission**.

## Step 3: Fill Connection & Authentication
- **Server URL:** `https://realestate-mcp.jp/mcp`
- **Transport:** `Streamable HTTP`
- **Authentication:** Select **`None`** (Authless public connector). Do NOT enable OAuth.
- Wait for tool discovery to sync all **16 read-only tools** (all 16 work on Free on-screen; Pro unlocks PDF/XLSX/CSV downloads & unlimited calls) and the MCP App resource (`ui://japan-real-estate-intel/dashboard`).

## Step 4: Fill Listing Metadata
- **Server name:** `Japan Real Estate Intel`
- **URL slug (cannot be changed after publish):** `japan-real-estate-intel`
- **Tagline (55 chars max):** `Japan real estate analytics across 10 prefectures.`
- **Categories:** `Data & Analytics`, `Other`
- **Documentation URL:** `https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp#readme`
- **Privacy Policy URL:** `https://realestate-mcp.jp/privacy-policy.html`
- **Support Contact:** `info@sugu-kuru.co.jp`
- **Icon URL (if URL field shown):** `https://realestate-mcp.jp/assets/logo-512.png` (or leave default `/favicon.ico`)
- **Carousel Screenshots (upload all 5 clean pure-UI PNG files in order, >=1280px wide, no prompt chrome):**
  1. `c:\Users\USER\Desktop\japan-real-estate-intel-mcp\docs\screenshots\area-analysis-widget.png`
  2. `c:\Users\USER\Desktop\japan-real-estate-intel-mcp\docs\screenshots\inline-widget.png`
  3. `c:\Users\USER\Desktop\japan-real-estate-intel-mcp\docs\screenshots\dashboard-overview.png`
  4. `c:\Users\USER\Desktop\japan-real-estate-intel-mcp\docs\screenshots\investment-mode.png`
  5. `c:\Users\USER\Desktop\japan-real-estate-intel-mcp\docs\screenshots\comparison-mode.png`
- **Description:**
```
Japan Real Estate Intel is an interactive MCP App delivering structured market analysis across 10 major Japanese prefectures (Aichi, Tokyo, Osaka, Fukuoka, Hokkaido, Kanagawa, Kyoto, Hyogo, Saitama, Chiba) through 16 read-only MCP tools (all 16 tools and all 6 prompts available on Free tier without login). Thirteen tools render live interactive A2UI v0.9 widgets right inside Claude—complete with Scoring Focus switchers, What-If LTV & interest-rate sliders with live 10-year server recalculation, interactive tabs, sources modals, CSV/PNG export, EN/JA toggle, fullscreen mode, and an on-demand 2D interactive map powered by Geospatial Information Authority of Japan (GSI) tiles.

Key Capabilities (Free Tier — All 16 Tools, No Login Required):
- analyze_area & assess_property_risk: 5-axis composite scoring, land price trend, flood/landslide/earthquake hazard risk, vacancy rate, and commute accessibility.
- discover_opportunities & detect_arbitrage_signals: Municipality investment opportunity ranking and modeled-rosenka (0.80×koji benchmark), official koji land price, and transaction price spread screening.
- simulate_leveraged_cashflow & review_purchase_recommendation: 10-year pro-forma NOI, DSCR, after-tax cashflow, IRR, equity multiple, and 5-axis asking-price/contract review.
- forecast_market_trend, check_zoning & get_real_estate_macro_snapshot: Land price CAGR + NIPSSR demographic outlook, Japanese zoning compliance audit, and prefecture macro view.
- evaluate_store_location, compare_prefectures, optimize_portfolio & generate_area_report: Retail catchment scoring, multi-prefecture comparison, portfolio optimization, and Markdown area reports.
- open_map_dashboard: On-demand 2D Leaflet dashboard with 6 thematic layers and side-by-side prefecture comparison.

Optional Pro Tier (via signed _licenseKey argument or X-License-Key header): unlocks downloadable branded PDF area reports (`generate_area_report` `format: "pdf"`), OOXML Excel exports (`compare_prefectures` `exportFormat: "xlsx"`), CSV portfolio exports (`optimize_portfolio` `exportCsv: true`), and unlimited monthly calls (Free tier includes 50 calls/month per session).
```

## Step 5: Fill Use Cases, Data Handling, Company & Testing Notes
- **Company name:** `スグクル株式会社 (Sugukuru Inc.)`
- **Company website:** `https://realestate-mcp.jp`
- **Use cases:**
```
Read-only market research, investment underwriting, hazard screening, zoning verification, and site evaluation across 10 Japanese prefectures. Users need zero login or account registration for all 16 tools (on-screen JSON/Markdown/UI analysis) and all 6 guided prompts. Optional Pro/Enterprise file exports (branded PDF, OOXML Excel, CSV) and unlimited monthly calls can be unlocked per call via the ECDSA-signed `_licenseKey` tool argument or `X-License-Key` header. All 16 tools are strictly read-only (`readOnlyHint: true`, `destructiveHint: false`).
```
- **Data handling:**
```
This connector calls Sugukuru Inc.'s own first-party analytics backend at realestate-mcp.jp, serving Sugukuru's curated statistical datasets built from Japanese public open data (MLIT, e-Stat, NTA, GSI, NIPSSR) with automatic attribution fields. It does not wrap or proxy any third-party SaaS product or external user account API. All 16 tools run cleanly on bundled Sugukuru datasets without external API keys (four tools optionally enrich results with public-agency or server-configured APIs when enabled on our backend). No personal health data, user accounts, or conversation history are stored.
```
- **Private Reviewer Testing Notes (ONLY in reviewer/testing notes field, NEVER in public listing description):**
```
Connect authlessly at https://realestate-mcp.jp/mcp and test any of the 16 tools and 6 guided prompts (recommended prompts: 1) "東京都新宿区の投資バランスと地価・災害リスクを analyze_area で分析して", 2) "愛知県名古屋市中区栄3丁目の災害リスクを assess_property_risk で評価して", 3) "discover_opportunities と compare_prefectures で愛知県と東京都の投資候補を比較して"). Note: Anonymous MCP sessions have a soft 50 tool-call/month quota per session ID. If you need a temporary reviewer `_licenseKey` to test downloadable PDF/XLSX/CSV artifact `resource_link` exports, contact info@sugu-kuru.co.jp or request one during review verification.
```

## Step 6: Review Compliance & Stop for Final Human Confirmation
1. Verify all 7 compliance items are true (no financial trading, no AI image/audio generation, no prompt injection, read-only annotations set, accurate public-agency attribution, privacy policy live).
2. Pause and present a summary of all filled fields to the user for final approval before clicking **Submit**.
```
