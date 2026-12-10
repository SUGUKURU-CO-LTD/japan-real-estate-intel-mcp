import { useEffect, useRef } from 'react';
import { initDashboardCore, setDashboardLocale } from '../core/dashboard-core';
import { getUiStrings, type UiLocale } from '../utils/i18n';

export interface MapInitialTarget {
  prefecture?: string;
  area?: string;
  layer?: string;
}

/**
 * 2Dダッシュボード(Leaflet)を描画するビュー。
 * 単体ツール結果から「地図で開く」操作または `open_map_dashboard` 呼び出し時のみマウントされる。
 */
export function MapView({
  initialTarget,
  locale = 'ja',
  onBackToWidget,
}: {
  initialTarget?: MapInitialTarget;
  locale?: UiLocale;
  onBackToWidget?: () => void;
}) {
  const initialized = useRef(false);
  const strings = getUiStrings(locale);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    setDashboardLocale(locale, false);
    initDashboardCore(initialTarget);
  }, [initialTarget, locale]);

  useEffect(() => {
    if (!initialized.current) return;
    setDashboardLocale(locale, true);
  }, [locale]);

  return (
    <div id="app">
      <header id="header">
        <h1>{strings.mapTitle}</h1>
        <span className="subtitle">{strings.mapSubtitle}</span>
        <div
          className="header-right-actions"
          style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}
        >
          {onBackToWidget && (
            <button
              type="button"
              className="mode-toggle-btn"
              onClick={onBackToWidget}
              title={strings.mapBackTitle}
            >
              {strings.backToWidget}
            </button>
          )}
        </div>
      </header>
      <div id="main">
        <div id="mobile-backdrop" />
        <aside id="search-panel" />
        <div id="map-wrapper">
          <button id="mobile-filter-toggle" className="mobile-toggle-btn">
            {strings.mapMobileFilter}
          </button>
          <button id="mobile-insight-toggle" className="mobile-toggle-btn">
            {strings.mapMobileInsight}
          </button>
          <div id="map-container" />
        </div>
        <aside id="insight-panel" />
      </div>
    </div>
  );
}
