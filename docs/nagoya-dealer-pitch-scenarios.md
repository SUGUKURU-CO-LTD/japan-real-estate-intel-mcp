# 名古屋市・愛知県の不動産会社向け — 使い方シナリオ集（経営者5／営業5）

ライトプレゼン・社内説明用。各パターンは **実務シチュエーション → 使うMCPツール → コピペ用プロンプト例 → 得られるアウトプット** の順です（v8.0.0 厳選16ツール準拠）。

---

## この資料の前提（30秒で共有）

| 項目 | 内容 |
|------|------|
| **製品** | Japan Real Estate Intel MCP（AIエージェントから呼び出す16の不動産分析ツール + MCP Apps UI） |
| **主な接続先** | ChatGPT・Claude・Cursor など **MCP対応ホスト** + 本サーバー（詳細は [chatgpt-integration.md](./chatgpt-integration.md)、[claude-desktop-setup.md](./claude-desktop-setup.md)） |
| **チャットUI & 2D地図** | 分析ツール実行時に軽量なインラインカードが表示され、「🗺️ 地図で開く」または `open_map_dashboard` で国土地理院タイル対応2D地図へ切替 |
| **データ** | 10都道府県の同梱データ＋公式系API（設定時）。数値シミュレーションは **モデル出力であり将来を保証するものではない** |

**免責（全シナリオ共通）**  
シミュレータ・スコア・上昇率などは **意思決定の補助** です。契約・投資判断は必ず登記情報・現地確認・専門家の確認と併用してください。

### プレゼン前に必ず確認（プランとデモの落とし穴）

サーバー既定は **`DEFAULT_TIER=free`**（未設定時）。ツールは **Free（10ツール）/ Pro（追加6ツール）** に分かれており、資料の一部は **Pro 前提** です（設定は [pro-demo-setup.md](./pro-demo-setup.md)）。

| プラン | ツール一覧（計16ツール） |
|--------|-------------------------|
| **Free (10)** | `search`, `fetch`, `analyze_area`, `assess_property_risk`, `discover_opportunities`, `detect_arbitrage_signals`, `simulate_leveraged_cashflow`, `forecast_market_trend`, `check_zoning`, `open_map_dashboard` |
| **Pro (+6)** | `evaluate_store_location`, `get_real_estate_macro_snapshot`, `review_purchase_recommendation`, `compare_prefectures`, `optimize_portfolio`, `generate_area_report` |

**Free のみのプレゼンおすすめ 3 本**

1. `discover_opportunities`（愛知・投資）→「次に深掘る区」の仮説  
2. `analyze_area` + `forecast_market_trend`（中区）→ 5軸スコアと将来見通し  
3. `detect_arbitrage_signals` + `simulate_leveraged_cashflow`（中村区）→ 価格三角測量と10年CF試算  

---

## 1. 不動産経営者向け 5パターン

### パターン1 — 経営会議：「愛知に軸足を置くべきか、他県とどう差がつくか」

| 項目 | 内容 |
|------|------|
| **プラン** | `discover_opportunities` は **Free**、`compare_prefectures` は **Pro** |
| **シチュエーション** | 来期の仕入・販売リソース配分。名古屋圏を維持しつつ東京・大阪と比較したい。 |
| **主なツール** | `compare_prefectures`（Pro） → `discover_opportunities`（Free） |
| **コピペ用プロンプト例** | `愛知県・東京都・大阪府を compare_prefectures で比較し、投資仲介の軸足として愛知の強み・弱みを3行ずつ要約して。続けて discover_opportunities（prefecture=愛知県, goal=investment, limit=5）で「次に深掘りすべき市区町村」を列挙して。` |
| **得られるアウトプット** | 都道府県比較ランキング・レーダーチャート・差分表（Excel `resource_link` 出力可）、愛知の有望エリア仮説 |

---

### パターン2 — 役員説明：「名古屋駅・中区の中長期見通しを数字で語る」

