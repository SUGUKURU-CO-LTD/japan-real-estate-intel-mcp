import type { WidgetConfig } from '../types';

export const comparePrefecturesWidget: WidgetConfig = {
  toolName: 'compare_prefectures',
  title: '都道府県クロス比較',
  icon: '⚖️',
  summaryPath: 'summary',
  kpis: [
    { label: '投資最適', path: 'bestFor.investment', format: 'text' },
    { label: '安全性最適', path: 'bestFor.safety', format: 'text' },
    { label: '成長性最適', path: 'bestFor.growth', format: 'text' },
  ],
  lists: [
    {
      label: '総合ランキング',
      path: 'ranking',
      itemFormatter: (item) => {
        const r = item as { rank?: number; prefecture?: string; score?: number };
        return `${r.rank ?? '—'}位: ${r.prefecture ?? ''}（${r.score ?? '—'}点）`;
      },
      limit: 5,
    },
  ],
};
