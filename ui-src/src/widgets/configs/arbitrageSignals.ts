import type { WidgetConfig } from '../types';

export const arbitrageSignalsWidget: WidgetConfig = {
  toolName: 'detect_arbitrage_signals',
  title: '価格アービトラージ検出',
  titleEn: 'Price Arbitrage Scan',
  icon: '💹',
  summaryPath: 'dataMethodologyNote',
  kpis: [
    { label: 'スキャン都市数', labelEn: 'Scanned Cities', path: 'scannedCities', format: 'number' },
    { label: '検出シグナル数', labelEn: 'Signals Found', path: 'items.length', format: 'number' },
  ],
  lists: [
    { label: '検出シグナル', labelEn: 'Detected Signals', path: 'items', itemFormatter: (item) => {
      const s = item as { city?: string; signal?: string; interpretation?: string };
      return `${s.city ?? ''} [${s.signal ?? ''}] ${s.interpretation ?? ''}`;
    }, limit: 8 },
  ],
};
