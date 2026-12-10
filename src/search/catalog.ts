/**
 * Static search catalog for the ChatGPT-compatible `search` tool.
 *
 * Builds an in-memory catalog of all searchable entities (prefectures,
 * cities/wards, neighborhoods, future infrastructure projects, tools,
 * data sources) from the loader registry and static data files.
 *
 * Each entry has an ID, title, description, and keyword bag used for
 * ranked keyword matching at query time.
 */

import { listAvailable, getLoader } from '../data-loaders/registry.js';
import { getPrefectureDisplayName } from '../prefecture/resolver.js';
import { getCitySearchKeywords } from '../prefecture/location-normalizer.js';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..', '..');

export interface CatalogEntry {
  id: string;
  title: string;
  description: string;
  keywords: string[];
  url: string;
}

const BASE_URL = process.env.MCP_PUBLIC_URL ?? 'https://realestate-mcp.jp';

function entryUrl(id: string): string {
  return `${BASE_URL}/r/${encodeURIComponent(id)}`;
}

const TOOL_META: Record<string, { title: string; desc: string; keywords: string[] }> = {
  search: {
    title: 'データカタログ検索',
    desc: 'エリア・ツール・データソースを横断検索',
    keywords: ['検索', 'カタログ', 'search', 'catalog'],
  },
  fetch: {
    title: '詳細データ取得',
    desc: 'search で取得した ID の詳細レポートを取得',
    keywords: ['取得', '詳細', 'fetch'],
  },
  analyze_area: {
    title: 'エリア総合分析',
    desc: '地価・総合スコア・災害リスク・空き家率・通勤アクセスを一括分析',
    keywords: ['不動産', '地価', '投資', '分析', '人流', '教育', '企業', '空き家', '通勤', 'market', 'area', 'score', 'land price', 'real estate', 'vacancy', 'commute'],
  },
  assess_property_risk: {
    title: '災害リスク評価',
    desc: '浸水・土砂・地震リスクを統合評価しスコアリング',
    keywords: ['リスク', '災害', '地震', '浸水', '土砂', 'ハザード', 'risk', 'flood', 'earthquake', 'landslide', 'hazard', 'disaster'],
  },
  generate_area_report: {
    title: 'エリアレポート生成',
    desc: 'Markdown / PDF形式の包括的エリア分析レポートを生成',
    keywords: ['レポート', 'PDF', 'Markdown', '報告書', '分析', 'report', 'export'],
  },
  open_map_dashboard: {
    title: 'インタラクティブ地図表示',
    desc: '指定した都道府県・市区町村・レイヤーで2D地図ダッシュボードを開く',
    keywords: ['ダッシュボード', '地図', 'マップ', '可視化', 'dashboard', 'map', 'interactive', 'gis'],
  },
  compare_prefectures: {
    title: '都道府県比較',
    desc: '最大5都道府県を横断比較（地価・人口・リスク・投資スコア）',
    keywords: ['比較', '都道府県', '横断', 'ランキング', 'compare', 'prefecture', 'ranking', 'excel', 'xlsx'],
  },
  evaluate_store_location: {
    title: '店舗出店適地評価',
    desc: '人流・交通・競合分布から店舗出店適地をスコアリング',
    keywords: ['店舗', '出店', '立地', '商業', 'コンビニ', 'カフェ', 'レストラン', 'store', 'retail', 'cafe', 'foot traffic', 'siting'],
  },
  forecast_market_trend: {
    title: '市場・人口将来予測',
    desc: '地価CAGR回帰予測とNIPSSR人口・高齢化・人流推計を統合予測',
    keywords: ['地価', '人口', '予測', 'トレンド', 'CAGR', '将来', 'forecast', 'price', 'trend', 'population', 'aging', 'demographic'],
  },
  optimize_portfolio: {
    title: 'ポートフォリオ最適化',
    desc: '複数物件の利回り・災害リスク・分散度を評価し最適化戦略を提案',
    keywords: ['ポートフォリオ', '最適化', '分散', '利回り', '配分', 'portfolio', 'allocation', 'yield', 'diversification', 'csv'],
  },
  check_zoning: {
    title: '用途地域・建築法規チェック',
    desc: '用途地域データ照会と建蔽率・容積率・斜線制限の適合監査を実行',
    keywords: ['用途地域', '建蔽率', '容積率', '斜線', '法規', 'zoning', 'far', 'coverage', 'height', 'building'],
  },
  discover_opportunities: {
    title: 'Opportunity Radar（エリア発見）',
    desc: '都道府県内を横断スキャンし投資/出店/居住/オフィス/開発に適したエリア仮説カードを返す',
    keywords: ['発見', '機会', 'opportunity', 'radar', '投資', '出店', '居住', 'オフィス', '開発', 'investment', 'undervalued', 'screening'],
  },
  get_real_estate_macro_snapshot: {
    title: '不動産マクロスナップショット',
    desc: '地価YoY・取引件数・人口減＋e-Stat建築着工・金利プロキシを一枚で',
    keywords: ['マクロ', '景気', '地価', '取引', '人口', '着工', '金利', 'e-Stat', 'FRED', 'macro', 'interest rate', 'housing starts'],
  },
  detect_arbitrage_signals: {
    title: '価格トライアングル（裁定シグナル検知）',
    desc: '路線価・公示地価・取引価格の乖離から割安/過熱/相続有利エリアを検知',
    keywords: ['路線価', '公示地価', 'アービトラージ', '割安', '相続', 'arbitrage', 'rosenka', 'koji', 'discount', 'overheated', 'spread'],
  },
  review_purchase_recommendation: {
    title: '購入判断・契約レビュー',
    desc: '売出価格・利回り・リスク・契約条件を5軸で審査し購入可否を判定',
    keywords: ['購入', '審査', '契約', '特約', '利回り', 'purchase', 'review', 'underwriting', 'yield', 'contract'],
  },
  simulate_leveraged_cashflow: {
    title: 'レバレッジ10年キャッシュフロー試算',
    desc: '銀行借入の利率・賃料・経費・税務前提から10年の年次収支、DSCR、IRR、感応度を試算',
    keywords: ['レバレッジ', '融資', 'キャッシュフロー', 'DSCR', 'IRR', 'loan', 'cashflow', 'mortgage', 'leverage', 'noi', 'proforma'],
  },
};

