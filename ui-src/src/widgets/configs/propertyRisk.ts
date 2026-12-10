import type { WidgetConfig } from '../types';

export const propertyRiskWidget: WidgetConfig = {
  toolName: 'assess_property_risk',
  title: '災害リスク評価',
  titleEn: 'Property Hazard Risk',
  icon: '🛡️',
  summaryPath: 'floodRisk.description',
  badgePath: 'floodRisk.level',
  kpis: [
    { label: '総合リスクスコア', labelEn: 'Overall Risk Score', path: 'overallRiskScore', format: 'score', tone: 'good-low' },
    { label: '浸水発生確率', labelEn: 'Flood Probability', path: 'floodRisk.probability', format: 'number' },
    { label: '価格影響率', labelEn: 'Price Impact', path: 'adjustedPriceImpact', format: 'percent' },
  ],
  lists: [{ label: '推奨対策', labelEn: 'Recommended Mitigations', path: 'recommendations', limit: 5 }],
};
