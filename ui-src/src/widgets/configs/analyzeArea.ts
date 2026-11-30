import type { WidgetConfig } from '../types';

export const analyzeAreaWidget: WidgetConfig = {
  toolName: 'analyze_area',
  title: 'エリア総合分析',
  icon: '🏆',
  summaryPath: 'summary',
  badgePath: 'tier',
  kpis: [
    { label: '総合スコア', path: 'compositeScore', format: 'score', tone: 'good-high' },
    { label: '投資スコア', path: 'investmentScore', format: 'score', tone: 'good-high' },
    { label: '災害リスク', path: 'riskScore', format: 'score', tone: 'good-low' },
    { label: '平均地価(㎡)', path: 'landPricePerSqm', format: 'currency-jpy' },
    { label: '地価変化率', path: 'priceChangeRate', format: 'percent', tone: 'good-high' },
    { label: '空き家率', path: 'vacancyRate', format: 'percent', tone: 'good-low' },
  ],
  lists: [
    {
      label: '5軸評価',
      path: 'axes',
      itemFormatter: (item) => {
        const a = item as { label?: string; score?: number; rawValue?: string };
        return `${a.label ?? ''}: ${a.score ?? '—'}点 (${a.rawValue ?? ''})`;
      },
      limit: 5,
    },
    { label: '主要インサイト', path: 'keyInsights', limit: 5 },
  ],
};
