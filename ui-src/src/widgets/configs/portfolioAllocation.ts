import type { WidgetConfig } from '../types';

export const portfolioAllocationWidget: WidgetConfig = {
  toolName: 'optimize_portfolio',
  title: 'ポートフォリオ最適化',
  titleEn: 'Portfolio Optimization',
  icon: '📈',
  summaryPath: 'optimizationStrategyJa',
  kpis: [
    { label: '総資産', labelEn: 'Total Assets', path: 'totalAssetsJpy', format: 'currency-jpy' },
    { label: '平均利回り', labelEn: 'Overall Yield', path: 'overallYield', format: 'percent', tone: 'good-high' },
    { label: 'リスクスコア', labelEn: 'Risk Score', path: 'portfolioRiskScore', format: 'score', tone: 'good-low' },
    { label: '分散度スコア', labelEn: 'Diversification', path: 'diversificationScore', format: 'score', tone: 'good-high' },
  ],
  lists: [
    { label: '物件別評価', labelEn: 'Property Breakdown', path: 'items', itemFormatter: (item) => {
      const p = item as { name?: string; currentYield?: number; actionRecommendation?: string };
      return `${p.name ?? ''} — 利回り${p.currentYield ?? '—'}% / ${p.actionRecommendation ?? ''}`;
    }, limit: 6 },
  ],
};
