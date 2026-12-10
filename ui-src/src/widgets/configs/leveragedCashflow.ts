import type { WidgetConfig } from '../types';

export const leveragedCashflowWidget: WidgetConfig = {
  toolName: 'simulate_leveraged_cashflow',
  title: 'レバレッジキャッシュフロー分析',
  titleEn: 'Leveraged Cashflow Simulation',
  icon: '💰',
  summaryPath: 'summary',
  kpis: [
    { label: '自己資金', labelEn: 'Initial Equity', path: 'summaryKpis.initialEquity', format: 'currency-jpy' },
    { label: 'LTV', labelEn: 'LTV', path: 'summaryKpis.ltvPct', format: 'percent' },
    { label: '1年目DSCR', labelEn: 'Year-1 DSCR', path: 'summaryKpis.year1Dscr', format: 'number' },
    { label: '1年目CoC利回り', labelEn: 'Year-1 CoC', path: 'summaryKpis.year1CashOnCashPct', format: 'percent', tone: 'good-high' },
    { label: '10年IRR', labelEn: '10Y IRR', path: 'summaryKpis.tenYearIrrPct', format: 'percent', tone: 'good-high' },
    { label: 'エクイティ倍率', labelEn: 'Equity Multiple', path: 'summaryKpis.equityMultiple', format: 'number', tone: 'good-high' },
  ],
};
