# Growth Playbook — 有名化・採用拡大（90日）

実行チェックリストとコピペ文面のハブ。詳細は [competitive-positioning.md](./competitive-positioning.md) の **Primary / Secondary Target 定義** を基準に訴求を統一する。

**Primary Target:** 収益不動産の投資家・仕入担当・投資系売買仲介  
**Secondary Target:** 店舗開発（立地・用途地域チェック）・不動産AI開発者  
**Registry 名:** `io.github.sugukurukabe/japan-real-estate-intel-mcp`  
**npm:** `@sugukuru/japan-real-estate-intel-mcp@8.2.0`（npm は `8.2.0` 公開済み、MCP Registry は現在 `6.15.1` — `MCP_REGISTRY_TOKEN` 設定後に `8.2.0` へ同期）  
**統合提出キット:** [DIRECTORY-SUBMISSION-PACK.md](./DIRECTORY-SUBMISSION-PACK.md)  
**検索確認:** https://registry.modelcontextprotocol.io/v0.1/servers?search=japan-real-estate-intel  
**デモ（Freeのみ）:** [free-demo-prompts.md](./free-demo-prompts.md)

---

## Phase 0 — 今週

| # | タスク | ドキュメント / コマンド | 完了 |
|---|--------|-------------------------|------|
| 1 | **Glama** 申請 & Claim & `v8.2.0` ビルド合格 | [Glama 公開ページ](https://glama.ai/mcp/servers/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp) · `Dockerfile.glama` | [x] |
| 2 | Smithery 状況確認 | `2026-10-31` にセルフサービス公開終了・Arcade.dev 移行済み（登録不要） | [x] |
| 3 | mcp.so 確認 | [mcp.so 手順](./external-listing-copy.md#mcpso-手順)（Chrome 入力済み / `$39` 有料または `chatmcp/mcp-directory` PR 待ち） | [ ] |
| 4 | README / checklist / ターゲット整合 | [listing-checklist.md](./listing-checklist.md) · [competitive-positioning.md](./competitive-positioning.md) | [x] |
| 5 | awesome-mcp PR 再提出 | Glama バッジ付きで新規 PR 作成（旧 `#6630` は Close 済み） | [ ] |

---

## Phase 1 — 2〜4週間

| # | タスク | ドキュメント |
|---|--------|--------------|
| 6 | 録画デモ動画（5.4 MB / GitHub Release `v8.2.0` 公開済み） | [demo-video-script.md](./demo-video-script.md) · `pnpm run demo:record` |
| 7 | 投資家・仕入仲介向けユースケース記事（日） | [blog/registry-publish-story-ja.md](./blog/registry-publish-story-ja.md) |
| 8 | 開発者・海外投資家向け記事（英） / Show HN | [blog/registry-publish-story-en.md](./blog/registry-publish-story-en.md) |
| 9 | GitHub Profile README | [github-profile-readme.md](./github-profile-readme.md) |
| 10 | v8.2.0 リリースノート | [releases/v8.2.0.md](./releases/v8.2.0.md) |

---

## Phase 2 — 1〜2ヶ月

| # | タスク | ドキュメント | 状態 |
|---|--------|--------------|------|
| 11 | Claude Connectors Directory | [DIRECTORY-SUBMISSION-PACK.md](./DIRECTORY-SUBMISSION-PACK.md#3-claude-connectors-directoryanthropic) | [x] 提出済み (`v8.2.0`) |
| 12 | OpenAI Apps Directory | [DIRECTORY-SUBMISSION-PACK.md](./DIRECTORY-SUBMISSION-PACK.md#4-openai-apps-directory--chatgpt-apps) | [x] 審査中 (`8.2.0 · In review`) |
| 13 | Pro 社内デモ（投資仲介・仕入営業向け） | [pro-demo-setup.md](./pro-demo-setup.md) | [x] 手順 |
| 14 | Free 月間上限 | `src/tier-usage.ts` | [x] 実装 |
| 15 | 共演アウトリーチ（不動産テック・MLIT系OSS） | [partner-outreach-template.md](./partner-outreach-template.md) | [ ] |

---

## 週次メトリクス

```powershell
npm view @sugukuru/japan-real-estate-intel-mcp version
curl.exe -s "https://registry.modelcontextprotocol.io/v0.1/servers?search=japan-real-estate-intel"
# GitHub → Insights → Traffic
```

---

## 関連リンク

- [competitive-positioning.md](./competitive-positioning.md) — 競合・Free/Pro
- [agent-quickstart.md](./agent-quickstart.md) — 不動産業者向け
- [implementation-story.md](./implementation-story.md) — 開発者ストーリー
- [mcp-building-playbook.md](./mcp-building-playbook.md) — MCP 構築ノウハウ
