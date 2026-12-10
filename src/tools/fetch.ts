/**
 * ChatGPT Apps SDK compatible `fetch` tool.
 *
 * Given an ID from the `search` tool, routes to the appropriate
 * analysis engine and returns the result as structured text (Markdown).
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crossAnalyze } from '../analysis/cross_analyze.js';
import { buildLocalDrillDown } from '../analysis/local_drilldown.js';
import { getLoader } from '../data-loaders/registry.js';
import { assertSupportedPrefecture, getPrefectureDisplayName } from '../prefecture/resolver.js';
import { resolveCityAlias, resolveLocation } from '../prefecture/location-normalizer.js';
import { summarizeLandPrices } from '../analysis/price_trend.js';
import { buildAttribution } from '../data/attribution.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..', '..');
const BASE_URL = process.env.MCP_PUBLIC_URL ?? 'https://realestate-mcp.jp';

export interface FetchInput {
  id: string;
}

export interface FetchOutput {
  id: string;
  title: string;
  text: string;
  url: string;
  metadata: Record<string, unknown>;
}

export function mcpFetch(input: FetchInput): FetchOutput {
  const { id } = input;
  const url = `${BASE_URL}/r/${encodeURIComponent(id)}`;

  const [kind, ...rest] = id.split(':');
  switch (kind) {
    case 'area':
      return fetchArea(id, url, rest);
    case 'pref':
      return fetchPrefecture(id, url, rest);
    case 'neighborhood':
      return fetchNeighborhood(id, url, rest);
    case 'tool':
      return fetchToolInfo(id, url, rest);
    case 'data':
      return fetchDataSummary(id, url, rest);
    case 'future':
      return fetchFutureInfrastructure(id, url, rest);
    default:
      return { id, title: 'Unknown', text: `ID "${id}" is not recognized.`, url, metadata: {} };
  }
}

function fetchArea(id: string, url: string, parts: string[]): FetchOutput {
  const [prefKeyRaw, ...cityParts] = parts;
  const rawCity = cityParts.join(':').trim();
  const prefKeyChecked = assertSupportedPrefecture(prefKeyRaw ?? 'aichi');
  const fallbackCity = getLoader(prefKeyChecked).getCities()[0] ?? '名古屋市中区';
  const loc = resolveLocation(prefKeyChecked, rawCity || fallbackCity);
  const prefKey = loc.prefKey;
  const city = loc.area || rawCity || fallbackCity;
  const displayName = loc.prefDisplay;

  const result = crossAnalyze({
    prefecture: displayName,
    area: city,
    propertyType: 'mixed',
    timeRange: '5y',
    includeRisk: true,
    includeHumanFlow: true,
    includeEducation: true,
    includeCorporate: true,
    includeTransport: false,
    includeCommercial: false,
    includeMedical: false,
    output_mode: 'detailed',
  });

  const prefAttribution = buildAttribution(prefKey);

  const lines = [
    `# ${displayName} ${city} 不動産市場分析`,
    '',
    `## サマリー`,
    result.summary,
    '',
    `## 地価トレンド`,
    `- 現在: ¥${result.priceTrend.current.toLocaleString()}/㎡`,
    `- 変動率: ${result.priceTrend.changeRate}%`,
    `- 予測: ${result.priceTrend.forecast}`,
    '',
    `## スコア`,
    `- 投資スコア: ${result.investmentScore}/100`,
    `- リスクスコア: ${result.riskScore}/100`,
    '',
    `## 主要インサイト`,
    ...result.keyInsights.map((i) => `- ${i}`),
    '',
    `---`,
    prefAttribution,
  ];

  return {
    id,
    title: `${displayName} ${city} 不動産分析`,
    text: lines.join('\n'),
    url,
    metadata: {
      source: 'analyze_area',
      attribution: prefAttribution,
      prefecture: prefKey,
      city,
    },
  };
}

function fetchPrefecture(id: string, url: string, parts: string[]): FetchOutput {
  const prefKey = assertSupportedPrefecture(parts[0] ?? 'aichi');
  const displayName = getPrefectureDisplayName(prefKey);
  const loader = getLoader(prefKey);
  const caps = loader.capabilities;
  const landPrices = loader.getLandPrices();
  const population = loader.getPopulation();
  const prefAttribution = buildAttribution(prefKey);

  const lpSummary = summarizeLandPrices(landPrices);
  const avgPrice = lpSummary.medianPricePerSqm;
  const totalPop = population.reduce(
    (s, r) => s + (r.population_2025 ?? r.population_2020 ?? 0),
    0,
  );
  const cities = [...new Set(landPrices.map((r) => r.city))].slice(0, 20);

  const capsList = Object.entries(caps)
    .filter(([, v]) => v)
    .map(([k]) => k)
    .join(', ');

  const lines = [
    `# ${displayName} 概要`,
    '',
    `| 項目 | 値 |`,
    `|---|---|`,
    `| 地価データ件数 | ${landPrices.length} |`,
    `| 最新基準地価（中央値） | ¥${avgPrice.toLocaleString()}/㎡ |`,
    `| 人口(2025推計) | ${totalPop.toLocaleString()} |`,
    `| 対応データ種別 | ${capsList} |`,
    '',
    `## 主要エリア`,
    ...cities.map((c) => `- ${c}`),
    '',
    `---`,
    prefAttribution,
  ];

  return {
    id,
    title: `${displayName} 概要`,
    text: lines.join('\n'),
    url,
    metadata: { source: 'prefecture_overview', attribution: prefAttribution, prefecture: prefKey },
  };
}

function fetchNeighborhood(id: string, url: string, parts: string[]): FetchOutput {
  const [prefKeyRaw, cityRaw, ...nhParts] = parts;
  const prefKey = assertSupportedPrefecture(prefKeyRaw ?? 'aichi');
  const defaultCity = getLoader(prefKey).getCities()[0] ?? '名古屋市中区';
  const city = cityRaw ? (resolveCityAlias(prefKey, cityRaw) ?? cityRaw) : defaultCity;
  const neighborhood = nhParts.join(':') || '';
  const displayName = getPrefectureDisplayName(prefKey);
  const prefAttribution = buildAttribution(prefKey);

  const result = buildLocalDrillDown({
    prefecture: displayName,
    city,
    neighborhood: neighborhood || undefined,
    focus: 'all',
    exportFormat: 'markdown',
  });

  return {
    id,
    title: `${displayName} ${city ?? ''} ${neighborhood} 街区分析`,
    text: result.markdownReport ?? JSON.stringify(result, null, 2),
    url,
    metadata: {
      source: 'analyze_area',
      attribution: prefAttribution,
      prefecture: prefKey ?? 'aichi',
      city,
      neighborhood,
    },
  };
}

function fetchToolInfo(id: string, url: string, parts: string[]): FetchOutput {
  const toolName = parts.join(':');
  const meta: Record<string, { title: string; desc: string }> = {
    search: { title: 'データカタログ検索', desc: 'エリア・ツール・データソースを検索。' },
    fetch: { title: '詳細データ取得', desc: 'search で取得した ID の詳細を取得。' },
    analyze_area: {
      title: 'エリア総合分析',
      desc: '地価・総合スコア・災害リスク・空き家率・通勤アクセスを一括分析。prefecture, area, focus を指定。',
    },
    assess_property_risk: {
      title: '災害リスク評価',
      desc: '浸水・土砂災害・地震リスクを統合評価。prefecture, address を指定。',
    },
    generate_area_report: {
      title: 'エリアレポート生成',
      desc: 'Markdown / PDF の包括レポート。',
    },
    compare_prefectures: { title: '都道府県比較', desc: '最大5都道府県を横断比較。' },
    evaluate_store_location: {
      title: '店舗出店適地評価',
      desc: '人流・競合分布を考慮した出店スコア。',
    },
    forecast_market_trend: {
      title: '市場・人口将来予測',
      desc: '地価CAGR予測とNIPSSR人口・高齢化・人流推移を統合予測。',
    },
    optimize_portfolio: {
      title: 'ポートフォリオ最適化',
      desc: '複数物件の利回り・リスク・分散度を評価し最適化。',
    },
    check_zoning: {
      title: '用途地域・建築法規チェック',
      desc: '用途地域照会と建蔽率・容積率・斜線制限の適合監査。',
    },
    open_map_dashboard: {
      title: 'インタラクティブ地図表示',
      desc: '指定都道府県・市区町村・レイヤーで地図ダッシュボードを開く。',
    },
    discover_opportunities: {
      title: 'Opportunity Radar（エリア発見）',
      desc: '目的別（投資/出店/居住/オフィス/開発）に有望エリアをスキャン。',
    },
    get_real_estate_macro_snapshot: {
      title: '不動産マクロスナップショット',
      desc: '地価・取引件数・人口・着工・金利のマクロ指標を一括取得。',
    },
    detect_arbitrage_signals: {
      title: '価格トライアングル',
      desc: '路線価・公示地価・取引価格の乖離から割安/過熱を検知。',
    },
    review_purchase_recommendation: {
      title: '購入判断・契約レビュー',
      desc: '売出価格・利回り・リスク・契約条件を5軸で審査。',
    },
    simulate_leveraged_cashflow: {
      title: 'レバレッジ10年キャッシュフロー試算',
      desc: '融資条件から10年年次収支・DSCR・IRR・感応度を算出。',
    },
  };

  const info = meta[toolName];
  if (!info) {
    return { id, title: 'Unknown tool', text: `Tool "${toolName}" not found.`, url, metadata: {} };
  }

  return {
    id,
    title: info.title,
    text: `# ${info.title}\n\nMCPツール名: \`${toolName}\`\n\n${info.desc}`,
    url,
    metadata: { source: 'tool_info', tool_name: toolName },
  };
}

function fetchDataSummary(id: string, url: string, parts: string[]): FetchOutput {
  const [kind, prefKeyRaw] = parts;
  const prefKey = assertSupportedPrefecture(prefKeyRaw ?? 'aichi');
  const displayName = getPrefectureDisplayName(prefKey);
  const loader = getLoader(prefKey);

  let summary = '';
  let title = `${displayName} データ`;

  switch (kind) {
    case 'land_price': {
      const data = loader.getLandPrices();
      const cities = [...new Set(data.map((r) => r.city))];
      title = `${displayName} 地価公示データ`;
      summary = `件数: ${data.length}\n対象市区町村: ${cities.slice(0, 15).join(', ')}`;
      break;
    }
    case 'population': {
      const data = loader.getPopulation();
      title = `${displayName} 人口推移データ`;
      summary = `件数: ${data.length}\n対象: ${data
        .slice(0, 5)
        .map((r) => r.city)
        .join(', ')}`;
      break;
    }
    default:
      title = `${displayName} ${kind ?? 'unknown'} データ`;
      summary = `${kind} データは詳細ビューでご確認ください。`;
  }

  const prefAttribution = buildAttribution(prefKey);

  return {
    id,
    title,
    text: `# ${title}\n\n${summary}\n\n---\n${prefAttribution}`,
    url,
    metadata: {
      source: 'data_summary',
      kind,
      prefecture: prefKey ?? 'aichi',
      attribution: prefAttribution,
    },
  };
}

interface FutureInfrastructureItem {
  project?: string;
  scenario?: string;
  type?: string;
  status?: string;
  opening_estimate?: string;
  primary_cities?: string[];
  impact_cities?: string[];
  peak_uplift_pct?: number;
  notes?: string;
  impact_summary?: string;
}

function fetchFutureInfrastructure(id: string, url: string, parts: string[]): FetchOutput {
  const [prefKeyRaw, ...targetParts] = parts;
  const prefKey = assertSupportedPrefecture(prefKeyRaw ?? 'aichi');
  const target = targetParts.join(':');
  const displayName = getPrefectureDisplayName(prefKey);
  const fiPath = resolve(ROOT, 'data', prefKey, 'future_infrastructure.json');

  if (!existsSync(fiPath)) {
    return { id, title: 'Unknown', text: `ID "${id}" is not recognized.`, url, metadata: {} };
  }

  try {
    const items = JSON.parse(readFileSync(fiPath, 'utf-8')) as FutureInfrastructureItem[];
    const match = items.find(
      (fi) => (fi.scenario ?? fi.project) === target || fi.project === target,
    );
    if (!match) {
      return { id, title: 'Unknown', text: `ID "${id}" is not recognized.`, url, metadata: {} };
    }

    const prefAttribution = buildAttribution(prefKey);
    const title = `${displayName} ${match.project ?? target} — 将来インフラ影響`;
    const lines = [
      `# ${title}`,
      '',
      `| 項目 | 値 |`,
      `|---|---|`,
      `| 種別 | ${match.type ?? '-'} |`,
      `| ステータス | ${match.status ?? '-'} |`,
      `| 開業・完了目安 | ${match.opening_estimate ?? '-'} |`,
      `| 主要対象市区町村 | ${(match.primary_cities ?? []).join(', ') || '-'} |`,
      `| 波及想定市区町村 | ${(match.impact_cities ?? []).join(', ') || '-'} |`,
      `| ピーク地価インパクト目安 | ${match.peak_uplift_pct != null ? `+${match.peak_uplift_pct}%` : '-'} |`,
      '',
      ...(match.notes || match.impact_summary
        ? [`## 概要・注意点`, match.notes ?? match.impact_summary ?? '', '']
        : []),
      `---`,
      prefAttribution,
    ];

    return {
      id,
      title,
      text: lines.join('\n'),
      url,
      metadata: {
        source: 'future_infrastructure',
        prefecture: prefKey,
        attribution: prefAttribution,
      },
    };
  } catch {
    return { id, title: 'Unknown', text: `ID "${id}" is not recognized.`, url, metadata: {} };
  }
}
