/**
 * Minimal CSV export utilities (RFC 4180 quoting) for tabular tool results
 * that don't warrant a full XLSX workbook (see src/export/excel.ts for those).
 */
import type { OptimizePortfolioOutput } from '../schemas.js';

function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvEscape).join(',')];
  for (const row of rows) {
    lines.push(row.map(csvEscape).join(','));
  }
  // Leading BOM so Excel opens the Japanese headers as UTF-8 rather than
  // mangling them via a Shift-JIS guess.
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

/** Convert optimize_portfolio's per-property analysis table to CSV. */
export function optimizePortfolioToCsv(result: OptimizePortfolioOutput): string {
  const headers = [
    '物件名',
    '表面利回り(%)',
    '災害リスクスコア',
    '予測地価CAGR(%)',
    'リスク調整後リターン',
    '推奨アクション',
  ];
  const rows = result.items.map((item) => [
    item.name,
    item.currentYield,
    item.hazardRiskScore,
    item.landPriceTrendCagr,
    item.riskAdjustedReturnScore,
    item.actionRecommendation,
  ]);
  return toCsv(headers, rows);
}
