# 認知拡大 — 提出アクションガイド（v8.1.0）

リポジトリ側の技術・審査準備は完了（全手順の統合コピペシートは [DIRECTORY-SUBMISSION-PACK.md](./DIRECTORY-SUBMISSION-PACK.md)）。以下は **アカウントログインが必要** な手動提出作業です。

## 今すぐ（15分）

```powershell
.\scripts\open-external-listings.ps1
```

| # | サイト | 作業 | コピー元 |
|---|--------|------|----------|
| 1 | [Glama](https://glama.ai/mcp/servers) | Submit (`glama.json` + **`Dockerfile.glama`**) | [DIRECTORY-SUBMISSION-PACK.md](./DIRECTORY-SUBMISSION-PACK.md#2-glamaai) |
| 2 | [Smithery](https://smithery.ai) | Login → Publish (`smithery.yaml`) | 同上 |
| 3 | [mcp.so/submit](https://mcp.so/submit) | フォーム送信 | 同上 |
| 4 | Claude Connectors | Team/Enterprise 管理画面から提出 | [DIRECTORY-SUBMISSION-PACK.md](./DIRECTORY-SUBMISSION-PACK.md#3-claude-connectors-directoryanthropic) |
| 5 | OpenAI Apps | Platform App Management から提出 | [DIRECTORY-SUBMISSION-PACK.md](./DIRECTORY-SUBMISSION-PACK.md#4-openai-apps-directory--chatgpt-apps) |
| — | awesome-mcp #6630 | Glama 通過後バッジ追記 | [external-listing-copy.md](./external-listing-copy.md#推奨順序awesome-mcp-pr-対策) |

完了したら [listing-checklist.md](./listing-checklist.md) の `[ ]` を `[x]` に。

## 告知（30分）

| # | 作業 | ファイル |
|---|------|----------|
| 6 | X / LinkedIn に投稿 | [releases/v8.1.0.md](./releases/v8.1.0.md) |
| 7 | 技術記事（note / Zenn / Dev.to） | [blog/registry-publish-story-ja.md](./blog/registry-publish-story-ja.md) または [EN](./blog/registry-publish-story-en.md) |
| 8 | Show HN（英記事の同日） | 同上 EN |
| 9 | GitHub Profile README | [github-profile-readme.md](./github-profile-readme.md) |

## プレゼン（名古屋・汎用デモ）

| # | 作業 | ファイル |
|---|------|----------|
| 10 | **Free 3本だけ**デモ | [free-demo-prompts.md](./free-demo-prompts.md) |
| 11 | 事業者向けシナリオ | [nagoya-dealer-pitch-scenarios.md](./nagoya-dealer-pitch-scenarios.md) |

## 済み（リポジトリ側・v8.1.0）

- MCP Registry 掲載（`io.github.sugukurukabe/japan-real-estate-intel-mcp`、`server.json` 2025-12-11 schema）
- awesome-mcp PR [#6630](https://github.com/punkpeye/awesome-mcp-servers/pull/6630)
- `glama.json` + `smithery.yaml` + `Dockerfile.glama`（UI/アセット同梱）
- 厳選16ツール（Smart Freemium: 全16ツール無料分析 / PDF・XLSX・CSV出力はPro）・MCP Apps インラインウィジェット・国土地理院 2D 地図
- ゼロ脆弱性 OpenXML (`.xlsx`) ライター・CSP 準拠法的ページ・最新スクリーンショット 4 枚
