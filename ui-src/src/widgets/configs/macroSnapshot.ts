import type { WidgetConfig } from '../types';

export const macroSnapshotWidget: WidgetConfig = {
  toolName: 'get_real_estate_macro_snapshot',
  title: '不動産マクロスナップショット',
  titleEn: 'Real Estate Macro Snapshot',
  icon: '📊',
  summaryPath: 'summary',
  badgePath: 'prefectureDisplay',
  kpis: [
    { label: '公示地価中央値(㎡)', labelEn: 'Median Land Price', path: 'landPrice.medianLatestPerSqm', format: 'currency-jpy' },
    { label: '地価中央値YoY', labelEn: 'Land Price YoY', path: 'landPrice.yoyMedianPct', format: 'percent', tone: 'good-high' },
    { label: '2050年人口減少率', labelEn: '2050 Pop Decline', path: 'population.avgDecline2050', format: 'percent', tone: 'good-low' },
    { label: '短期金利プロキシ', labelEn: 'Policy Rate Proxy', path: 'policyRate.latestRatePct', format: 'percent' },
  ],
  lists: [{ label: '注意点', labelEn: 'Notes', path: 'externalWarnings', limit: 5 }],
};
