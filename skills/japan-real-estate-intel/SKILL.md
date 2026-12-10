---
name: japan-real-estate-intel
description: Analyze Japanese real estate across 10 major prefectures (Tokyo, Aichi, Osaka, Fukuoka, Hokkaido, Kanagawa, Kyoto, Hyogo, Saitama, Chiba) using Japan Real Estate Intel MCP's 16 tools, MCP Apps inline widgets, and interactive 2D GSI map. Use for land price research, hazard risk, zoning, cashflow underwriting, market forecasting, store siting, or portfolio optimization.
---

# Japan Real Estate Intel Workflow Guide

You have access to the **Japan Real Estate Intel MCP** server (`16` read-only tools — all 16 tools and all 6 prompts work on Free tier for on-screen JSON/Markdown/UI analysis; Pro unlocks downloadable PDF/XLSX/CSV exports and unlimited monthly calls), plus interactive **MCP Apps** inline UI widgets and the 2D Geospatial Information Authority of Japan (GSI) map dashboard.

## 1. Supported Prefectures (10)
`東京都` (`tokyo`), `愛知県` (`aichi`), `大阪府` (`osaka`), `福岡県` (`fukuoka`), `北海道` (`hokkaido`), `神奈川県` (`kanagawa`), `京都府` (`kyoto`), `兵庫県` (`hyogo`), `埼玉県` (`saitama`), `千葉県` (`chiba`).

## 2. Recommended Tool Routing

### All 16 Tools (Free On-Screen — No Login / No Key Required)
- **`analyze_area`**: Default first step for any municipality or chōchōme question (5-axis composite score, land price trend, disaster risk, vacancy rate, commute accessibility). Use `output_mode: "compact"` (default) when an inline MCP App widget renders, or `"detailed"` for full Markdown narrative.
- **`assess_property_risk`**: Flood, landslide, and earthquake risk scoring for an address/municipality.
- **`discover_opportunities`**: Scan municipalities in a prefecture ranked by goal (`investment`, `store`, `family`, `office`, `development`).
- **`detect_arbitrage_signals`**: Triangulate rosenka (inheritance tax land value), koji official land price, and transaction prices (`discount`, `inheritance_edge`, `overheated`, `fair`).
- **`simulate_leveraged_cashflow`**: 10-year pro-forma NOI, debt service, after-tax CF, DSCR, IRR, equity multiple, and sensitivity grid.
- **`forecast_market_trend`**: Combined land price CAGR projection (`3y`/`5y`/`10y`) + NIPSSR demographic & aging trajectory.
- **`check_zoning`**: Look up local zoning (用途地域, building coverage, FAR) and optionally audit a proposed building plan.
- **`evaluate_store_location`**: Trade-area, foot-traffic, and competitor analysis (`convenience`, `family_restaurant`, `cafe`, `drugstore`, `supermarket`).
- **`get_real_estate_macro_snapshot`**: Land price YoY, 3-year transactions, 2050 population decline, plus optional e-Stat starts & FRED policy rate.
- **`review_purchase_recommendation`**: 5-axis asking-price, yield, risk, future potential, and contract clause review.
- **`open_map_dashboard`**: Opens the interactive 2D GSI map dashboard (also available directly via the Antigravity side-pane `"+"` menu and left sidebar entrypoint). Pass `{}` for the default Aichi overview, or specify `{ prefecture, area, layer }`.
- **`search` / `fetch`**: Search catalog IDs (`area:...`, `tool:...`, `future:...`) and retrieve full Markdown documents.

### Pro / Enterprise Exports (Unlock via `X-License-Key` or `_licenseKey`)
All 3 tools below run on Free tier for JSON/Markdown/UI analysis; pass an ECDSA-signed license key via `X-License-Key` or the **`_licenseKey`** tool argument to unlock downloadable file artifacts and unlimited monthly calls:
- **`compare_prefectures`**: Cross-prefecture comparison (2–5 prefectures); `exportFormat: "xlsx"` generates an OOXML `.xlsx` `resource_link` (Pro).
- **`optimize_portfolio`**: Multi-property yield/risk/diversification optimization; `exportCsv: true` generates a `.csv` `resource_link` (Pro).
- **`generate_area_report`**: Comprehensive Markdown report (Free); `format: "pdf"` or custom branding (`companyName`/`agentName`/`disclaimer`/`footerContact`) generates a PDF `resource_link` (Pro).

## 3. Best Practices
- Always surface the **attribution** field returned by tools when summarizing public Japanese statistics (MLIT, e-Stat, NTA, GSI, NIPSSR).
- If an area query lacks a prefecture, confirm whether the user wants 東京都, 愛知県, 大阪府, or another supported prefecture rather than guessing across prefectures.
- Never fabricate coordinates, prices, or zoning ratios not returned by a tool or resource (`realestate://land-price/{prefecture}/{area}`, `hazard://flood/{prefecture}/{area}`, `stats://population-trend/{prefecture}/{area}`).
