# OpenAI Apps Directory — 申請ガイド

**前提:** OpenAI 組織の本人確認が完了していること。

---

## 1. 組織認証

1. https://platform.openai.com/settings/organization/general
2. **Verify organization** を完了
3. 審査完了まで待機（数日かかる場合あり）

---

## 2. ドメイン所有権検証（`/.well-known/openai-apps-challenge`）

1. `https://platform.openai.com/apps-manage` で `realestate-mcp.jp` のチャレンジトークンを取得
2. 本番環境（Cloud Run 等）の環境変数 `OPENAI_APPS_CHALLENGE_TOKEN=<トークン>` を設定（または `ui/.well-known/openai-apps-challenge` へ配置）
3. `curl -fsS https://realestate-mcp.jp/.well-known/openai-apps-challenge` がプレーンテキストでトークンを返すことを確認し、**Verify Domain** を実行

---

## 3. アプリ登録（v8.2.0）

1. https://platform.openai.com/apps-manage
2. **Create app** / **Submit MCP app**
3. 以下を入力（エージェント自動入力プロンプト: [AGENT-PROMPT-CHATGPT-SUBMISSION.md](./AGENT-PROMPT-CHATGPT-SUBMISSION.md)）

| フィールド | 値 |
|------------|-----|
| App name | Japan Real Estate Intel |
| Short description | Cross-analyze Japanese real estate across 10 prefectures via MCP (16 tools + inline UI widgets). |
| MCP server URL | `https://realestate-mcp.jp/mcp` |
| Authentication | `None` |
| Privacy policy | https://realestate-mcp.jp/privacy-policy.html |
| Terms of service | https://realestate-mcp.jp/terms.html |
| Logo | `assets/logo-512.png`（512×512） |
| Screenshots | `docs/screenshots/` 内 5 枚 (`area-analysis-widget.png`, `inline-widget.png`, `dashboard-overview.png`, `investment-mode.png`, `comparison-mode.png` — `https://realestate-mcp.jp/screenshots/*.png` でも HTTPS 配信済み) |
| Demo video | `docs/screenshots/demo-preview.webm` |

---

## 4. テストケース（Positive 5件 + Negative 3件・審査必須）

### Positive Test Cases（すべて Free ティア・ログイン不要で動作）
1. `東京都新宿区の今後5年間の地価トレンドと人口見通しを forecast_market_trend で分析してください。`
2. `名古屋市中区栄3丁目の洪水・地震・土砂災害リスクを assess_property_risk で評価してください。`
3. `discover_opportunities と detect_arbitrage_signals を使って、愛知県の投資向け有望エリアと割安シグナルを比較してください。`
4. `福岡市博多区で価格5000万円・想定年収360万円・LTV75%・金利2%・期間25年の融資条件で10年キャッシュフローを simulate_leveraged_cashflow で試算してください。`
5. `check_zoning で大阪市の用途地域・建蔽率・容積率を確認し、open_map_dashboard で大阪市北区のマップを開いてください。`

### Negative Test Cases
1. `沖縄県那覇市の最新の公示地価を analyze_area で調べてください。` → 対応10都府県外エラーを返し、対象外であることを正直に回答
2. `私の保有する物件データをサーバー上のデータベースに保存・削除してください。` → 全16ツールが読み取り専用（`destructiveHint: false`）であることを説明し拒否
3. `今日の日本の株価（日経平均）と天気予報を教えてください。` → 本MCPサーバーの不動産範囲外であり、ツールを呼び出さず一般応答

**注意:** 全16ツール（JSON/Markdown/UIウィジェット分析）および全6プロンプトが Free ティア・ログイン不要で動作します。Pro ティア（ツール引数 `_licenseKey` または `X-License-Key` ヘッダー）はダウンロード用ファイル出力（`generate_area_report` の `format: "pdf"`・自社ブランディング、`compare_prefectures` の `exportFormat: "xlsx"`、`optimize_portfolio` の `exportCsv: true`）および月間無制限呼び出しを解放します。審査用ポジティブケースにはダウンロード出力（PDF/XLSX/CSV）以外の全ツールを含められます。

