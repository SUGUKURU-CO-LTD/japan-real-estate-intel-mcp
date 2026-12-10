# ChatGPT Integration Guide

Japan Real Estate Intel MCP は ChatGPT Apps (MCP Apps) に対応しています。**インタラクティブな結果カードウィジェット・2D地図ダッシュボード・レーダーチャートが ChatGPT のチャット画面内に直接表示**されます。

## 前提条件

- ChatGPT Plus / Team / Enterprise アカウント
- **アカウント登録・API Key は不要** — `https://realestate-mcp.jp` は認証不要（authless）の公開コネクタです

## App 登録手順

1. ChatGPT の設定画面で **Apps** を開く
2. **Add App** → **Custom App (MCP)** をクリック
3. 以下を入力:
   - **Name**: Japan Real Estate Intel
   - **Server URL**: `https://realestate-mcp.jp/mcp`
   - **Authentication**: None（認証不要のまま。何も入力しない）
4. **Connect** をクリック
5. `search`・`fetch`・`analyze_area`・`open_map_dashboard` など **合計 16 ツール**（全16ツール画面分析無料・PDF/XLSX/CSV出力は Pro）が表示されれば成功

> **Pro/Enterprise限定ツールを試す場合のみ**: ツール引数 `_licenseKey`（またはHTTPヘッダー `X-License-Key`）にStripe決済後発行のライセンスキーを渡してください。ChatGPT Appsの「Authentication」欄はこの仕組みとは無関係です。

## 埋め込み UI（MCP Apps + OpenAI Apps SDK + A2UI v0.9）

分析系 12 ツール（`analyze_area`, `assess_property_risk`, `discover_opportunities`, `detect_arbitrage_signals`, `simulate_leveraged_cashflow`, `forecast_market_trend`, `check_zoning`, `evaluate_store_location`, `get_real_estate_macro_snapshot`, `review_purchase_recommendation`, `compare_prefectures`, `optimize_portfolio`）はチャット内に **A2UI v0.9**（`application/a2ui+json`）ベースのコンパクトな **インタラクティブカードウィジェット**（タブ切替・スコアバー・データテーブル・融資What-Ifスライダー・EN/JA・Light/Dark自動追従）を描画します。地図全体を見たい場合は **`open_map_dashboard`** またはカード下部の **「🗺️ 地図で開く / Open on Map」** で 2D Leaflet マップに切り替わります。

- **OpenAI Apps SDK 互換メタデータ**: `openai/outputTemplate`, `openai/widgetAccessible`, `openai/toolInvocation/invoking`, `openai/toolInvocation/invoked`, `openai/widgetCSP`（ワイルドカード無し、`https://cyberjapandata.gsi.go.jp` のみ）, `openai/widgetDescription`, `openai/widgetDomain`, `openai/widgetPrefersBorder`, および `window.openai` デュアルブリッジを標準搭載。
- **A2UI v0.9 リソース**: `a2ui://japan-real-estate-intel/catalog`・`a2ui://japan-real-estate-intel/surface/{tool}`・`https://realestate-mcp.jp/a2ui/v0_9/catalog.json` で宣言的レイアウトとデータモデルを分離配信。

```
User: "名古屋市中区の投資スコア・地価トレンド・災害リスクを教えて"
  ↓
ChatGPT → analyze_area({ prefecture: "愛知県", area: "名古屋市中区" })
  ↓ インライン KPI カードウィジェット + Markdown サマリ表示
  ↓ （任意）ユーザーが「🗺️ 地図で開く」をクリック、または open_map_dashboard()
ChatGPT → 2D Leaflet マップ（地価・災害リスク・人口動態・交通・商業施設・医療施設の6レイヤー）展開
```

### 表示されるビジュアル

| 機能 | 内容 |
|---|---|
| **インライン分析カード** | 12ツール専用の KPI・トーン色分け・要約・上位リストカード + CSV/PNG出力 |
| **2D 地図 (`open_map_dashboard`)** | Leaflet × 国土地理院タイルによる地価・災害リスク・人口動態・交通・商業施設・医療施設6レイヤー地図 |
| **都道府県比較 (`compare_prefectures`)** | 5軸レーダーチャート・ランキング・OOXML Excel（`.xlsx`）ダウンロード |
| **融資CF試算 (`simulate_leveraged_cashflow`)** | 1年目CoC・DSCR・10年IRR・エクイティ倍率・税引後収支サマリ |

## search / fetch ワークフロー

ChatGPT の Deep Research / search・fetch 仕様にも対応しています：

```
User: "名古屋市中村区の不動産データについて教えて"
  ↓
ChatGPT → search({ query: "名古屋市中村区" })
  ↓ results: [{ id: "area:aichi:名古屋市中村区", title: "...", url: "..." }, ...]
  ↓
ChatGPT → fetch({ id: "area:aichi:名古屋市中村区" })
  ↓ { title, text (Markdown), url, metadata }
```

## おすすめの質問例

### 投資分析（Free）

```
analyze_area で名古屋市中区の投資スコア・地価推移・災害リスクを分析して。
```

```
愛知県で投資向けエリアを discover_opportunities で上位5件探して。
```

### レバレッジCF・価格アービトラージ・将来予測（Free）

```
detect_arbitrage_signals で愛知県の割安シグナル（routes/路線価 vs 公示 vs 取引）を調べて。
```

```
simulate_leveraged_cashflow で名古屋市中区・価格5000万円・年間賃料360万円・LTV75%・金利2.0%・25年返済の10年収支を試算して。
```

```
forecast_market_trend で名古屋市中区の5年後地価と2050年人口予測を出して。
```

### Pro ツール（要ライセンスキー / `DEFAULT_TIER=pro`）

```
compare_prefectures で東京都・大阪府・愛知県を比較して。
```

```
generate_area_report で名古屋市中区の投資レポートを PDF で出力して。
```

## 対応都道府県 (10)

愛知県、東京都、大阪府、福岡県、北海道、神奈川県、京都府、兵庫県、埼玉県、千葉県

## トラブルシューティング

| 症状 | 原因 | 対処 |
|---|---|---|
| ツールが表示されない | App 未登録 or URL 誤り | Server URL が `/mcp` で終わっているか確認 |
| 401 Unauthorized | 自己ホストで `API_KEY` を設定している場合のみ発生 | 公開インスタンス（`https://realestate-mcp.jp`）は認証不要のため通常は起きない |
| Pro/Enterprise限定ツールが拒否される | Free ティアの制限 | `_licenseKey` 引数または `X-License-Key` ヘッダーに署名済みキーを渡す |
| ウィジェットが表示されない | ホストの MCP Apps 非対応または無効 | 最新の ChatGPT / Claude を使用し、`text/html;profile=mcp-app` をサポートしているか確認 |
| search が空を返す | クエリが短すぎる | 2文字以上の具体的な地名・都道府県名を使用 |
