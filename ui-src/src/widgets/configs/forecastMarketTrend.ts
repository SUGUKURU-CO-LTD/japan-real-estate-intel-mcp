import type { WidgetConfig } from '../types';

export const forecastMarketTrendWidget: WidgetConfig = {
  toolName: 'forecast_market_trend',
  title: '市場・人口将来予測',
  icon: '🔮',
  summaryPath: 'summary',
  badgePath: 'growthCategoryJa',
  kpis: [
    { label: '現在地価(㎡)', path: 'currentPricePerSqm', format: 'currency-jpy' },
    { label: '予測地価(㎡)', path: 'projectedPricePerSqm', format: 'currency-jpy' },
    { label: '地価CAGR', path: 'priceCagrPct', format: 'percent', tone: 'good-high' },
    { label: '10年人口変化', path: 'tenYearPopulationChangeRate', format: 'percent', tone: 'good-high' },
    { label: '2050年減少率', path: 'declineRate2050Pct', format: 'percent', tone: 'good-low' },
    { label: '2035年高齢化率', path: 'agingRate2035', format: 'percent', tone: 'good-low' },
  ],
  lists: [
    {
      label: '将来推移タイムライン',
      path: 'timeline',
      itemFormatter: (item) => {
        const t = item as { year?: number; estimatedPopulation?: number; agingRate?: number };
        return `${t.year ?? ''}年: ${t.estimatedPopulation?.toLocaleString() ?? '—'}人 (高齢化率 ${t.agingRate ?? '—'}%)`;
      },
      limit: 5,
    },
  ],
};
