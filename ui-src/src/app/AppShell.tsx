import { useCallback, useEffect, useState } from 'react';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { installLegacyBridgeShim, setLegacyBridgeConnected } from '../bridge/legacyBridgeShim';
import { mergeToolResult } from '../bridge/toolResult';
import { MapView } from '../views/MapView';
import { WidgetOverlay } from '../widgets/WidgetOverlay';
import { getWidgetConfig } from '../widgets/registry';

const APP_INFO = { name: 'japan-real-estate-intel', version: '8.2.0' };

export interface ActiveTool {
  name: string | undefined;
  result: Record<string, unknown> | null;
}

/**
 * ダッシュボードおよびインラインウィジェットのルートシェル。
 * 単体分析ツール呼び出し時は軽量なインラインカードのみを描画し、
 * マップ起動 (`open_map_dashboard`) やユーザー操作（「地図で開く」）時のみ 2D 地図をマウントする。
 */
export function AppShell() {
  const [viewMode, setViewMode] = useState<'auto' | 'map'>('auto');
  const [activeTool, setActiveTool] = useState<ActiveTool>({ name: undefined, result: null });
  const [lastArgs, setLastArgs] = useState<Record<string, unknown>>({});
  const [handshakeTimedOut, setHandshakeTimedOut] = useState(false);

  const inHostIframe = typeof window !== 'undefined' && window.parent !== window;

  const dispatchToolEvents = useCallback(
    (payload: Record<string, unknown> | null, inputArgs?: Record<string, unknown>) => {
      if (inputArgs) {
        window.dispatchEvent(new CustomEvent('mcp-tool-input', { detail: inputArgs }));
      }
      if (payload) {
        window.dispatchEvent(new CustomEvent('mcp-tool-data', { detail: payload }));
      }
    },
    [],
  );

  const { app, isConnected, error } = useApp({
    appInfo: APP_INFO,
    capabilities: {},
    onAppCreated: (createdApp) => {
      installLegacyBridgeShim(createdApp);

      createdApp.addEventListener('toolinput', (params) => {
        const args = (params.arguments ?? {}) as Record<string, unknown>;
        const toolName = createdApp.getHostContext()?.toolInfo?.tool?.name;
        setLastArgs(args);
        if (toolName === 'open_map_dashboard') {
          setViewMode('map');
        }
        window.dispatchEvent(new CustomEvent('mcp-tool-input', { detail: args }));
      });

      createdApp.addEventListener('toolresult', (params) => {
        const toolName = createdApp.getHostContext()?.toolInfo?.tool?.name;
        const merged = mergeToolResult(params);
        setActiveTool({ name: toolName, result: merged });
        if (toolName === 'open_map_dashboard') {
          setViewMode('map');
        }
        dispatchToolEvents(merged);
      });

      createdApp.addEventListener('toolcancelled', () => {
        setActiveTool((prev) => ({
          name: prev.name,
          result: { __isError: true, errorMessage: 'ツールの実行がキャンセルされました。' },
        }));
      });

      createdApp.addEventListener('hostcontextchanged', (ctx) => {
        const toolName = ctx.toolInfo?.tool?.name;
        if (toolName) {
          setActiveTool((prev) => ({ ...prev, name: toolName }));
          if (toolName === 'open_map_dashboard') {
            setViewMode('map');
          }
        }
      });
    },
  });

  useHostStyles(app, app?.getHostContext());

  useEffect(() => {
    if (!inHostIframe || isConnected || error) return;
    const timer = window.setTimeout(() => setHandshakeTimedOut(true), 1500);
    return () => window.clearTimeout(timer);
  }, [inHostIframe, isConnected, error]);

  useEffect(() => {
    setLegacyBridgeConnected(isConnected);
    if (isConnected) {
      window.dispatchEvent(
        new CustomEvent('mcp-connected', {
          detail: { hostInfo: app?.getHostVersion(), capabilities: app?.getHostCapabilities() },
        }),
      );
      const initialToolName = app?.getHostContext()?.toolInfo?.tool?.name;
      if (initialToolName) {
        setActiveTool((prev) => ({ ...prev, name: initialToolName }));
        if (initialToolName === 'open_map_dashboard') {
          setViewMode('map');
        }
      }
    }
  }, [isConnected, app]);

  const effectiveToolName = activeTool.name ?? app?.getHostContext()?.toolInfo?.tool?.name;
  const effectiveConfig = getWidgetConfig(effectiveToolName);
  const hasWidget =
    Boolean(effectiveConfig) || activeTool.result?.__isError === true;
  const showInlineOnly =
    viewMode === 'auto' && hasWidget && effectiveToolName !== 'open_map_dashboard';

  useEffect(() => {
    document.body.classList.toggle('rei-inline-mode', showInlineOnly);
    if (showInlineOnly) {
      document.getElementById('report-overlay')?.classList.remove('visible');
    }
    return () => {
      document.body.classList.remove('rei-inline-mode');
    };
  }, [showInlineOnly]);

  const dataCoveragePref =
    activeTool.result?.dataCoverage &&
    typeof activeTool.result.dataCoverage === 'object' &&
    'prefecture' in activeTool.result.dataCoverage
      ? ((activeTool.result.dataCoverage as { prefecture?: unknown }).prefecture as
          | string
          | undefined)
      : undefined;
  const firstCardCity =
    Array.isArray(activeTool.result?.cards) &&
    activeTool.result.cards.length > 0 &&
    typeof activeTool.result.cards[0] === 'object' &&
    activeTool.result.cards[0] !== null &&
    'city' in activeTool.result.cards[0]
      ? ((activeTool.result.cards[0] as { city?: unknown }).city as string | undefined)
      : undefined;

  const initialTarget = {
    prefecture:
      (activeTool.result?.prefKey as string | undefined) ??
      (activeTool.result?.prefectureKey as string | undefined) ??
      (activeTool.result?.prefecture as string | undefined) ??
      dataCoveragePref ??
      (lastArgs.prefecture as string | undefined),
    area:
      (activeTool.result?.area as string | undefined) ??
      (activeTool.result?.city as string | undefined) ??
      firstCardCity ??
      (lastArgs.area as string | undefined) ??
      (lastArgs.city as string | undefined) ??
      (lastArgs.address as string | undefined),
    layer:
      (activeTool.result?.layer as string | undefined) ??
      (lastArgs.layer as string | undefined) ??
      (effectiveToolName === 'assess_property_risk' ? 'flood_risk' : undefined),
  };

  if (showInlineOnly) {
    if (!activeTool.result) {
      return (
        <div className="rei-widget-inline">
          <div className="rei-widget">
            <div className="rei-widget-header">
              <span className="rei-widget-icon">{effectiveConfig?.icon ?? '📊'}</span>
              <h3>{effectiveConfig?.title ?? '分析中'}</h3>
            </div>
            <p className="rei-widget-summary">分析データを読み込み中…</p>
          </div>
        </div>
      );
    }

    return (
      <>
        {error && inHostIframe && (
          <div className="rei-widget-inline" role="alert" style={{ padding: 12, marginBottom: 8 }}>
            <strong>⚠️ MCP Apps 接続エラー:</strong> {error.message}
          </div>
        )}
        <WidgetOverlay
          tool={{ name: effectiveToolName, result: activeTool.result }}
          app={app}
          variant="inline"
          onOpenMap={() => setViewMode('map')}
          onDismiss={() => setActiveTool((prev) => ({ ...prev, result: null }))}
        />
      </>
    );
  }

  if (inHostIframe && !isConnected && !error && !handshakeTimedOut) {
    return (
      <div className="rei-widget-inline">
        <div className="rei-widget">
          <p className="rei-widget-summary">MCP ホストに接続中…</p>
        </div>
      </div>
    );
  }

  return (
    <>
      {error && inHostIframe && (
        <div
          role="alert"
          style={{
            padding: '6px 12px',
            background: 'rgba(239,68,68,0.15)',
            borderBottom: '1px solid var(--danger)',
            fontSize: 12,
          }}
        >
          <strong>⚠️ MCP Apps 接続エラー:</strong> {error.message}
        </div>
      )}
      <MapView
        initialTarget={initialTarget}
        onBackToWidget={hasWidget ? () => setViewMode('auto') : undefined}
      />
      <WidgetOverlay
        tool={{ name: effectiveToolName, result: activeTool.result }}
        app={app}
        variant="overlay"
        onDismiss={() => setActiveTool((prev) => ({ ...prev, result: null }))}
      />
    </>
  );
}
