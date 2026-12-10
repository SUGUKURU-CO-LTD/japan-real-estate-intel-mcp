# 競合ポジショニング — Japan Real Estate Intel MCP

## 1行で

**日本の主要10都府県で「買う・貸す・出店する」を検討する不動産投資家・仕入/売買仲介・店舗開発向けの一次スクリーニング＆投資試算 MCP。地価・災害リスク・用途地域・10年融資CFを16ツール＋インラインUI＋2D地図＋PDF/Excel出力で60秒完結。**

---

## ターゲット定義（明確な優先順位）

### 1. Primary Target（最優先ターゲット / ICP）

**収益不動産の投資家・仕入担当者・投資系売買仲介**

- **抱えている課題**: 検討案件ごとに地価公示・ハザードマップ・人口動態・通勤利便・融資CFを複数サイト（国交省・自治体PDF・路線価図・Excel）で横断調査する手間が重い。
- **提供する価値**: 「エリア評価 → 割安/過熱スクリーニング → 10年レバレッジCF（DSCR/IRR）→ 客前PDFレポート」までを1つの会話スレッド内で即座に完結。

### 2. Secondary Targets（第2ターゲット）

| セグメント | 想定ユーザー | 主な提供価値 |
|---|---|---|
| **店舗開発・法人立地** | 飲食・小売・クリニック等の出店企画・テナント仲介 | 人流・駅乗降客数・競合施設・用途地域（建蔽/容積/高さ）を `evaluate_store_location` / `check_zoning` で即時一次判定 |
| **不動産テック / AI開発者** | Claude / ChatGPT / Cursor / 自社AIエージェント開発者 | 認証不要・単一 Streamable HTTP URL（`https://realestate-mcp.jp/mcp`）＋公式 `@modelcontextprotocol/ext-apps` インラインUIを即統合 |

### 3. Explicit Non-Targets（対象外・使われない用途）

- **一般的な個人賃貸・マイホームの物件探し**（SUUMO / HOME'S のような最新募集・空室物件一覧や内見手配は非対象）
- **対象10都府県以外のエリア**（愛知・東京・大阪・福岡・北海道・神奈川・京都・兵庫・埼玉・千葉以外はエラーを返し推測しない）
- **不動産鑑定評価書・相続税申告・法的適合証明の代替**（推計路線価 0.80×公示 や代表スナップショットに基づくスクリーニングであり、最終契約・税務は専門家確認が前提）

---

## ターゲット別 最短ワークフロー（3ステップ）

| ターゲット | ステップ1（発掘・判定） | ステップ2（詳細試算・法規） | ステップ3（比較・共有） |
|---|---|---|---|
| **投資家・仕入仲介** | `discover_opportunities` / `detect_arbitrage_signals` | `analyze_area` → `simulate_leveraged_cashflow` | `generate_area_report` (PDF) / `optimize_portfolio` (CSV) |
| **店舗開発・開発企画** | `assess_property_risk` | `evaluate_store_location` → `check_zoning` | `open_map_dashboard` (2D地図比較) |
| **AI/開発者・比較調査** | `search` / `fetch` | `forecast_market_trend` → `get_real_estate_macro_snapshot` | `compare_prefectures` (Excel OOXML) |

---

## よくある「別 MCP」との違い

| 観点 | MLIT API 系（例: reinfolib-mcp） | Japan Real Estate Intel (v8.2.0) |
|------|-----------------------------------|----------------------------------|
| 主目的 | 国交省 **不動産情報ライブラリ API** のラッパー | **意思決定・実務ワークフロー**（エリア統合分析→CF試算→比較→レポート） |
| データ | ライブ API 中心（APIキー必須の場合あり） | **10都道府県の同梱CSV/SQLite** + 任意で MLIT / e-Stat / Google APIs |
| クロス分析 | 単一データ種別が多い | 地価×災害リスク×人流×教育×交通を **`analyze_area` で統合** |
| UI | なし or 最小 | **MCP Apps インラインカードウィジェット + オンデマンド2D Leaflet地図** |
| 出力 | JSON / テキスト | Markdown / **PDF**（レポート）/ **Excel OOXML**（比較）/ **CSV**（最適化） |

補足: 国交省 API キー（`MLIT_API_KEY`）を設定すると最新取引データも自動連携します。

---

## Free / Pro の一覧（[`src/tiers.ts`](../src/tiers.ts) 準拠 — Smart Freemium / 全16ツール）

### Free ティア（全16ツール画面分析 + 全6プロンプト、月50回/セッション）

すべての分析ツール（`search`, `fetch`, `analyze_area`, `assess_property_risk`, `discover_opportunities`, `detect_arbitrage_signals`, `simulate_leveraged_cashflow`, `forecast_market_trend`, `check_zoning`, `open_map_dashboard`, `evaluate_store_location`, `get_real_estate_macro_snapshot`, `review_purchase_recommendation`, `compare_prefectures` JSON/Markdown, `optimize_portfolio` JSON/Markdown, `generate_area_report` Markdown）と全6プロンプトを認証不要・無料で実行できます。

### Pro / Enterprise ティア（ダウンロード出力 & 無制限呼び出し）

`X-License-Key` ヘッダーまたは `_licenseKey` 引数で以下を解放:
- `generate_area_report`: **PDF出力**（`format: "pdf"`）および自社ブランディング（`companyName` / `agentName` / `disclaimer` / `footerContact`）
- `compare_prefectures`: **OOXML Excel出力**（`exportFormat: "xlsx"`）
- `optimize_portfolio`: **CSV出力**（`exportCsv: true`）
- 月間ツール呼び出し上限を **無制限**（`Infinity`）へ解放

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