| 項目 | 内容 |
|------|------|
| **プラン** | **Free** で可 |
| **シチュエーション** | 名古屋市中区・中村区の中長期ストーリーを、地価CAGRと人口推計付きで説明したい。 |
| **主なツール** | `analyze_area` → `forecast_market_trend` |
| **コピペ用プロンプト例** | `analyze_area（prefecture=愛知県, area=名古屋市中区, focus=investment）を実行し、5軸スコアと地価トレンドを整理して。続けて forecast_market_trend（prefecture=愛知県, city=名古屋市中村区, horizon=5y）で5年後地価CAGRとNIPSSR人口見通しをまとめて。` |
| **得られるアウトプット** | 5軸スコア・地価トレンド・リスク指標、5年地価成長率と高齢化・人口推移予測 |

---

### パターン3 — ブランディング：「他社と差がつく客前資料（PDF）」

| 項目 | 内容 |
|------|------|
| **プラン** | **Pro**（`generate_area_report` の `format=pdf`） |
| **シチュエーション** | 顧客提案・セミナー配布用に、A4 PDF レポートを即時発行したい。 |
| **主なツール** | `generate_area_report` |
| **コピペ用プロンプト例** | `generate_area_report で名古屋市熱田区のエリアレポートを PDF にして。prefecture=愛知県, area=名古屋市熱田区, purpose=investment, format=pdf, companyName=（御社名）, agentName=（担当者名）, footerContact=（電話とメール）。` |
| **得られるアウトプット** | Markdown本文＋ **ダウンロード可能な PDF `resource_link`**（`artifact://{id}` または HTTP URL） |

---

### パターン4 — 金融機関・投資会議：「レバレッジ収支の共通フォーマット」

| 項目 | 内容 |
|------|------|
| **プラン** | **Free** で可 |
| **シチュエーション** | 融資相談前に、**金利・LTV・空室・税** を変えたときの10年CF・IRRを社内で揃えたい。 |
| **主なツール** | `simulate_leveraged_cashflow` |
| **コピペ用プロンプト例** | `愛知県名古屋市中区の区分マンション想定で simulate_leveraged_cashflow を実行して。askingPrice=48000000, purchaseCost=2400000, annualRent=2160000, vacancyRate=0.08, operatingExpenseAnnual=420000, propertyTaxAnnual=120000, loan={ltvPct:70, interestRatePct:1.8, termYears:35}, assumptions={simulationYears:10, exitCapRatePct:5.5}。DSCR・税引後CF・IRR・エクイティ倍率を表で要約して。` |
| **得られるアウトプット** | 年次NOI・返済額・税引後CF・**DSCR**・**10年IRR**・インラインKPIウィジェット |

---

### パターン5 — 仕入審査・コンプライアンス：「売出価格と契約条件の5軸レビュー」

| 項目 | 内容 |
|------|------|
| **プラン** | **Pro** |
| **シチュエーション** | 購入検討物件の売出価格・利回り・災害リスク・契約条項の注意点を一括審査したい。 |
| **主なツール** | `review_purchase_recommendation` |
| **コピペ用プロンプト例** | `review_purchase_recommendation で prefecture=愛知県, city=名古屋市瑞穂区, district=田辺通一丁目, propertyType=mansion, askingPrice=28000000, buildingAge=15, exclusiveAreaSqm=65, currentAnnualRent=1680000 の購入判断を5軸でレビューし、交渉レンジと注意点を出して。` |
| **得られるアウトプット** | 総合購入判断スコア・5軸評価・価格交渉ポイント・リスクハイライト |

---

## 2. 営業社員向け 5パターン

### パターン1 — 初回面談の前：「30秒でエリアの全体像と地図を掴む」

| 項目 | 内容 |
|------|------|
| **プラン** | **Free** で可 |
| **シチュエーション** | 明日の顧客が「名古屋市昭和区」を検討中。数値の芯と地図を一気に確認したい。 |
| **主なツール** | `analyze_area` → `open_map_dashboard` |
| **コピペ用プロンプト例** | `analyze_area（prefecture=愛知県, area=名古屋市昭和区, neighborhood=御器所, focus=family）を実行し、住環境・地価・リスクを箇条書きで。あわせて open_map_dashboard（prefecture=愛知県, area=名古屋市昭和区）で2D地図を表示して。` |
| **得られるアウトプット** | 町丁目レベルを含む統合分析サマリ＋インタラクティブ2D地図 |

