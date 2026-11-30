# External Listing Submission Checklist

**Hub:** [growth-playbook.md](growth-playbook.md)  
**Copy-paste:** [external-listing-copy.md](external-listing-copy.md)  
**Screenshots:** [screenshots/](screenshots/) — `pnpm run build:ui && pnpm run screenshots`

## 1. Claude Connectors Directory

- [x] コード側の審査対応完了（authless化・title/annotations・outputSchema・resource_linkアーティファクト・データ精度修正、v8.2.0） — [claude-connectors-submission.md](claude-connectors-submission.md)
- [x] Claude.ai submission portal から申請提出済み（2026-12-01, v8.2.0 — 16ツール同期・提案0件・無料10ツール本番確認済み。審査結果連絡先: `a_kabe@sugu-kuru.co.jp`。審査完了まで Settings → コネクタの `Japan Real Estate Intel` は削除せず保持）
- [x] `https://realestate-mcp.jp` に `API_KEY` を設定していないことを確認（`GET /health` → HTTP 200, `"version":"8.2.0"`）
- [x] カルーセルスクリーンショット4枚を確認済み（`dashboard-overview.png`, `investment-mode.png`, `comparison-mode.png`, `inline-widget.png`）
- [ ] （審査チームから要望があった場合のみ）Pro/Enterprise確認用の期限付きデモライセンスキー（`enterprise`ティア）を発行して案内（本番の`LICENSE_PRIVATE_KEY_PEM`で`node scripts/generate-license.js "Anthropic Reviewer" enterprise 3`を実行。詳細は[licensing-and-stripe-integration.md](licensing-and-stripe-integration.md)）
- [ ] npm（現在 `6.16.0` → `8.2.0` 未同期）/ MCP Registry（現在 `6.15.1` → `8.2.0` 未同期）/ GHCR を `8.2.0` へ同期（`SUGUKURU-CO-LTD/japan-real-estate-intel-mcp` の GitHub Actions Secrets に `NPM_TOKEN`・`MCP_REGISTRY_TOKEN` が未設定のため未公開。[publish-secrets-setup.md](publish-secrets-setup.md) 参照）

## 2. Anthropic MCP Registry (Official)

- [x] npm `@sugukuru/japan-real-estate-intel-mcp` with `mcpName: io.github.sugukurukabe/japan-real-estate-intel-mcp` (verify `server.json` matches all 16 tools via `tests/server_json_tools_sync.test.ts`)
- [x] `mcp-publisher login github` + `publish --file server.json`（初期掲載 `6.15.1` 公開済み）
- [x] Active on Registry — search: https://registry.modelcontextprotocol.io/v0.1/servers?search=japan-real-estate-intel （現在 `6.15.1`、`8.2.0` へ更新するには `MCP_REGISTRY_TOKEN` 設定後に再発行）
- [ ] (Optional) DNS namespace `jp.realestate-mcp/server` — [registry-submission.md](registry-submission.md)
- [x] CI workflow — [.github/workflows/registry-publish.yml](../.github/workflows/registry-publish.yml) (`MCP_REGISTRY_TOKEN` secret を要設定)

## 3. OpenAI Apps Directory

- [x] Organization verified (`SUGUKURU CO LTD`) & Domain verified (`realestate-mcp.jp`) — [openai-apps-submission.md](openai-apps-submission.md)
- [x] Draft 作成 & `Video walkthrough URL` 保存 + `MCPs` `Rescan` 完了（`https://platform.openai.com/plugins/manage/plugin_asdk_app_6b0d5484036c8191bbbeecda25fefa25` — 全16ツール認識 / Blocking findings 0件 / `Submit for review` ボタン有効化済み。動画URL: `https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp/releases/download/v8.2.0/demo-preview.webm`）
- [ ] （推奨）`Download draft ZIP` をベースに `8.2.0` ZIP へ更新し、Description の `"Remove pricing, subscription offers..."` 指摘（`Free`/`Pro` 表現）を解消して **`Upload new version`** → **`Submit for review`** を押下
- [x] Screenshots in `docs/screenshots/`

## 4. awesome-mcp-servers

- [x] PR https://github.com/punkpeye/awesome-mcp-servers/pull/6630 （旧 `sugukurukabe/...` PR は 2026-05-29 に未マージで Close）
- [ ] Glama 掲載 & バッジ検証完了済みのため、`v8.2.0`（16ツール + `SUGUKURU-CO-LTD` URL + Glamaバッジ）で新規 PR を作成・マージ後に README バッジ追記（[external-listing-copy.md](external-listing-copy.md)）

## 5. Smithery (smithery.ai)

- [x] 掲載方式を確認済み（`2026-10-31` をもって Smithery MCP Proxy・CLI・セルフサービス新規公開機能 `/new` は終了し、Arcade.dev 運営のキュレーションディレクトリへ移行済み。フォーム登録不要）

## 6. mcp.so

- [ ] https://mcp.so/submit （GitHub リポジトリ欄・Remote Endpoint 欄に入力済み。自動審査掲載は `$39` 買い切り有料 / 無償登録は `https://github.com/chatmcp/mcp-directory` へ PR） — [external-listing-copy.md#mcpso-手順](external-listing-copy.md#mcpso-手順)

## 7. Glama.ai（awesome-mcp PR の前提）

- [x] https://glama.ai/mcp/servers/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp — Claim・Maintainer 認証・`mcp-proxy` ビルドテスト合格（`2026-12-01`）・`v8.2.0` リリース公開済み（バッジ SVG `HTTP 200` 確認済み）
- [x] https://glama.ai/mcp/connectors/io.github.sugukurukabe/japan-real-estate-intel-mcp — Remote Connector (`https://realestate-mcp.jp/mcp`) `Healthy`・16ツール・Score `A` で稼働済み
- [ ] 新規 awesome-mcp PR へ Glama score badge (`SUGUKURU-CO-LTD/japan-real-estate-intel-mcp`) を記載

## 8. Cursor / npm discoverability

- [x] `server.json` / `package.json` at `8.2.0`
- [x] `npx @sugukuru/japan-real-estate-intel-mcp`
- [x] GitHub Topics set

## GitHub repository metadata

- [x] Topics: `mcp`, `model-context-protocol`, `real-estate`, `japan`, `aichi`, `nagoya`, `land-price`, `claude`, `chatgpt`, `typescript`
