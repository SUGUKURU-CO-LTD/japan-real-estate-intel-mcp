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

## 3. アプリ登録（v8.1.1）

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
| Screenshots | `docs/screenshots/` 内 4 枚 (`dashboard-overview.png`, `investment-mode.png`, `comparison-mode.png`, `inline-widget.png`) |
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
- `openWorldHint: true, idempotentHint: true` (4ツール): `analyze_area`, `discover_opportunities`, `detect_arbitrage_signals`, `get_real_estate_macro_snapshot`（MLIT / e-Stat / FRED / Google Maps / Gemini API に任意接続）
- `openWorldHint: false, idempotentHint: false` (3ツール): `generate_area_report`, `compare_prefectures`, `optimize_portfolio`（PDF / XLSX / CSV のダウンロード用一時 UUID `resource_link` を都度生成）

---

## 6. CSP / ドメイン（MCP Apps インラインウィジェット・2D地図連携時）

OpenAI が要求する場合（`src/server.ts` の `DASHBOARD_CSP` 準拠 — 全JS/CSSはバンドル済みで外部CDN不要）:

- `cyberjapandata.gsi.go.jp`
- `tile.openstreetmap.org`
- `*.tile.openstreetmap.org`
- `realestate-mcp.jp`

---

## 5. 申請後

- [listing-checklist.md](./listing-checklist.md) の OpenAI セクションに `[x]`
- README に「Available on ChatGPT」バッジ（承認後）

---

## 関連

- [chatgpt-integration.md](./chatgpt-integration.md)
- [growth-playbook.md](./growth-playbook.md)
