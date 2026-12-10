import type { WidgetConfig } from '../types';

export const analyzeAreaWidget: WidgetConfig = {
  toolName: 'analyze_area',
  title: 'エリア総合分析',
  titleEn: 'Area Intelligence',
  icon: '🏆',
  summaryPath: 'summary',
  badgePath: 'tier',
  kpis: [
    { label: '総合スコア', labelEn: 'Composite Score', path: 'compositeScore', format: 'score', tone: 'good-high' },
    { label: '投資スコア', labelEn: 'Investment Score', path: 'investmentScore', format: 'score', tone: 'good-high' },
    { label: '災害リスク', labelEn: 'Hazard Risk', path: 'riskScore', format: 'score', tone: 'good-low' },
    { label: '平均地価(㎡)', labelEn: 'Land Price (/sqm)', path: 'landPricePerSqm', format: 'currency-jpy' },
    { label: '地価変化率', labelEn: 'Price YoY', path: 'priceChangeRate', format: 'percent', tone: 'good-high' },
    { label: '空き家率', labelEn: 'Vacancy Rate', path: 'vacancyRate', format: 'percent', tone: 'good-low' },
  ],
  lists: [
    {
      label: '5軸評価',
      labelEn: '5-Axis Breakdown',
      path: 'axes',
      itemFormatter: (item) => {
        const a = item as { label?: string; score?: number; rawValue?: string };
        return `${a.label ?? ''}: ${a.score ?? '—'}点 (${a.rawValue ?? ''})`;
      },
      limit: 5,
    },
    { label: '主要インサイト', labelEn: 'Key Insights', path: 'keyInsights', limit: 5 },
  ],
};
