# Free デモ用プロンプト（コピペ専用）

**プレゼン・Showcase・審査**では Free ティア（10ツール）のみで完結するこの3本を使ってください。`generate_area_report`（PDF）や `compare_prefectures`（Excel）等は **Pro** のため、Free 接続ではアップグレード案内が返ります。

接続: `https://realestate-mcp.jp/mcp`（認証不要）または `npx @sugukuru/japan-real-estate-intel-mcp`（既定 `DEFAULT_TIER=free`）

---

## 1. 投資エリア探索（愛知）

```
discover_opportunities で愛知県の investment 向けエリアを探して。limit=5。上位を表でまとめて。
```

## 2. エリア統合分析（5軸スコア・地価・リスク・人口）

```
analyze_area を prefecture=愛知県, area=名古屋市中区 で実行し、5軸スコア・地価推移・災害リスクの要点を要約して。
```

## 3. 価格の歪み × 将来予測（投資家向け）

```
detect_arbitrage_signals を prefecture=愛知県 で実行し、discount シグナルがある市区町村を教えて。続けて forecast_market_trend（prefecture=愛知県, city=名古屋市中村区, horizon=5y）で地価CAGRと人口推移を1段落でまとめて。
```

---

## ブラウザ補助（MCP 不要）

https://realestate-mcp.jp/dashboard.html?prefecture=aichi

地図・投資スコアの見せ方用。MCP チャット内ではインラインウィジェット上の **「🗺️ 地図で開く」** ボタンから同じ2D地図にシームレスに遷移します。

---

## Pro が必要な6ツール（デモで使わない）

| ツール | 用途 |
|--------|------|
| `generate_area_report` | 顧客向け PDF / Markdown レポート生成 |
| `compare_prefectures` | 最大5都道府県比較 + Excel (.xlsx) 出力 |
| `review_purchase_recommendation` | 売出価格・利回り・リスク・契約観点の5軸購入審査 |
| `evaluate_store_location` | 店舗出店適地評価（人流・交通・競合） |
| `optimize_portfolio` | 複数物件ポートフォリオ最適化 + CSV 出力 |
| `get_real_estate_macro_snapshot` | 地価YoY・着工・FRED金利の1画面マクロ把握 |

詳細: [competitive-positioning.md](./competitive-positioning.md) · [nagoya-dealer-pitch-scenarios.md](./nagoya-dealer-pitch-scenarios.md)
