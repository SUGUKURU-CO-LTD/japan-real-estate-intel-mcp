import type { WidgetConfig } from '../types';

export const storeLocationWidget: WidgetConfig = {
  toolName: 'evaluate_store_location',
  title: '店舗出店適地評価',
  icon: '🏪',
  badgePath: 'storeType',
  kpis: [
    { label: '出店総合スコア', path: 'overallScore', format: 'score', tone: 'good-high' },
    { label: '人流スコア', path: 'breakdown.humanFlow', format: 'score', tone: 'good-high' },
    { label: '交通スコア', path: 'breakdown.transport', format: 'score', tone: 'good-high' },
    { label: '競合余裕度', path: 'breakdown.competition', format: 'score', tone: 'good-high' },
  ],
  lists: [
    { label: '差別化提案', path: 'differentiationSuggestions', limit: 4 },
    { label: '主要インサイト', path: 'keyInsights', limit: 4 },
  ],
};
