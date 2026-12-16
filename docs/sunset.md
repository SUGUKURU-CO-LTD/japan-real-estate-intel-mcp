# 公開終了 / Retired / Dihentikan

| 項目 / Item | 内容 / Detail |
|---|---|
| 決定日 / Decision date | 2026-12-17 |
| 決定 | この MCP は使わない。公開面は止める。有料サービスの業者は未選定。 |
| 正本 | このファイル。他の文書はここを参照する。 |

## 凍結（2026-12-17）

次は行わない。

- Claude Connectors Directory への新規申請と再申請
- `v*` タグ、GitHub Release、npm publish、MCP Registry publish、GHCR push
- `research/re-intel-2026-10` と `feat/claude-directory-readiness` の `main` へのマージ
- Dependabot の新規 PR

根拠: `.github/workflows/release.yml`、`registry-publish.yml`、`docker.yml` は job を `if: false` にした。`.github/dependabot.yml` の `updates` は空にした。確認日 2026-12-17。

## 壁が目視するもの（エージェントでは完了できない）

返金・Stripe の操作・Claude / OpenAI / Glama の管理画面からの取り下げは、壁が対象を見てから行う。トークンの値はここに書かない。

| 対象 | 2026-12-17 に分かったこと | 壁がすること |
|---|---|---|
| Stripe | Stripe CLI の live キーは 2026-07-17 期限切れで API を呼べなかった。Cloud Run `japan-real-estate-intel-mcp` の環境変数に Stripe とライセンス秘密鍵は無い。ボリュームも無い。課金の有無の正はダッシュボード。 | この製品の支払いがあるか見る。あれば返金方針を決めてから本番を消す。返金操作はエージェントに依頼しない。 |
| Claude Connectors | [`listing-checklist.md`](./listing-checklist.md) は 2026-12-01 に submission portal へ提出済みと書いてある。公開ディレクトリの検索では掲載を確認できていない。 | Claude.ai の Directory / Connectors から `Japan Real Estate Intel` を取り下げる。 |
| OpenAI Apps | 同 checklist は 2026-12-01 提出・`In review` と書いてある。管理 URL は checklist の OpenAI 節。 | platform.openai.com のプラグイン管理から取り下げる。 |
| Glama | `https://glama.ai/mcp/servers/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp` と `https://glama.ai/mcp/connectors/io.github.sugukurukabe/japan-real-estate-intel-mcp` は 2026-12-17 時点で公開中。Connector は Healthy、Last Tested 2026-12-16 21:28。 | Glama の Maintainer 画面から listing と connector を外す。 |
| `realestate-mcp.jp` 契約 | WHOIS は ACTIVE。NS は `01.dnsv.jp`〜`04.dnsv.jp`（さくらインターネット DNS）。レジストラ名と契約メールは非公開。MX は空。 | このドメイン以外に使っていないことを確認してから、更新停止か契約解除。 |
| GitHub シークレット | `gh secret list` はこの環境では空だった。値は取得していない。 | npm deprecate と Registry 削除のあと、`NPM_TOKEN` と `MCP_REGISTRY_TOKEN` があれば失効する。 |

