import type { WidgetConfig } from '../types';

export const propertyRiskWidget: WidgetConfig = {
  toolName: 'assess_property_risk',
  title: '災害リスク評価',
  icon: '🛡️',
  summaryPath: 'floodRisk.description',
  badgePath: 'floodRisk.level',
  kpis: [
    { label: '総合リスクスコア', path: 'overallRiskScore', format: 'score', tone: 'good-low' },
    { label: '浸水発生確率', path: 'floodRisk.probability', format: 'number' },
    { label: '価格影響率', path: 'adjustedPriceImpact', format: 'percent' },
  ],
  lists: [{ label: '推奨対策', path: 'recommendations', limit: 5 }],
};
