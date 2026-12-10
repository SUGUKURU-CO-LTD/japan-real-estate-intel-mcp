# Pro デモ環境の立て方（経営者・社内デモ用）

本番の公開エンドポイントは既定 **Free**（10ツール）です。PDFレポート・購入審査・都道府県比較（Excel）・ポートフォリオ最適化（CSV）・店舗出店評価を見せる場合のみ、**限定環境**で Pro を有効にしてください。

---

## ローカル / 社内限定（推奨）

```powershell
# Windows PowerShell
$env:DEFAULT_TIER="pro"
npx @sugukuru/japan-real-estate-intel-mcp
```

```bash
# macOS / Linux
DEFAULT_TIER=pro npx @sugukuru/japan-real-estate-intel-mcp
```

Claude Desktop / Cursor の `mcp.json` では環境変数を渡します:

```json
{
  "mcpServers": {
    "japan-real-estate-intel": {
      "command": "npx",
      "args": ["@sugukuru/japan-real-estate-intel-mcp"],
      "env": { "DEFAULT_TIER": "pro" }
    }
  }
}
```

---

## デモ後は必ず Free に戻す

| 設定 | 用途 |
|------|------|
| `DEFAULT_TIER=free`（既定） | 公開デモ・顧客試用（全16ツール無料分析・PDF/XLSX/CSV出力はPro） |
| `DEFAULT_TIER=pro` | 社内・経営会議（全16ツール解放） |

**リモート** `https://realestate-mcp.jp/mcp` の Pro/Enterprise 解放には、署名済みライセンスキーを `X-License-Key` ヘッダーまたは `_licenseKey` 引数で渡します（詳細は [licensing-and-stripe-integration.md](./licensing-and-stripe-integration.md)）。

---

## Pro で見せる例（全6ツール）

[nagoya-dealer-pitch-scenarios.md](./nagoya-dealer-pitch-scenarios.md) の **Pro 限定** シナリオ:

- `generate_area_report`（PDF / Markdown `resource_link` 出力）
- `review_purchase_recommendation`（5軸購入判断・交渉レンジ・契約条項チェック）
- `compare_prefectures`（最大5都道府県比較 + OOXML Excel 出力）
- `evaluate_store_location`（店舗出店適地スコア）
- `optimize_portfolio`（ポートフォリオ最適化 + CSV 出力）
- `get_real_estate_macro_snapshot`（全国マクロ・e-Stat着工・FRED金利サマリ）

Free のみのプレゼン: [free-demo-prompts.md](./free-demo-prompts.md)
