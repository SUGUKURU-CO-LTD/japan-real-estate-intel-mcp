import type { WidgetConfig } from '../types';

export const forecastMarketTrendWidget: WidgetConfig = {
  toolName: 'forecast_market_trend',
  title: '市場・人口将来予測',
  titleEn: 'Market & Demographic Forecast',
  icon: '🔮',
  summaryPath: 'summary',
  badgePath: 'growthCategoryJa',
  kpis: [
    { label: '現在地価(㎡)', labelEn: 'Current Price', path: 'currentPricePerSqm', format: 'currency-jpy' },
    { label: '予測地価(㎡)', labelEn: 'Projected Price', path: 'projectedPricePerSqm', format: 'currency-jpy' },
    { label: '地価CAGR', labelEn: 'Price CAGR', path: 'priceCagrPct', format: 'percent', tone: 'good-high' },
    { label: '10年人口変化', labelEn: '10Y Pop Shift', path: 'tenYearPopulationChangeRate', format: 'percent', tone: 'good-high' },
    { label: '2050年減少率', labelEn: '2050 Decline', path: 'declineRate2050Pct', format: 'percent', tone: 'good-low' },
    { label: '2035年高齢化率', labelEn: '2035 Aging', path: 'agingRate2035', format: 'percent', tone: 'good-low' },
  ],
  lists: [
    {
      label: '将来推移タイムライン',
      labelEn: 'Demographic Timeline',
      path: 'timeline',
      itemFormatter: (item) => {
        const t = item as { year?: number; estimatedPopulation?: number; agingRate?: number };
        return `${t.year ?? ''}年: ${t.estimatedPopulation?.toLocaleString() ?? '—'}人 (高齢化率 ${t.agingRate ?? '—'}%)`;
      },
      limit: 5,
    },
  ],
};