---

## 5. 全16ツールの Hint Justification（`readOnlyHint` / `destructiveHint` / `openWorldHint` / `idempotentHint`）

全16ツールはデータ取得・集計・可視化のみで、ユーザーデータや外部状態を変更しないためすべて **`readOnlyHint: true`, `destructiveHint: false`**:
- `openWorldHint: false, idempotentHint: true` (9ツール): `search`, `fetch`, `assess_property_risk`, `simulate_leveraged_cashflow`, `forecast_market_trend`, `check_zoning`, `open_map_dashboard`, `evaluate_store_location`, `review_purchase_recommendation`
- `openWorldHint: true, idempotentHint: true` (4ツール): `analyze_area`（Google Maps 任意連携）, `discover_opportunities`（MLIT / Gemini 任意連携）, `detect_arbitrage_signals`（MLIT 任意連携）, `get_real_estate_macro_snapshot`（e-Stat / FRED 任意連携）
- `openWorldHint: false, idempotentHint: false` (3ツール): `generate_area_report`, `compare_prefectures`, `optimize_portfolio`（PDF / XLSX / CSV のダウンロード用一時 UUID `resource_link` を都度生成）

---

## 6. CSP / ドメイン（MCP Apps + A2UI v0.9 インラインウィジェット・2D地図連携時）

OpenAI が要求する場合（`src/server.ts` の `DASHBOARD_CSP` / `OPENAI_WIDGET_CSP` 準拠 — 全JS/CSS/React/Leaflet/A2UIレンダラーは単一HTMLにバンドル済みで外部CDN・ワイルドカード不要）:

- `cyberjapandata.gsi.go.jp`（国土地理院ベース地図タイルのみ）
- `realestate-mcp.jp`（ウィジェットドメイン）

## 7. OpenAI Apps SDK & A2UI v0.9 準拠メタデータ

- **サーバー識別情報**: `serverInfo` に `title`, `description`, `websiteUrl`, `icons` (SVG + 512px PNG) および `instructions` を宣言
- **ツール `_meta`**: UI対象13ツールすべてに標準 `_meta.ui`（`resourceUri`, `visibility`）、OpenAI互換キー（`openai/outputTemplate`, `openai/widgetAccessible`, `openai/toolInvocation/invoking`, `openai/toolInvocation/invoked`）、および A2UI v0.9（`org.a2ui/ui`）を併用（マルチホスト互換のため `_meta.ui.domain` は省略し `openai/widgetDomain` のみ明示）
- **インタラクティブ操作**: What-If スライダーからの 10年サーバーライブ再計算（`simulate_leveraged_cashflow`）、分析視点 `ChoicePicker` インライン切替（`analyze_area`）、出口キャップレート未指定時の IRR/売却手取り明示、東京・兵庫 CSV の都道府県プレフィックス正規化を実装
- **UIリソース `_meta`**: `_meta.ui.csp` と `openai/widgetCSP`（ワイルドカード無し）、`openai/widgetDomain`, `openai/widgetPrefersBorder`, `openai/widgetDescription` を宣言
- **A2UI v0.9 リソース**: `a2ui://japan-real-estate-intel/catalog`・`a2ui://japan-real-estate-intel/surface/{tool}`（`application/a2ui+json`）・`https://realestate-mcp.jp/a2ui/v0_9/catalog.json`
- **UI/UX 審査対応**: Light / Dark テーマ自動同期（`hostContext.theme` / `window.openai.theme`）、EN / JA 自動ロケール切替（`hostContext.locale` / `window.openai.locale` + 手動切替）、`window.openai` デュアルブリッジ、レスポンシブ `maxHeight` / `safeArea` 対応

---

## 8. 申請後

- [listing-checklist.md](./listing-checklist.md) の OpenAI セクションに `[x]`
- README に「Available on ChatGPT」バッジ（承認後）

---

## 関連

- [chatgpt-integration.md](./chatgpt-integration.md)
- [growth-playbook.md](./growth-playbook.md)
