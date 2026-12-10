export type UiLocale = 'ja' | 'en';

/**
 * Resolves UI display language from host context (`hostContext.locale` /
 * `window.openai.locale`) or URL query (`?lang=en|ja`). Defaults to `'ja'`
 * when unspecified so Japanese standalone views and existing smoke hosts keep
 * Japanese labels while English ChatGPT/Claude hosts (`en-US`, `en-GB`, etc.)
 * render native English UI labels automatically.
 */
export function resolveUiLocale(hostLocale?: string | null): UiLocale {
  if (typeof window !== 'undefined') {
    const queryLang = new URLSearchParams(window.location.search).get('lang')?.toLowerCase();
    if (queryLang === 'en' || queryLang === 'ja') {
      return queryLang;
    }
  }
  if (hostLocale && typeof hostLocale === 'string') {
    const normalized = hostLocale.trim().toLowerCase();
    if (normalized.startsWith('ja')) return 'ja';
    if (normalized.length > 0) return 'en';
  }
  return 'ja';
}

export interface UiStrings {
  connectingHost: string;
  loadingAnalysis: string;
  analyzingTitle: string;
  connectionErrorPrefix: string;
  toolCancelled: string;
  toolErrorFallback: string;
  errorTitleSuffix: string;
  downloadCsvTitle: string;
  downloadCsvLabel: string;
  downloadPngTitle: string;
  downloadPngLabel: string;
  fullscreenEnter: string;
  fullscreenExit: string;
  collapse: string;
  expand: string;
  close: string;
  openMap: string;
  askFollowUp: string;
  backToWidget: string;
  whatIfHeader: string;
  whatIfDebtService: string;
  whatIfDscr: string;
  whatIfCoc: string;
  whatIfReset: string;
  whatIfRerun: string;
  whatIfUpdating: string;
  whatIfRecalculated: string;
  whatIfRateLabel: string;
  actionFailedFallback: string;
  dismissNotice: string;
  mapTitle: string;
  mapSubtitle: string;
  mapBackTitle: string;
  mapMobileFilter: string;
  mapMobileInsight: string;
  a2uiBadgeLabel: string;
  noDataRow: string;
  switchLangLabel: string;
  switchLangTitle: string;
}

const JA_STRINGS: UiStrings = {
  connectingHost: 'MCP ホストに接続中…',
  loadingAnalysis: '分析データを読み込み中…',
  analyzingTitle: '分析中',
  connectionErrorPrefix: '⚠️ MCP Apps 接続エラー:',
  toolCancelled: 'ツールの実行がキャンセルされました。',
  toolErrorFallback: 'ツールの実行に失敗しました。',
  errorTitleSuffix: 'エラー',
  downloadCsvTitle: 'CSVでダウンロード',
  downloadCsvLabel: '⬇️ CSV',
  downloadPngTitle: '画像(PNG)でダウンロード',
  downloadPngLabel: '🖼️ PNG',
  fullscreenEnter: '⛶ 全画面',
  fullscreenExit: '🗗 縮小',
  collapse: '折りたたむ',
  expand: '展開',
  close: '閉じる',
  openMap: '🗺️ 地図で開く',
  askFollowUp: '💬 この結果を深掘り',
  backToWidget: '📊 結果カードへ',
  whatIfHeader: 'リアルタイム試算プレビュー（年次元利均等・税前概算）',
  whatIfDebtService: '年間返済額',
  whatIfDscr: '試算DSCR',
  whatIfCoc: '試算税前CoC',
  whatIfReset: 'リセット',
  whatIfRerun: 'この条件で10年再計算',
  whatIfUpdating: '再計算中…',
  whatIfRecalculated: 'サーバー再計算を反映しました（LTV {ltv}% / 金利 {rate}%）',
  whatIfRateLabel: '金利',
  actionFailedFallback: '再計算に失敗しました。条件を確認してもう一度お試しください。',
  dismissNotice: '通知を閉じる',
  mapTitle: '日本不動産インテリジェンス',
  mapSubtitle: '不動産投資・仕入・出店のための10都府県インテリジェンス',
  mapBackTitle: '結果カード表示に戻る',
  mapMobileFilter: '🔍 フィルター',
  mapMobileInsight: '📊 インサイト',
  a2uiBadgeLabel: 'A2UI v0.9',
  noDataRow: '該当データはありません。',
  switchLangLabel: 'EN',
  switchLangTitle: 'Switch UI language to English',
};

const EN_STRINGS: UiStrings = {
  connectingHost: 'Connecting to MCP host…',
  loadingAnalysis: 'Loading analysis data…',
  analyzingTitle: 'Analyzing',
  connectionErrorPrefix: '⚠️ MCP Apps connection error:',
  toolCancelled: 'Tool execution was cancelled.',
  toolErrorFallback: 'Tool execution failed.',
  errorTitleSuffix: 'Notice',
  downloadCsvTitle: 'Download CSV',
  downloadCsvLabel: '⬇️ CSV',
  downloadPngTitle: 'Download PNG image',
  downloadPngLabel: '🖼️ PNG',
  fullscreenEnter: '⛶ Fullscreen',
  fullscreenExit: '🗗 Inline',
  collapse: 'Collapse',
  expand: 'Expand',
  close: 'Close',
  openMap: '🗺️ Open on Map',
  askFollowUp: '💬 Ask Follow-up',
  backToWidget: '📊 Back to Card',
  whatIfHeader: 'Live What-If Estimate (Annual Equal-Payment, Pre-Tax)',
  whatIfDebtService: 'Annual Debt Service',
  whatIfDscr: 'Est. DSCR',
  whatIfCoc: 'Est. Pre-Tax CoC',
  whatIfReset: 'Reset',
  whatIfRerun: 'Re-run 10Y Model',
  whatIfUpdating: 'Recalculating…',
  whatIfRecalculated: 'Updated with live 10Y model (LTV {ltv}% / Rate {rate}%)',
  whatIfRateLabel: 'Rate',
  actionFailedFallback: 'Could not refresh the analysis. Please try again.',
  dismissNotice: 'Dismiss notice',
  mapTitle: 'Japan Real Estate Intel',
  mapSubtitle: '10-Prefecture Real Estate Intelligence for Investment & Siting',
  mapBackTitle: 'Return to analysis card',
  mapMobileFilter: '🔍 Filters',
  mapMobileInsight: '📊 Insights',
  a2uiBadgeLabel: 'A2UI v0.9',
  noDataRow: 'No items available.',
  switchLangLabel: '日本語',
  switchLangTitle: '表示言語を日本語に切り替え',
};

export function getUiStrings(locale: UiLocale): UiStrings {
  return locale === 'en' ? EN_STRINGS : JA_STRINGS;
}
