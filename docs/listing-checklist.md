# External Listing Submission Checklist

> **公開終了 / Retired / Dihentikan（2026-12-17）**
>
> 新規の外部掲載はしない。取り下げと残作業は [sunset.md](./sunset.md) が正。
>
> Do not submit new external listings. Withdrawals and remaining work: [sunset.md](./sunset.md).
>
> Jangan mengajukan listing baru. Penarikan dan sisa kerja: [sunset.md](./sunset.md).

**Hub:** [growth-playbook.md](growth-playbook.md)  
**Copy-paste:** [external-listing-copy.md](external-listing-copy.md)  
**Screenshots:** [screenshots/](screenshots/) — `pnpm run build:ui && pnpm run screenshots`

## 1. Claude Connectors Directory

- [x] コード側の審査対応完了（authless化・title/annotations・outputSchema・resource_linkアーティファクト・データ精度修正、v8.2.0） — [claude-connectors-submission.md](claude-connectors-submission.md)
- [x] Claude.ai submission portal から申請提出済み（2026-12-01, v8.2.0 — 16ツール同期・提案0件・無料10ツール本番確認済み。審査結果連絡先: `a_kabe@sugu-kuru.co.jp`。審査完了まで Settings → コネクタの `Japan Real Estate Intel` は削除せず保持）
- [x] `https://realestate-mcp.jp` に `API_KEY` を設定していないことを確認（`GET /health` → HTTP 200, `"version":"8.2.0"`）
- [x] カルーセルスクリーンショット4枚を確認済み（`dashboard-overview.png`, `investment-mode.png`, `comparison-mode.png`, `inline-widget.png`）
- [ ] （審査チームから要望があった場合のみ）Pro/Enterprise確認用の期限付きデモライセンスキー（`enterprise`ティア）を発行して案内（本番の`LICENSE_PRIVATE_KEY_PEM`で`node scripts/generate-license.js "Anthropic Reviewer" enterprise 3`を実行。詳細は[licensing-and-stripe-integration.md](licensing-and-stripe-integration.md)）
- [x] MCP Registry `8.2.0`（`isLatest: true`・新リポジトリ URL `SUGUKURU-CO-LTD/japan-real-estate-intel-mcp`・16ツール・`https://realestate-mcp.jp/mcp`）および npm `@sugukuru/japan-real-estate-intel-mcp@8.2.0` 公開確認済み（`2026-12-01` 公開・`2026-12-10` API 再確認）

## 2. Anthropic MCP Registry (Official)

- [x] npm `@sugukuru/japan-real-estate-intel-mcp` with `mcpName: io.github.sugukurukabe/japan-real-estate-intel-mcp` (verify `server.json` matches all 16 tools via `tests/server_json_tools_sync.test.ts`)
- [x] `mcp-publisher login github` + `publish --file server.json`（初期掲載 `6.15.1` 公開済み）
- [x] Active on Registry — search: https://registry.modelcontextprotocol.io/v0.1/servers?search=japan-real-estate-intel （`v8.2.0` が `isLatest: true` / `SUGUKURU-CO-LTD/japan-real-estate-intel-mcp` で公開済み）
- [ ] (Optional) DNS namespace `jp.realestate-mcp/server` — [registry-submission.md](registry-submission.md)
- [x] CI workflow — [.github/workflows/registry-publish.yml](../.github/workflows/registry-publish.yml) (`MCP_REGISTRY_TOKEN` secret を要設定)

## 3. OpenAI Apps Directory

- [x] Organization verified (`SUGUKURU CO LTD`) & Domain verified (`realestate-mcp.jp`) — [openai-apps-submission.md](openai-apps-submission.md)
- [x] `v8.2.0` プラグイン ZIP 反映・`Video walkthrough URL` 保存・`MCPs` `Rescan`（16ツール / 0ブロッカー）・`Metadata checks` 警告 0 件を確認し、**審査へ提出済み（2026-12-01, `8.2.0 · In review`）** — `https://platform.openai.com/plugins/manage/plugin_asdk_app_6b0d5484036c8191bbbeecda25fefa25`
- [x] Screenshots in `docs/screenshots/` & Demo Video (`https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp/releases/download/v8.2.0/demo-preview.webm`)

## 4. awesome-mcp-servers

- [x] PR https://github.com/punkpeye/awesome-mcp-servers/pull/6630 （旧 `sugukurukabe/...` PR は 2026-05-29 に未マージで Close）
- [x] 新規 PR 提出済み: https://github.com/punkpeye/awesome-mcp-servers/pull/22488 （`SUGUKURU-CO-LTD/japan-real-estate-intel-mcp`・16ツール・Glama スコアバッジ付き・`Real Estate` アルファベット順配置）。マージ後に README バッジ追記（[external-listing-copy.md](external-listing-copy.md)）

## 5. Smithery (smithery.ai)

- [x] 掲載方式を確認済み（`2026-10-31` をもって Smithery MCP Proxy・CLI・セルフサービス新規公開機能 `/new` は終了し、Arcade.dev 運営のキュレーションディレクトリへ移行済み。フォーム登録不要）

## 6. mcp.so

- [ ] https://mcp.so/submit （GitHub リポジトリ欄・Remote Endpoint 欄に入力済み。自動審査掲載は `$39` 買い切り有料 / 無償登録は `https://github.com/chatmcp/mcp-directory` へ PR） — [external-listing-copy.md#mcpso-手順](external-listing-copy.md#mcpso-手順)

## 7. Glama.ai（awesome-mcp PR の前提）

- [x] https://glama.ai/mcp/servers/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp — Claim・Maintainer 認証・`mcp-proxy` ビルドテスト合格（`2026-12-01`）・`v8.2.0` リリース公開済み（バッジ SVG `HTTP 200` 確認済み）
- [x] https://glama.ai/mcp/connectors/io.github.sugukurukabe/japan-real-estate-intel-mcp — Remote Connector (`https://realestate-mcp.jp/mcp`) `Healthy`・16ツール・Score `A` で稼働済み
- [x] 新規 awesome-mcp PR（#22488）へ Glama score badge (`SUGUKURU-CO-LTD/japan-real-estate-intel-mcp`) を記載済み

## 8. Cursor / npm discoverability

- [x] `server.json` / `package.json` at `8.2.0`
- [x] `npx @sugukuru/japan-real-estate-intel-mcp`
- [x] GitHub Topics set

## GitHub repository metadata

- [x] Topics: `mcp`, `model-context-protocol`, `real-estate`, `japan`, `aichi`, `nagoya`, `land-price`, `claude`, `chatgpt`, `typescript`
