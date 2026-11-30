import { useEffect, useRef } from 'react';
import { initDashboardCore } from '../core/dashboard-core';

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
  onBackToWidget,
}: {
  initialTarget?: MapInitialTarget;
  onBackToWidget?: () => void;
}) {
  const initialized = useRef(false);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    initDashboardCore(initialTarget);
  }, [initialTarget]);

  return (
    <div id="app">
      <header id="header">
        <h1>日本不動産インテリジェンス</h1>
        <span className="subtitle">不動産投資・仕入・出店のための10都府県インテリジェンス</span>
        <div
          className="header-right-actions"
          style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}
        >
          {onBackToWidget && (
            <button
              type="button"
              className="mode-toggle-btn"
              onClick={onBackToWidget}
              title="結果カード表示に戻る"
            >
              📊 結果カードへ
            </button>
          )}
        </div>
      </header>
      <div id="main">
        <div id="mobile-backdrop" />
        <aside id="search-panel" />
        <div id="map-wrapper">
          <button id="mobile-filter-toggle" className="mobile-toggle-btn">
            🔍 フィルター
          </button>
          <button id="mobile-insight-toggle" className="mobile-toggle-btn">
            📊 インサイト
          </button>
          <div id="map-container" />
        </div>
        <aside id="insight-panel" />
      </div>
    </div>
  );
}
