# Claude Desktop セットアップガイド

Japan Real Estate Intel MCP を Claude Desktop で使う手順です。

## 前提

- Claude Desktop (最新版)
- **アカウント登録・API Key は不要**（`https://realestate-mcp.jp` は認証不要の公開コネクタ。Pro/Enterprise機能のみ任意で`X-License-Key`ヘッダーで解放）

## 接続設定

`~/Library/Application Support/Claude/claude_desktop_config.json` (macOS)
`%APPDATA%\Claude\claude_desktop_config.json` (Windows)

```json
{
  "mcpServers": {
    "japan-real-estate-intel": {
      "url": "https://realestate-mcp.jp/mcp"
    }
  }
}
```

保存後、Claude Desktop を再起動してください。

> **Pro/Enterprise機能を試す場合のみ**: 上記の`"url"`の隣に`"headers": { "X-License-Key": "your-license-key" }`を追加してください（Stripe決済後に発行されるECDSA署名済みキー）。`X-Api-Key`とは別物です — `X-Api-Key`は自己ホスト時の任意アクセス制限用で、`https://realestate-mcp.jp`の公開インスタンスでは設定されていません。

## 接続確認

1. Claude Desktop を開く
2. チャット欄の左下にハンマーアイコン (ツール) が表示される
3. クリックして `analyze_area`・`discover_opportunities` など16ツールが見えれば成功

## 体験シナリオ

### シナリオ 1: 投資機会の発見（Free）

```
愛知県の不動産投資機会を探して。
Opportunity Radar で上位5件を教えて。
```

Claude が `discover_opportunities` を呼び、チャット内にインライン分析カード（MCP Apps ウィジェット）が表示されます。
カード上の「🗺️ 地図で開く」や「💬 この結果を深掘り」をクリックすると、2D地図表示や `analyze_area` への深掘りが進みます。

### シナリオ 2: 店舗出店の適地評価・都道府県比較（Pro）

```
名古屋市中村区でカフェ出店の適地を評価して。
あわせて東京都と大阪府の投資スコアも比較して。
```

Claude が `evaluate_store_location` → `compare_prefectures` を順に呼び出します（Pro ツール実行時は `X-License-Key` 設定時のみ解除）。

### シナリオ 3: 災害リスク付き PDF レポート生成（Pro）

```
名古屋市中区の不動産レポートを PDF で作って。
```

Claude が `generate_area_report`（`format: "pdf"`）を呼び出し、ダウンロード可能な `resource_link`（PDF）を返します。

## インラインウィジェット・2D地図操作

MCP Apps UI 内での操作はホストアプリ（Claude）と連動します:

| 操作 | 動作 |
|------|------|
| 「⬇️ CSV」「🖼️ PNG」ボタン | ツール結果カードの CSV / PNG 画像をダウンロード（`app.downloadFile`） |
| 「🗺️ 地図で開く」ボタン | 軽量インラインカードから Leaflet 2D 地図画面へ展開 |
| 「💬 この結果を深掘り」ボタン | 分析結果の要約を添えてチャットに深掘り質問を送信（`app.sendMessage`） |
| 地図上の都道府県・エリア選択 | `updateModelContext` により AI が現在見ている地域を把握 |

## ローカル開発での接続 (stdio)

デプロイ前にローカルで試す場合:

```json
{
  "mcpServers": {
    "japan-real-estate-intel": {
      "command": "node",
      "args": ["dist/index.js"],
      "cwd": "C:/path/to/real-estate-intel-mcp"
    }
  }
}
```

事前に `pnpm run build:server` でビルドしてください。

## トラブルシューティング

| 症状 | 対処 |
|---|---|
| ツールが表示されない | claude_desktop_config.json のパスと JSON 構文を確認 |
| 401 エラー | 自己ホストで `API_KEY` を設定している場合のみ発生。`https://realestate-mcp.jp` の公開インスタンスでは認証不要のため通常は起きない |
| ダッシュボードが開かない | MCP Apps 対応の Claude Desktop 最新版か確認 |
| プログレスバーが出ない | PDF レポート生成時のみ表示される |
| Pro/Enterprise限定ツールが拒否される | Free ティアの上限。`X-License-Key` ヘッダーでライセンスキーを設定するとPro/Enterprise機能が解放される |