---

### パターン2 — 商談中：「災害リスクと用途地域・建築制限をその場で説明」

| 項目 | 内容 |
|------|------|
| **プラン** | **Free** で可 |
| **シチュエーション** | 顧客が水害と「この土地どこまで建てられる？」を同時に質問。 |
| **主なツール** | `assess_property_risk` → `check_zoning` |
| **コピペ用プロンプト例** | `assess_property_risk（prefecture=愛知県, address=名古屋市港区七番町付近）で浸水・地震リスクを確認し、続けて check_zoning（prefecture=愛知県, city=名古屋市港区）で用途地域・建蔽率・容積率・高さ制限を説明用3行でまとめて。` |
| **得られるアウトプット** | 浸水・土砂・地震リスク評価＋用途地域・建築法規チェック結果 |

---

### パターン3 — 投資家客：「価格トライアングル（割安・相続）と利回りを提案」

| 項目 | 内容 |
|------|------|
| **プラン** | **Free** で可 |
| **シチュエーション** | 収益物件を検討中の顧客に、路線価・公示・実勢のギャップと将来予測を示したい。 |
| **主なツール** | `detect_arbitrage_signals` → `forecast_market_trend` |
| **コピペ用プロンプト例** | `detect_arbitrage_signals（prefecture=愛知県, limit=10）を実行し、discount / inheritance シグナルのある市区町村を解説して。続けて forecast_market_trend（prefecture=愛知県, city=名古屋市中村区, horizon=5y）で5年後の見通しを添えて。` |
| **得られるアウトプット** | 価格乖離シグナル一覧（路線価0.80×基準 vs 公示 vs 取引）＋将来予測 |

---

### パターン4 — 複数物件オーナー：「所有・検討物件の最適配分とCSV出力」

| 項目 | 内容 |
|------|------|
| **プラン** | **Pro**（`optimize_portfolio`） |
| **シチュエーション** | 愛知と東京に分散保有する複数物件の利回り・リスクバランスを診断したい。 |
| **主なツール** | `optimize_portfolio` |
| **コピペ用プロンプト例** | `名古屋市中区（価格3500万円・年賃料210万円）と新宿区（価格8000万円・年賃料480万円）を optimize_portfolio（exportCsv=true）で評価し、分散スコア・全体リスク・改善提案を出して。` |
| **得られるアウトプット** | ポートフォリオ平均利回り・リスクスコア・分散度＋CSV `resource_link` |

---

### パターン5 — 店舗テナント：「人流・交通・競合からの出店可否診断」

| 項目 | 内容 |
|------|------|
| **プラン** | **Pro**（`evaluate_store_location`） |
| **シチュエーション** | カフェ・飲食店が名古屋駅周辺（中村区）か栄（中区）かで出店先を比較している。 |
| **主なツール** | `evaluate_store_location` |
| **コピペ用プロンプト例** | `evaluate_store_location（prefecture=愛知県, city=名古屋市中村区, storeType=cafe, radiusM=500）を実行し、人流・交通・競合余裕度スコアと差別化ポイントを提案して。` |
| **得られるアウトプット** | 店舗出店総合スコア・人流/交通/競合ブレークダウン・インラインウィジェット |

---

## 3. 接続・深掘り用リンク

| 内容 | ドキュメント |
|------|--------------|
| ChatGPT 連携 | [chatgpt-integration.md](./chatgpt-integration.md) |
| Claude Desktop | [claude-desktop-setup.md](./claude-desktop-setup.md) |
| クイックスタート | [agent-quickstart.md](./agent-quickstart.md) |
| 購入検討（購入審査） | [purchase-review-guide.md](./purchase-review-guide.md) |
| Free デモ3本 | [free-demo-prompts.md](./free-demo-prompts.md) |

---

*資料バージョン: v8.0.0（16ツール体制準拠）。ツール名は `src/server.ts` / `server.json` に準拠。*
