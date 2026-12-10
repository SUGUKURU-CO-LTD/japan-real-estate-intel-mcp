import type { WidgetConfig } from '../types';

export const purchaseReviewWidget: WidgetConfig = {
  toolName: 'review_purchase_recommendation',
  title: '購入判断レビュー',
  titleEn: 'Purchase Review',
  icon: '⚖️',
  badgePath: 'decisionLabel',
  kpis: [
    { label: '総合スコア', labelEn: 'Overall Score', path: 'overallScore', format: 'score', tone: 'good-high' },
    { label: '価格スコア', labelEn: 'Price Score', path: 'priceScore', format: 'score', tone: 'good-high' },
    { label: '利回りスコア', labelEn: 'Yield Score', path: 'yieldScore', format: 'score', tone: 'good-high' },
    { label: 'リスクスコア', labelEn: 'Safety Score', path: 'riskScore', format: 'score', tone: 'good-high' },
    { label: '表面利回り', labelEn: 'Gross Yield', path: 'keyNumbers.grossYield', format: 'percent' },
    { label: '回収年数', labelEn: 'Payback (yr)', path: 'keyNumbers.paybackYears', format: 'number' },
  ],
  lists: [
    { label: 'レッドフラグ', labelEn: 'Red Flags', path: 'redFlags', limit: 5 },
    { label: '交渉ポイント', labelEn: 'Negotiation Points', path: 'negotiationPoints', limit: 5 },
  ],
};
