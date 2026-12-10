# Test Prompts for Directory Submissions (v8.2.0)

These prompts and expected responses align with the 16-tool v8.2.0 Smart Freemium architecture (all 16 analytical tools & 6 prompts available on Free tier; Pro unlocks PDF/XLSX/CSV downloadable exports & unlimited calls) for OpenAI Apps Directory and Claude Connectors Directory reviews.

---

## Test 1: Market & Demographic Forecast (Free Tier)

**Prompt (EN):**
> Forecast land price trends and 2050 demographic outlook for Naka Ward, Nagoya over the next 5 years.

**Prompt (JP):**
> 愛知県名古屋市中区の今後5年間の地価トレンドと人口推移見通しを予測してください。

**Expected Tool Call:**
```json
{ "tool": "forecast_market_trend", "args": { "prefecture": "愛知県", "city": "名古屋市中区", "horizon": "5y" } }
```

**Expected Output Contains:**
- Land price CAGR (`priceCagrPct`), direction, and projected sqm price
- NIPSSR 10-year population change and 2035 aging / 2050 decline rates
- Inline MCP Apps widget with format-aware KPI indicators and "地図で開く" button

---

## Test 2: Disaster Risk Assessment (Free Tier)

**Prompt (EN):**
> Assess the disaster risk for Naka Ward, Nagoya — flood, earthquake, and landslide.

**Prompt (JP):**
> 名古屋市中区栄3丁目の災害リスク（浸水・地震・土砂災害）を評価してください。

**Expected Tool Call:**
```json
{ "tool": "assess_property_risk", "args": { "prefecture": "愛知県", "address": "名古屋市中区栄3丁目" } }
```

**Expected Output Contains:**
- `overallRiskScore` (0-100) and `riskLevel`
- Flood, earthquake, and landslide breakdown
- Mitigation recommendations and inline risk widget

---

## Test 3: Opportunity Discovery & Price Arbitrage (Free Tier)

**Prompt (EN):**
> Scan Aichi Prefecture for undervalued residential investment opportunities and arbitrage signals.

**Prompt (JP):**
> 愛知県の不動産投資向け有望エリアと価格アービトラージ（路線価・公示・取引の乖離）シグナルをスキャンしてください。

**Expected Tool Calls:**
```json
{ "tool": "discover_opportunities", "args": { "prefecture": "愛知県", "goal": "investment", "limit": 5 } }
```
```json
{ "tool": "detect_arbitrage_signals", "args": { "prefecture": "愛知県", "limit": 8 } }
```

**Expected Output Contains:**
- Ranked municipality opportunity cards with scores and rationale
- Price triangulation spread between estimated rosenka, koji land price, and transaction prices

---

## Test 4: Store Location Evaluation (Pro Tier)

**Prompt (EN):**
> Evaluate Nakamura Ward, Nagoya as a location for opening a cafe within 500m radius.

**Prompt (JP):**
> 愛知県名古屋市中村区（半径500m）でカフェ出店の適地を評価してください。

**Expected Tool Call:**
```json
{ "tool": "evaluate_store_location", "args": { "prefecture": "愛知県", "city": "名古屋市中村区", "storeType": "cafe", "radiusM": 500 } }
```

**Expected Output Contains:**
- Overall suitability score (0-100) and breakdown (`humanFlow`, `transport`, `competition`)
- Competitor landscape and differentiation suggestions

---

## Test 5: Prefecture Comparison (Pro Tier)

**Prompt (EN):**
> Compare Tokyo, Osaka, and Aichi prefectures for real estate investment potential.

**Prompt (JP):**
> 東京都・大阪府・愛知県の不動産投資ポテンシャルを比較してください。

**Expected Tool Call:**
```json
{ "tool": "compare_prefectures", "args": { "prefectures": ["東京都", "大阪府", "愛知県"] } }
```

**Expected Output Contains:**
- Scores per prefecture across price, risk, human flow, transport, commercial, and investment metrics
- Rankings and diff highlights (optional OpenXML `.xlsx` export via `resource_link` when `exportFormat: "xlsx"`)
