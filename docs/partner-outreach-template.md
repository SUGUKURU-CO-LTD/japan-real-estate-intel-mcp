# 他 MCP 作者への共演メール（MLIT API 系）

競合ではなく **併用** の提案。送信前に相手リポのメンテナを確認してください。

---

## 件名案

`[MCP] Japan workflow & MCP Apps server — complements MLIT API wrappers`

---

## 本文（英・短）

```
Hi — I maintain Japan Real Estate Intel MCP (16 focused tools, 10 prefectures bundled data + MCP Apps inline UI & 2D map, authless).

It is meant to complement MLIT-API-focused servers like yours: we integrate live MLIT data when keys are set, while focusing on broker & investor workflows (area cross-analysis, leveraged cashflow, zoning checks, arbitrage triangulation, and downloadable PDF/Excel/CSV reports).

Registry: io.github.sugukurukabe/japan-real-estate-intel-mcp
Repo: https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp

If useful, a one-line cross-link in your README (“workflow layer”) would help Japanese users find both layers. Happy to add a reciprocal line.

Thanks,
[your name]
```

---

## 本文（日）

```
お世話になっております。日本不動産向けワークフロー MCP（16ツール・10都道府県同梱データ・MCP Apps UI対応・認証不要）を公開しています。

貴方の MLIT API ラッパー系 MCP と競合ではなく、**併用** 前提です（ライブ取引は MLIT_API_KEY 設定時に当方も連携）。差別化は仲介・投資の業務フロー（統合エリア分析・10年融資CF試算・用途地域監査・価格三角測量・PDF/Excel/CSV出力）です。

README 相互リンクをご検討いただければ幸いです。

https://github.com/SUGUKURU-CO-LTD/japan-real-estate-intel-mcp
```
