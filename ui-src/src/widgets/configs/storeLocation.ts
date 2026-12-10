import type { WidgetConfig } from '../types';

export const storeLocationWidget: WidgetConfig = {
  toolName: 'evaluate_store_location',
  title: '店舗出店適地評価',
  titleEn: 'Store Location Scoring',
  icon: '🏪',
  badgePath: 'storeType',
  kpis: [
    { label: '出店総合スコア', labelEn: 'Overall Score', path: 'overallScore', format: 'score', tone: 'good-high' },
    { label: '人流スコア', labelEn: 'Foot Traffic', path: 'breakdown.humanFlow', format: 'score', tone: 'good-high' },
    { label: '交通スコア', labelEn: 'Transit', path: 'breakdown.transport', format: 'score', tone: 'good-high' },
    { label: '競合余裕度', labelEn: 'Competition Room', path: 'breakdown.competition', format: 'score', tone: 'good-high' },
  ],
  lists: [
    { label: '差別化提案', labelEn: 'Differentiation Tips', path: 'differentiationSuggestions', limit: 4 },
    { label: '主要インサイト', labelEn: 'Key Insights', path: 'keyInsights', limit: 4 },
  ],
};
