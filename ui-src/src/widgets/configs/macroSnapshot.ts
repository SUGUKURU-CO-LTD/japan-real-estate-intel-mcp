import type { WidgetConfig } from '../types';

export const macroSnapshotWidget: WidgetConfig = {
  toolName: 'get_real_estate_macro_snapshot',
  title: '不動産マクロスナップショット',
  icon: '📊',
  summaryPath: 'summary',
  badgePath: 'prefectureDisplay',
  kpis: [
    { label: '公示地価中央値(㎡)', path: 'landPrice.medianLatestPerSqm', format: 'currency-jpy' },
    { label: '地価中央値YoY', path: 'landPrice.yoyMedianPct', format: 'percent', tone: 'good-high' },
    { label: '2050年人口減少率', path: 'population.avgDecline2050', format: 'percent', tone: 'good-low' },
    { label: '短期金利プロキシ', path: 'policyRate.latestRatePct', format: 'percent' },
  ],
  lists: [{ label: '注意点', path: 'externalWarnings', limit: 5 }],
};
