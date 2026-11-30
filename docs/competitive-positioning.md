# 競合ポジショニング — Japan Real Estate Intel MCP

## 1行で

**10都道府県の地価・災害リスク・用途地域・融資CF・将来予測を16ツールで横断分析。MCP Appsインラインウィジェット・2D地図・PDF/Excel出力まで一貫対応。**

---

## この MCP が向いている人

| ペルソナ | 典型ユースケース |
|----------|------------------|
| 不動産仲介・投資営業 | 初回面談前のエリア整理、客前PDFレポート、都道府県比較 |
| 投資家・仕入担当 | 価格アービトラージ検出、レバレッジ10年CF試算、ポートフォリオ最適化 |
| 店舗開発・法人担当 | 商圏人流・競合分析（`evaluate_store_location`）、用途地域・建築法規チェック |
| 開発者・AI 担当 | Claude / ChatGPT / Cursor から認証不要・単一エンドポイントで不動産データを統合 |

---

## よくある「別 MCP」との違い

| 観点 | MLIT API 系（例: reinfolib-mcp） | Japan Real Estate Intel (v8.0.0) |
|------|-----------------------------------|----------------------------------|
| 主目的 | 国交省 **不動産情報ライブラリ API** のラッパー | **意思決定・実務ワークフロー**（エリア統合分析→CF試算→比較→レポート） |
| データ | ライブ API 中心（APIキー必須の場合あり） | **10都道府県の同梱CSV/SQLite** + 任意で MLIT / e-Stat / Google APIs |
| クロス分析 | 単一データ種別が多い | 地価×災害リスク×人流×教育×交通を **`analyze_area` で統合** |
| UI | なし or 最小 | **MCP Apps インラインカードウィジェット + オンデマンド2D Leaflet地図** |
| 出力 | JSON / テキスト | Markdown / **PDF**（レポート）/ **Excel OOXML**（比較）/ **CSV**（最適化） |

補足: 国交省 API キー（`MLIT_API_KEY`）を設定すると最新取引データも自動連携します。

---

## Free / Pro の一覧（[`src/tiers.ts`](../src/tiers.ts) 準拠 — 全16ツール）

### Free ティア（10ツール）

`search`, `fetch`, `analyze_area`, `assess_property_risk`, `discover_opportunities`, `detect_arbitrage_signals`, `simulate_leveraged_cashflow`, `forecast_market_trend`, `check_zoning`, `open_map_dashboard`

### Pro ティア（追加6ツール）

`evaluate_store_location`, `get_real_estate_macro_snapshot`, `review_purchase_recommendation`, `compare_prefectures`（OOXML Excel出力対応）, `optimize_portfolio`（CSV出力対応）, `generate_area_report`（PDF出力対応）

サーバー既定は `DEFAULT_TIER=free`。デモ・本番のプラン設定は [pro-demo-setup.md](./pro-demo-setup.md) を参照。

---

## 信頼・法務

| 項目 | URL / 備考 |
|------|------------|
| ライセンス | AGPL-3.0-only |
| 本番 | https://realestate-mcp.jp |
| プライバシー | https://realestate-mcp.jp/privacy-policy.html |
| 利用規約 | https://realestate-mcp.jp/terms.html |
| 変更履歴 | [CHANGELOG.md](../CHANGELOG.md) |

---

## 掲載・発見経路

進捗チェックリスト: [listing-checklist.md](./listing-checklist.md)  
Registry 手順: [registry-submission.md](./registry-submission.md)  
成長プレイブック: [growth-playbook.md](./growth-playbook.md)  
事例: [customer-stories.md](./customer-stories.md)
