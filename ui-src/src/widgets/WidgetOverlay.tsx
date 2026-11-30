import { useRef, useState } from 'react';
import type { App } from '@modelcontextprotocol/ext-apps';
import type { ActiveTool } from '../app/AppShell';
import { getWidgetConfig } from './registry';
import { AutoWidget } from './AutoWidget';
import { exportWidgetCsv, exportWidgetPng } from './export';
import './widgets.css';

type ExportStatus = 'idle' | 'busy' | 'error';

export function WidgetOverlay({
  tool,
  app,
  variant = 'overlay',
  onOpenMap,
  onDismiss,
}: {
  tool: ActiveTool;
  app: App | null | undefined;
  variant?: 'inline' | 'overlay';
  onOpenMap?: () => void;
  onDismiss: () => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [exportStatus, setExportStatus] = useState<ExportStatus>('idle');
  const cardRef = useRef<HTMLDivElement>(null);
  const config = getWidgetConfig(tool.name);

  if (!tool.result) return null;

  const isError = tool.result.__isError === true;
  if (!config && !isError) return null;

  const effectiveConfig = config ?? {
    toolName: tool.name ?? 'tool',
    title: tool.name ?? '実行結果',
    icon: '📊',
    kpis: [],
  };

  const hostCaps = app?.getHostCapabilities();
  const hostCtx = app?.getHostContext();
  const canMessage = Boolean(hostCaps?.message);
  const canFullscreen = Boolean(hostCtx?.availableDisplayModes?.includes('fullscreen'));
  const currentDisplayMode = hostCtx?.displayMode;

  async function handleExport(kind: 'csv' | 'png') {
    if (exportStatus === 'busy' || !tool.result) return;
    setExportStatus('busy');
    try {
      if (kind === 'csv') {
        await exportWidgetCsv(app, effectiveConfig, tool.result);
      } else if (cardRef.current) {
        const surface = getComputedStyle(document.documentElement)
          .getPropertyValue('--surface')
          .trim();
        await exportWidgetPng(app, cardRef.current, effectiveConfig.toolName, surface || '#171d2b');
      }
      setExportStatus('idle');
    } catch {
      setExportStatus('error');
      setTimeout(() => setExportStatus('idle'), 2000);
    }
  }

  async function handleFollowUp() {
    if (!app || !canMessage) return;
    const summaryText =
      typeof tool.result?.summary === 'string'
        ? tool.result.summary
        : `${effectiveConfig.title}の結果`;
    try {
      await app.sendMessage({
        role: 'user',
        content: [
          {
            type: 'text',
            text: `「${summaryText}」について、投資・実務上のリスクと具体的な次のアクションを深掘りして教えてください。`,
          },
        ],
      });
    } catch {
      // ignore host rejection
    }
  }

  async function handleToggleFullscreen() {
    if (!app) return;
    const nextMode = currentDisplayMode === 'fullscreen' ? 'inline' : 'fullscreen';
    try {
      await app.requestDisplayMode({ mode: nextMode });
    } catch {
      // ignore if unsupported
    }
  }

  const rootClass =
    variant === 'inline'
      ? 'rei-widget-inline'
      : `rei-widget-overlay${collapsed ? ' collapsed' : ''}`;

  return (
    <div className={rootClass} role="region" aria-label={effectiveConfig.title}>
      <div className="rei-widget-overlay-controls">
        {!isError && (
          <>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              disabled={exportStatus === 'busy'}
              title="CSVでダウンロード"
              aria-label="CSVでダウンロード"
            >
              {exportStatus === 'error' ? '⚠️' : '⬇️ CSV'}
            </button>
            <button
              type="button"
              onClick={() => handleExport('png')}
              disabled={exportStatus === 'busy'}
              title="画像(PNG)でダウンロード"
              aria-label="画像(PNG)でダウンロード"
            >
              🖼️ PNG
            </button>
          </>
        )}
        {canFullscreen && (
          <button
            type="button"
            onClick={handleToggleFullscreen}
            title={currentDisplayMode === 'fullscreen' ? 'インラインに戻す' : '全画面表示'}
            aria-label={currentDisplayMode === 'fullscreen' ? 'インラインに戻す' : '全画面表示'}
          >
            {currentDisplayMode === 'fullscreen' ? '🗗 縮小' : '⛶ 全画面'}
          </button>
        )}
        {variant === 'overlay' && (
          <>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              title={collapsed ? '展開' : '折りたたむ'}
              aria-label={collapsed ? 'ウィジェットを展開' : 'ウィジェットを折りたたむ'}
              aria-expanded={!collapsed}
            >
              {collapsed ? '▲' : '▼'}
            </button>
            <button type="button" onClick={onDismiss} title="閉じる" aria-label="閉じる">
              ✕
            </button>
          </>
        )}
      </div>

      {(!collapsed || variant === 'inline') && (
        <div ref={cardRef}>
          <AutoWidget config={effectiveConfig} data={tool.result} />
        </div>
      )}

      {variant === 'inline' && !isError && (onOpenMap || canMessage) && (
        <div className="rei-widget-actions">
          {onOpenMap && (
            <button type="button" className="rei-widget-action-btn primary" onClick={onOpenMap}>
              🗺️ 地図で開く
            </button>
          )}
          {canMessage && (
            <button type="button" className="rei-widget-action-btn" onClick={handleFollowUp}>
              💬 この結果を深掘り
            </button>
          )}
        </div>
      )}
    </div>
  );
}
