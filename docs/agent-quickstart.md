# 不動産業者向けクイックスタートガイド

**Japan Real Estate Intel**（v8.2.0 — 全16ツール）を 3 分で始められるガイドです。

> **Smart Freemium**: 全16ツールの画面・Markdown分析および全6プロンプトが **Free プラン（ログイン不要）** でそのまま動作します（公開デモ用のおすすめ3本は [free-demo-prompts.md](./free-demo-prompts.md)）。**Pro** プランでは PDFレポート・Excel（`.xlsx`）・CSV ダウンロード出力、自社ブランディング、および月間無制限呼び出しが解放されます。

---

## ステップ 1: チャット（MCP）またはブラウザから開く

ブラウザでインタラクティブ 2D マップを直接試す場合:

```
https://realestate-mcp.jp/dashboard.html?prefecture=aichi
```

Claude / ChatGPT / Cursor から MCP コネクタ（`https://realestate-mcp.jp/mcp`）に接続した場合は、ツール実行ごとにチャット内へ **MCP Apps インラインカードウィジェット** が表示され、カード下部の **「🗺️ 地図で開く」** ボタンから 2D マップへシームレスに切り替わります。

---

## ステップ 2: 都道府県・市区町村を選択

地図左パネルの「都道府県」から対象エリアを選択 → 地価・災害リスク・人口動態・交通・商業施設・医療施設の 6 レイヤーを切り替えて比較できます。  
対応エリア: 愛知・東京・大阪・福岡・北海道・神奈川・京都・兵庫・千葉・埼玉（全10都府県）

---

## ステップ 3: ダッシュボードの表示モード

| モード | URL / 操作 | 用途 |
|---|---|---|
| 投資分析（デフォルト） | `/dashboard.html?prefecture=aichi` | 総合スコア・地価トレンド・災害リスク・周辺指標 |
| 都道府県比較 | `?mode=comparison` またはヘッダーの「都道府県比較」 | 最大2県の地図を並べてレーダーチャートで比較 |
| インライン結果カード | MCP ツール実行時（自動表示） | 12個の分析ツールごとに KPI・要約・CSV/PNG出力・深掘りボタンを表示 |

---

## 4 つの主なワークフロー

### 1. 投資エリア分析・将来予測（Free）

ChatGPT・Claude・Cursor に以下のように聞くと、`analyze_area` や `forecast_market_trend` が自動実行されます:

```
名古屋市中区の不動産投資ポテンシャルを5軸スコア・災害リスク・空き家率込みで分析して。
```

```
愛知県で割安シグナルのあるエリアを価格アービトラージ検出（detect_arbitrage_signals）で探して。
```

### 2. レバレッジ10年キャッシュフロー試算（Free）

```
名古屋市中区のマンション（価格5,000万円、年間賃料360万円、LTV75%、金利2.0%、25年返済）の10年キャッシュフローとIRRを試算して。
```

`simulate_leveraged_cashflow` が年次NOI・税引後CF・DSCR・IRR・エクイティ倍率をインラインカードで返します。

### 3. 用途地域・建築法規チェック & 購入審査（Free）

- **`check_zoning`**: 用途地域・建蔽率・容積率・高さ制限を即時照会
- **`review_purchase_recommendation`**: 売出価格の割安/割高、利回り、災害リスク、将来性、契約条項を5軸審査

### 4. 現地下見・2D 地図モード（`open_map_dashboard`）

モバイルやタブレットでも、`open_map_dashboard` またはウィジェットの **「🗺️ 地図で開く」** で地価・ハザード・交通・商業施設の位置関係を即座に確認できます。

---

## Free プランの利用上限（stdio / 自前ホスト）

公開デモ用 MCP（`npx` や Cursor から stdio 接続）では、**Free** に月間のソフト上限があります。

| 項目 | 内容 |
|------|------|
| 既定 | **50 回 / 月**（UTC の暦月） |
| 環境変数 | `TIER_MONTHLY_TOOL_CALLS=100` で変更（0 で即ブロック） |
| 複数席デモ | `USAGE_CLIENT_ID=team-a` でカウンタを分離 |
| 上限到達時 | 「Free プランの月間ツール呼び出し上限…」というエラー（翌月 UTC まで待つか Pro を検討） |
| Pro デモ | `DEFAULT_TIER=pro` — [pro-demo-setup.md](./pro-demo-setup.md) |

リモート `https://realestate-mcp.jp/mcp` の上限はサーバー運用ポリシーに従います（README の Data freshness 表も参照）。

---

## よくある質問

**Q: 無料で使えますか?**
A: はい。全16ツールの画面・Markdown分析および全6プロンプトを認証不要の Free プラン（月50回/セッション）でそのまま利用できます。PDFレポート（`format: "pdf"`・自社ブランディング）・Excel出力（`exportFormat: "xlsx"`）・CSV出力（`exportCsv: true`）および月間無制限呼び出しが Pro プランです。

**Q: データの更新頻度は?**
A: 公示地価は年 1 回（3 月）、取引データは四半期、人口統計は国勢調査（5 年周期）に基づいています。`MLIT_API_KEY` / `ESTAT_APP_ID` 設定時は最新データも取得できます。

**Q: 対応エリアは?**
A: 愛知県、東京都、大阪府、福岡県、北海道、神奈川県、京都府、兵庫県、埼玉県、千葉県の 10 都道府県に対応しています。

**Q: AI チャット（Claude / ChatGPT）から使うには?**
A: MCP サーバーとして接続します。詳細な接続手順は [claude-desktop-setup.md](./claude-desktop-setup.md) または [chatgpt-integration.md](./chatgpt-integration.md) を参照してください。

**Q: サポートはどこに問い合わせますか?**
A: GitHub Issues または運営（`info@sugu-kuru.co.jp`）にお問い合わせください。

---

> 本サービスのデータは公開情報に基づく参考値です。投資判断・契約判断は必ず専門家にご相談ください。
