# 外部掲載用コピー（コピペ集）

## 推奨順序（awesome-mcp PR 対策）

1. **Glama** — PR [#6630](https://github.com/punkpeye/awesome-mcp-servers/pull/6630) の bot が Glama 掲載を要求。先に完了する。
2. **Smithery** / **mcp.so** — 認知導線
3. **awesome-mcp** — Glama 掲載後、PR 説明文にスコアバッジを追記（下記）

掲載後の Glama バッジ（PR / README 用）:

```markdown
[![SUGUKURU-CO-LTD/japan-real-estate-intel-mcp MCP server](https://glama.ai/mcp/servers/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp/badges/score.svg)](https://glama.ai/mcp/servers/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp)
```

---

統一文言（100字以内推奨）:

> Cross-analyze Japanese real estate across 10 prefectures: land price, hazard risk, zoning, cashflow, forecasts & inline MCP Apps.

日本語:

> 10都道府県の地価・災害リスク・用途地域・融資CF・市場予測を横断分析する16ツールMCP & インラインUI。

---

## Smithery 手順

**要ログイン（ブラウザ）** — リポジトリ側から自動申請は不可。

1. https://smithery.ai → **Login** → GitHub (`sugukurukabe`)
2. **Publish** メニュー → **Publish MCP Server**（または https://smithery.ai/docs に従い `npx -y @smithery/cli publish`）
3. 入力:

| 項目 | 値 |
|------|-----|
| Package | `@sugukuru/japan-real-estate-intel-mcp` |
| Repository | `https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp` |
| Remote URL | `https://realestate-mcp.jp/mcp` |
| Homepage | `https://realestate-mcp.jp/dashboard.html` |
| Tags | `real-estate`, `japan`, `land-price`, `investment`, `mcp`, `mcp-apps`, `zoning`, `cashflow` |
| Description | 統一文言（英）+ Remote URL |

4. Logo: upload `assets/logo-512.png` if requested  
5. Screenshot: `docs/screenshots/dashboard-overview.png`

---

## mcp.so 手順

1. https://mcp.so/submit
2. 入力:

| 項目 | 値 |
|------|-----|
| Repository URL | `https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp` |
| Name | `Japan Real Estate Intel` |
| Description | Cross-analyze Japanese real estate across 10 prefectures via 16 MCP tools — land price, hazard risk, zoning, leveraged cashflow, market forecast, and interactive MCP Apps UI. |
| Homepage | `https://realestate-mcp.jp/dashboard.html` |
| npm | `@sugukuru/japan-real-estate-intel-mcp` |

---

## Glama 手順

**要ログイン** — awesome-mcp マージ条件のため最優先。

**既存掲載状況:** 旧URL `https://glama.ai/mcp/servers/sugukurukabe/japan-real-estate-intel-mcp` にはスコア **A** バッジで掲載済みです（新Org `SUGUKURU-CO-LTD/japan-real-estate-intel-mcp` は未登録のため、リポジトリ移管／再申請で `Dockerfile.glama` と Remote Connector `https://realestate-mcp.jp/mcp` を紐付けてください）。

1. https://glama.ai/mcp/servers → **Submit** / **Add**
2. Repository: `https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp`
3. Category: **Real Estate** or **Data**
4. Description: 統一文言（英）
5. **Dockerfile:** リポジトリの `Dockerfile.glama` をアップロード（stdio / `node dist/index.js`）。本番 HTTP 用の `Dockerfile` とは別。Hosted endpoint / Connector 欄があれば `https://realestate-mcp.jp/mcp` も設定。
6. チェック通過後、上記 **Glama バッジ** を新規 awesome-mcp PR に追記（旧 PR #6630 は未マージで Close 済み）

| 画面 | 添付ファイル |
|------|----------------|
| Logo | `assets/logo-512.png` |
| Screenshot | `docs/screenshots/dashboard-overview.png` |
| 比較・ウィジェット | `docs/screenshots/comparison-mode.png`, `investment-mode.png`, `inline-widget.png` |

**よくある失敗:** HTTP の `Dockerfile` だけだと introspection 不合格 → `Dockerfile.glama` を使う。

---

## awesome-mcp-servers PR 用

**PR:** https://github.com/punkpeye/awesome-mcp-servers/pull/6630

```markdown
- [SUGUKURU-CO-LTD/japan-real-estate-intel-mcp](https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp) 📇 ☁️ 🏠 🍎 🪟 🐧 - Cross-analyze land prices, disaster risk, zoning, leveraged cashflow, market forecasts, and portfolio allocation across 10 Japanese prefectures with 16 MCP tools and inline MCP Apps UI widgets. npm: `@sugukuru/japan-real-estate-intel-mcp`
```

**README バッジ（マージ後）:**

```markdown
[![MCP Registry](https://img.shields.io/badge/MCP_Registry-listed-blueviolet)](https://registry.modelcontextprotocol.io/v0.1/servers?search=japan-real-estate-intel)
[![awesome-mcp-servers](https://img.shields.io/badge/listed-awesome--mcp--servers-green)](https://github.com/punkpeye/awesome-mcp-servers)
```

---

## OpenAI Apps Directory

See [openai-apps-submission.md](./openai-apps-submission.md).

| 項目 | 値 |
|------|-----|
| App name | Japan Real Estate Intel |
| Logo | `assets/logo-512.png` |
| MCP URL | `https://realestate-mcp.jp/mcp` |
| Privacy | https://realestate-mcp.jp/privacy-policy.html |
| Terms | https://realestate-mcp.jp/terms.html |
| Screenshots | `docs/screenshots/*.png` |
| Test prompts | [test-prompts.md](./test-prompts.md) |

---

## Registry（掲載済み）

| 項目 | 値 |
|------|-----|
| Name | `io.github.sugukurukabe/japan-real-estate-intel-mcp` |
| Search | https://registry.modelcontextprotocol.io/v0.1/servers?search=japan-real-estate-intel |
| Install | `npx @sugukuru/japan-real-estate-intel-mcp` |

---

## 関連

- [listing-checklist.md](./listing-checklist.md)
- [growth-playbook.md](./growth-playbook.md)
- [registry-submission.md](./registry-submission.md)
