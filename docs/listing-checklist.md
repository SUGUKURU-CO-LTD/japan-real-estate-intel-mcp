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

- [ ] Organization verified — [openai-apps-submission.md](openai-apps-submission.md)
- [ ] Submit via [Platform App Management](https://platform.openai.com/apps-manage)（`https://realestate-mcp.jp/.well-known/openai-apps-challenge` は HTTP 200 応答確認済み）
- [x] Screenshots in `docs/screenshots/`

## 4. awesome-mcp-servers

- [x] PR https://github.com/punkpeye/awesome-mcp-servers/pull/6630 （旧 `sugukurukabe/...` PR は 2026-05-29 に未マージで Close）
- [ ] Glama 側で `SUGUKURU-CO-LTD/japan-real-estate-intel-mcp` の掲載・スコア同期完了後、`v8.2.0`（16ツール + `SUGUKURU-CO-LTD` URL + Glamaバッジ）で新規 PR を作成・マージ後に README バッジ追記（[external-listing-copy.md](external-listing-copy.md)）

## 5. Smithery (smithery.ai)

- [ ] Sign in at https://smithery.ai
- [ ] Submit — step-by-step in [external-listing-copy.md#smithery-手順](external-listing-copy.md#smithery-手順)
- [ ] `.\scripts\open-external-listings.ps1`

## 6. mcp.so

- [ ] https://mcp.so/submit — [external-listing-copy.md#mcpso-手順](external-listing-copy.md#mcpso-手順)

## 7. Glama.ai（awesome-mcp PR の前提）

- [x] `https://glama.ai/mcp/servers/sugukurukabe/japan-real-estate-intel-mcp` は公開済み（スコア **A** バッジ取得済み）
- [ ] `https://glama.ai/mcp/servers` で現行 Org `SUGUKURU-CO-LTD/japan-real-estate-intel-mcp` への紐付け／`Dockerfile.glama` 登録とコネクタ `https://realestate-mcp.jp/mcp` 同期 — [external-listing-copy.md#glama-手順](external-listing-copy.md#glama-手順)
- [ ] `SUGUKURU-CO-LTD` 側が公開され次第、新規 awesome-mcp PR へ Glama score badge を記載

## 8. Cursor / npm discoverability

- [x] `server.json` / `package.json` at `8.2.0`
- [x] `npx @sugukuru/japan-real-estate-intel-mcp`
- [x] GitHub Topics set

## GitHub repository metadata

- [x] Topics: `mcp`, `model-context-protocol`, `real-estate`, `japan`, `aichi`, `nagoya`, `land-price`, `claude`, `chatgpt`, `typescript`