Smithery は 2026-10-31 以降セルフサービス公開終了（checklist）。mcp.so は未了。awesome-mcp PR [#6630](https://github.com/punkpeye/awesome-mcp-servers/pull/6630) と [#22488](https://github.com/punkpeye/awesome-mcp-servers/pull/22488) は未マージで close。一覧からの削除は不要。

## 触らないもの

GCP プロジェクト `mcp-service-492010` の次は停止対象外。

- Cloud Run: `agriops-market-mcp`、`agriops-mcp-public`、`houjin-bangou-mcp`
- ドメイン: `mcp.bid-jp.com`、`mcp.suguvisa.com`、`suguvisa.com`、`www.suguvisa.com`
- ジョブ: `houjin-bangou-*`、`suguvisa-vertex-*`

`docs/deploy.md` の VPS + Caddy は、2026-12-17 に応答していた本番（Cloud Run）ではない。

## 実行記録（2026-12-17）

| 対象 | 結果 | 根拠 |
|---|---|---|
| README 告知 | main にマージ済み（PR #84） | https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp/pull/84 |
| 公開ワークフロー / Dependabot | `if: false` と `updates: []`。Dependabot PR #81 #82 #83 を close | 同 PR |
| Cloud Run `japan-real-estate-intel-mcp` | 削除済み。残: `agriops-market-mcp`、`agriops-mcp-public`、`houjin-bangou-mcp` | `gcloud run services list --project=mcp-service-492010` |
| ドメインマッピング `realestate-mcp.jp` | 削除済み。残: `mcp.bid-jp.com`、`mcp.suguvisa.com`、`suguvisa.com`、`www.suguvisa.com` | `gcloud beta run domain-mappings list` |
| `https://realestate-mcp.jp/health` | HTTP 404 | curl 2026-12-17 |
| Artifact Registry イメージ `japan-real-estate-intel-mcp` | 削除済み。`cloud-run-source-deploy` リポジトリ自体は残す | `gcloud artifacts docker images list` |
| npm deprecate | この環境のトークンでは PUT 404。未完了 | `npm view` で `deprecated` なし |
| MCP Registry deleted | 保存済み JWT は 401。OIDC ジョブ `.github/workflows/sunset-registry.yml` を一度実行する | `mcp-publisher status` 401 |

## 停止手順（本番削除は承認後）

対象（2026-12-17 確認）:

- npm `@sugukuru/japan-real-estate-intel-mcp`（最新 `8.2.0`、unpublish しない）
- MCP Registry `io.github.sugukurukabe/japan-real-estate-intel-mcp`
- Cloud Run `japan-real-estate-intel-mcp`（`mcp-service-492010` / `asia-northeast1`）
- ドメインマッピング `realestate-mcp.jp`
- Artifact Registry イメージ `asia-northeast1-docker.pkg.dev/mcp-service-492010/cloud-run-source-deploy/japan-real-estate-intel-mcp`（リポジトリ全体は消さない）

```bash
# npm（72時間を過ぎているので unpublish しない）
npm deprecate @sugukuru/japan-real-estate-intel-mcp \
  "Retired 2026-12-17. Public MCP shut down. Do not install."

# MCP Registry（公式 FAQ、確認日 2026-12-17）
mcp-publisher login github
mcp-publisher status --status deleted --all-versions --yes \
  --message "Project archived 2026-12-17" \
  io.github.sugukurukabe/japan-real-estate-intel-mcp

# 本番（この2つだけ）
gcloud beta run domain-mappings delete --domain=realestate-mcp.jp \
  --project=mcp-service-492010 --region=asia-northeast1 --quiet
gcloud run services delete japan-real-estate-intel-mcp \
  --project=mcp-service-492010 --region=asia-northeast1 --quiet

# このサービスのイメージだけ
gcloud artifacts docker images delete \
  asia-northeast1-docker.pkg.dev/mcp-service-492010/cloud-run-source-deploy/japan-real-estate-intel-mcp \
  --delete-tags --quiet
```

GitHub リポジトリはアーカイブする。削除しない。

## Slack（壁が文面を見てから）

自動投稿先は `#95` だけ。平日 8:00〜19:30（日本時間）。検証チャンネルで試さない。氏名・給与・トークンは書かない。

案:

```
japan-real-estate-intel-mcp の公開を終了します。
realestate-mcp.jp と npm パッケージは停止／deprecated です。新規接続しないでください。
詳細はリポジトリの docs/sunset.md。
```

## 有料サービス（業者は未選定）

このリポジトリを有料 API のラッパーに作り替えない。同じ数字が要るときの境界だけ置く。

- 公式の無償で足りる: 地価公示・取引価格情報（不動産情報ライブラリ）、ハザード（国土地理院・ハザードマップポータル）、人口（e-Stat）、PLATEAU、用途地域（国土数値情報）。出典は各サイトの利用条件に従う。
- 有料が必要なときだけ壁が業者を決める: 会員だけの成約・募集、人流、企業信用。業者名と金額は書かない。
- レインズ: 宅建業の免許が前提。スグクルの公表許可は有料職業紹介（46-ユ-300203）。宅建業免許の有無は要確認。免許がなければ対象外。
- 価格の確定: 不動産鑑定士。鑑定評価に関する法律第2条・第36条により、この MCP の価格出力は鑑定評価ではない（調査レポート R5、確認日 2026-10-12）。
- 重要事項説明: 宅建士が水防法のハザードマップで説明する（宅建業法第35条）。MCP の文案は重説の代わりにしない。