export function buildCatalog(): CatalogEntry[] {
  const entries: CatalogEntry[] = [];

  // -- Tools --
  for (const [name, meta] of Object.entries(TOOL_META)) {
    entries.push({
      id: `tool:${name}`,
      title: `${meta.title} (${name})`,
      description: meta.desc,
      keywords: [...meta.keywords, name],
      url: entryUrl(`tool:${name}`),
    });
  }

  // -- Prefectures + Cities --
  for (const prefKey of listAvailable()) {
    const displayName = getPrefectureDisplayName(prefKey);
    const loader = getLoader(prefKey);
    const caps = loader.capabilities;

    entries.push({
      id: `pref:${prefKey}`,
      title: `${displayName} 概要`,
      description: `${displayName}の不動産市場データ（地価・人口・取引・リスク）`,
      keywords: [displayName, prefKey, '都道府県', '概要'],
      url: entryUrl(`pref:${prefKey}`),
    });

    const cities = loader.getLandPrices().reduce<string[]>((acc, r) => {
      if (!acc.includes(r.city)) acc.push(r.city);
      return acc;
    }, []);

    for (const city of cities) {
      const areaId = `area:${prefKey}:${city}`;
      const aliasKeywords = getCitySearchKeywords(prefKey, city);
      entries.push({
        id: areaId,
        title: `${displayName} ${city} 不動産分析`,
        description: `${displayName}${city}の地価・取引・人口・リスク総合分析`,
        keywords: [displayName, city, prefKey, '地価', '分析', '不動産', 'land price', 'real estate', ...aliasKeywords],
        url: entryUrl(areaId),
      });
    }

    // -- Data sources --
    const kinds: [string, string, boolean][] = [
      ['land_price', '地価公示データ', true],
      ['transactions', '取引事例データ', caps.transactions],
      ['population', '人口推移データ', true],
      ['human_flow', '人流データ', caps.humanFlow],
      ['education', '教育環境データ', caps.education],
      ['corporate', '企業立地データ', caps.corporate],
      ['transport', '交通データ', caps.transport],
      ['commercial', '商業施設データ', caps.commercial],
      ['medical', '医療施設データ', caps.medical],
      ['zoning', '用途地域データ', caps.zoning],
      ['vacancy', '空き家率データ', caps.vacancy],
      ['population_projection', '将来人口推計データ', caps.populationProjection],
      ['rosenka', '路線価データ', caps.rosenka],
    ];
    for (const [kind, label, available] of kinds) {
      if (!available) continue;
      entries.push({
        id: `data:${kind}:${prefKey}`,
        title: `${displayName} ${label}`,
        description: `${displayName}の${label}`,
        keywords: [displayName, prefKey, label, kind],
        url: entryUrl(`data:${kind}:${prefKey}`),
      });
    }
  }

  // -- Neighborhoods (Aichi special) --
  try {
    const nhPath = resolve(ROOT, 'data', 'aichi', 'neighborhoods.json');
    if (existsSync(nhPath)) {
      const nhData = JSON.parse(readFileSync(nhPath, 'utf-8')) as Array<{
        cho_me?: string;
        city?: string;
        tags?: string[];
        notes?: string;
      }>;
      for (const nh of nhData) {
        if (!nh.cho_me) continue;
        const city = nh.city ?? '名古屋市';
        const id = `neighborhood:aichi:${city}:${nh.cho_me}`;
        entries.push({
          id,
          title: `愛知県 ${city} ${nh.cho_me}`,
          description: nh.notes ?? `${city}${nh.cho_me}の街区データ`,
          keywords: ['愛知県', city, nh.cho_me, ...(nh.tags ?? []), '街区', '町丁目'],
          url: entryUrl(id),
        });
      }
    }
  } catch {
    /* non-fatal */
  }

  // -- Future infrastructure (Aichi) --
  try {
    const fiPath = resolve(ROOT, 'data', 'aichi', 'future_infrastructure.json');
    if (existsSync(fiPath)) {
      const fiData = JSON.parse(readFileSync(fiPath, 'utf-8')) as Array<{
        project?: string;
        scenario?: string;
        primary_cities?: string[];
        impact_summary?: string;
      }>;
      for (const fi of fiData) {
        const scenario = fi.scenario ?? fi.project ?? 'unknown';
        const id = `future:aichi:${scenario}`;
        entries.push({
          id,
          title: `愛知県 ${fi.project ?? scenario} 将来インフラ`,
          description: fi.impact_summary ?? `${fi.project ?? scenario}の地価影響予測`,
          keywords: [
            '愛知県',
            fi.project ?? '',
            scenario,
            '将来',
            'インフラ',
            '開発',
            ...(fi.primary_cities ?? []),
          ].filter(Boolean),
          url: entryUrl(id),
        });
      }
    }
  } catch {
    /* non-fatal */
  }

  return entries;
}
