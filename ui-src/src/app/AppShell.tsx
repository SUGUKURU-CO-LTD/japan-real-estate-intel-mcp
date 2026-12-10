import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { installLegacyBridgeShim, setLegacyBridgeConnected } from '../bridge/legacyBridgeShim';
import {
  applyDocumentThemeState,
  getOpenAiGlobal,
  hostNotifyIntrinsicHeight,
  readOpenAiEnvState,
  type HostEnvState,
} from '../bridge/hostAdapter';
import { extractA2uiPayload, mergeToolResult } from '../bridge/toolResult';
import type { A2uiToolResultMeta } from '../a2ui/types';
import { getUiStrings, resolveUiLocale, type UiLocale } from '../utils/i18n';
import { MapView } from '../views/MapView';
import { WidgetOverlay } from '../widgets/WidgetOverlay';
import { getWidgetConfig } from '../widgets/registry';

const APP_INFO = { name: 'japan-real-estate-intel', version: '8.2.0' };

export interface ActiveTool {
  name: string | undefined;
  result: Record<string, unknown> | null;
  a2ui?: A2uiToolResultMeta | null;
}

function inferToolNameFromPayload(payload: Record<string, unknown> | null): string | undefined {
  if (!payload) return undefined;
  if ('summaryKpis' in payload && 'yearlyRows' in payload) return 'simulate_leveraged_cashflow';
  if ('compositeScore' in payload && 'axes' in payload) return 'analyze_area';
  if ('floodRisk' in payload && 'overallRiskScore' in payload) return 'assess_property_risk';
  if ('decisionLabel' in payload && 'priceScore' in payload) return 'review_purchase_recommendation';
  if ('cards' in payload && 'dataCoverage' in payload) return 'discover_opportunities';
  if ('primaryZoneType' in payload && 'legalMaxCoverageRatio' in payload) return 'check_zoning';
  if ('bestFor' in payload && 'ranking' in payload) return 'compare_prefectures';
  if ('priceCagrPct' in payload && 'pop2050' in payload) return 'forecast_market_trend';
  if ('totalAssetsJpy' in payload && 'portfolioRiskScore' in payload) return 'optimize_portfolio';
  if ('scannedCities' in payload && 'dataMethodologyNote' in payload) return 'detect_arbitrage_signals';
  if ('prefectureDisplay' in payload && 'landPrice' in payload) return 'get_real_estate_macro_snapshot';
  if ('storeType' in payload && 'breakdown' in payload) return 'evaluate_store_location';
  if ('layer' in payload && 'center' in payload) return 'open_map_dashboard';
  return undefined;
}

/**
 * ダッシュボードおよび A2UI v0.9 インラインウィジェットのルートシェル。
 * `@modelcontextprotocol/ext-apps`（Claude / ChatGPT MCP Apps / Antigravity）と
 * OpenAI `window.openai` ブリッジの双方をサポートし、テーマ・ロケール・セーフエリアを同期する。
 */
export function AppShell() {
  const [viewMode, setViewMode] = useState<'auto' | 'map'>('auto');
  const [mapLayerOverride, setMapLayerOverride] = useState<string | undefined>(undefined);
  const [activeTool, setActiveTool] = useState<ActiveTool>(() => {
    const oai = getOpenAiGlobal();
    const oaiOutput =
      oai?.toolOutput && typeof oai.toolOutput === 'object' ? oai.toolOutput : null;
    const oaiA2ui = extractA2uiPayload(oai?.toolResponseMetadata);
    const inferredName = oaiA2ui?.surfaceId?.replace(/^rei-/, '') ?? inferToolNameFromPayload(oaiOutput);
    return {
      name: inferredName,
      result: oaiOutput,
      a2ui: oaiA2ui,
    };
  });
  const [lastArgs, setLastArgs] = useState<Record<string, unknown>>(() => {
    const oai = getOpenAiGlobal();
    return oai?.toolInput && typeof oai.toolInput === 'object' ? oai.toolInput : {};
  });
  const [hostEnv, setHostEnv] = useState<HostEnvState>(() => readOpenAiEnvState());
  const [localeOverride, setLocaleOverride] = useState<UiLocale | null>(null);
  const [handshakeTimedOut, setHandshakeTimedOut] = useState(false);
  const inlineContainerRef = useRef<HTMLDivElement>(null);
  const lastOpenAiOutputRef = useRef<unknown>(getOpenAiGlobal()?.toolOutput ?? null);
  const effectiveLocaleRef = useRef<UiLocale>(resolveUiLocale(readOpenAiEnvState().locale));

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

  const syncHostContext = useCallback((ctx: Record<string, unknown> | undefined | null) => {
    if (!ctx) return;
    const theme = ctx.theme === 'light' || ctx.theme === 'dark' ? ctx.theme : undefined;
    const locale = typeof ctx.locale === 'string' ? ctx.locale : undefined;
    const displayMode =
      ctx.displayMode === 'inline' || ctx.displayMode === 'fullscreen' || ctx.displayMode === 'pip'
        ? ctx.displayMode
        : undefined;
    const dims = ctx.containerDimensions as { maxHeight?: number; height?: number } | undefined;
    const maxHeight =
      typeof dims?.maxHeight === 'number'
        ? dims.maxHeight
        : typeof dims?.height === 'number'
          ? dims.height
          : undefined;
    const safeAreaInsets = ctx.safeAreaInsets as HostEnvState['safeAreaInsets'] | undefined;

    if (theme) applyDocumentThemeState(theme);
    setHostEnv((prev) => ({
      theme: theme ?? prev.theme,
      locale: locale ?? prev.locale,
      displayMode: displayMode ?? prev.displayMode,
      maxHeight: maxHeight ?? prev.maxHeight,
      safeAreaInsets: safeAreaInsets ?? prev.safeAreaInsets,
    }));
  }, []);

  const { app, isConnected, error } = useApp({
    appInfo: APP_INFO,
    capabilities: { availableDisplayModes: ['inline', 'fullscreen', 'pip'] },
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
        const a2uiMeta = extractA2uiPayload(params);
        const resolvedName =
          toolName ??
          a2uiMeta?.surfaceId?.replace(/^rei-/, '') ??
          inferToolNameFromPayload(merged);
        setActiveTool({ name: resolvedName, result: merged, a2ui: a2uiMeta });
        if (resolvedName === 'open_map_dashboard') {
          setViewMode('map');
        }
        dispatchToolEvents(merged);
      });

      createdApp.addEventListener('toolcancelled', () => {
        setActiveTool((prev) => ({
          name: prev.name,
          result: { __isError: true, errorMessage: getUiStrings(effectiveLocaleRef.current).toolCancelled },
          a2ui: null,
        }));
      });

      createdApp.addEventListener('hostcontextchanged', (ctx) => {
        syncHostContext(ctx as Record<string, unknown>);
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

  // Listen for OpenAI Apps SDK `openai:set_globals` runtime updates
  useEffect(() => {
    const syncOpenAi = () => {
      const env = readOpenAiEnvState();
      if (env.theme) applyDocumentThemeState(env.theme);
      setHostEnv((prev) => ({
        theme: env.theme ?? prev.theme,
        locale: env.locale ?? prev.locale,
        displayMode: env.displayMode ?? prev.displayMode,
        maxHeight: env.maxHeight ?? prev.maxHeight,
        safeAreaInsets: env.safeAreaInsets ?? prev.safeAreaInsets,
      }));

      const oai = getOpenAiGlobal();
      if (oai?.toolInput && typeof oai.toolInput === 'object') {
        setLastArgs(oai.toolInput);
      }
      if (oai?.toolOutput && typeof oai.toolOutput === 'object') {
        const outputChanged = oai.toolOutput !== lastOpenAiOutputRef.current;
        lastOpenAiOutputRef.current = oai.toolOutput;
        const oaiA2ui = extractA2uiPayload(oai.toolResponseMetadata);
        const inferred =
          oaiA2ui?.surfaceId?.replace(/^rei-/, '') ?? inferToolNameFromPayload(oai.toolOutput);
        setActiveTool((prev) => ({
          name: inferred ?? (outputChanged ? undefined : prev.name),
          result: oai.toolOutput ?? prev.result,
          // Never preserve stale A2UI surface from an earlier tool call when toolOutput changes
          a2ui: outputChanged ? oaiA2ui : (oaiA2ui ?? prev.a2ui),
        }));
        if (inferred === 'open_map_dashboard') {
          setViewMode('map');
        }
      }
    };

    syncOpenAi();
    window.addEventListener('openai:set_globals', syncOpenAi);
    return () => window.removeEventListener('openai:set_globals', syncOpenAi);
  }, []);

  useEffect(() => {
    if (!inHostIframe || isConnected || error || activeTool.result) return;
    const timer = window.setTimeout(() => setHandshakeTimedOut(true), 1500);
    return () => window.clearTimeout(timer);
  }, [inHostIframe, isConnected, error, activeTool.result]);

  useEffect(() => {
    setLegacyBridgeConnected(isConnected);
    if (isConnected) {
      const ctx = app?.getHostContext();
      syncHostContext(ctx as Record<string, unknown> | undefined);
      window.dispatchEvent(
        new CustomEvent('mcp-connected', {
          detail: { hostInfo: app?.getHostVersion(), capabilities: app?.getHostCapabilities() },
        }),
      );
      const initialToolName = ctx?.toolInfo?.tool?.name;
      if (initialToolName) {
        setActiveTool((prev) => ({ ...prev, name: initialToolName }));
        if (initialToolName === 'open_map_dashboard') {
          setViewMode('map');
        }
      }
    }
  }, [isConnected, app, syncHostContext]);

  const effectiveLocale: UiLocale = localeOverride ?? resolveUiLocale(hostEnv.locale);
  effectiveLocaleRef.current = effectiveLocale;
  const strings = getUiStrings(effectiveLocale);

  useEffect(() => {
    document.documentElement.lang = effectiveLocale;
  }, [effectiveLocale]);

  const effectiveToolName = activeTool.name ?? app?.getHostContext()?.toolInfo?.tool?.name;
  const effectiveConfig = getWidgetConfig(effectiveToolName);
  const hasWidget =
    Boolean(effectiveConfig) ||
    Boolean(activeTool.a2ui) ||
    activeTool.result?.__isError === true;
  const showInlineOnly =
    viewMode === 'auto' && hasWidget && effectiveToolName !== 'open_map_dashboard';

  // Report dynamic inline content height to OpenAI Apps SDK (`window.openai.notifyIntrinsicHeight`)
  useEffect(() => {
    if (!showInlineOnly) return;
    const el = inlineContainerRef.current;
    if (!el || typeof getOpenAiGlobal()?.notifyIntrinsicHeight !== 'function') return;

    let rafId = 0;
    const report = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const h = Math.ceil(el.scrollHeight || el.getBoundingClientRect().height);
        if (h > 0) hostNotifyIntrinsicHeight(h);
      });
    };
    report();

    if (typeof ResizeObserver === 'undefined') {
      return () => cancelAnimationFrame(rafId);
    }
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [showInlineOnly, activeTool.result, activeTool.a2ui, effectiveLocale]);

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
      mapLayerOverride ??
      (activeTool.result?.layer as string | undefined) ??
      (lastArgs.layer as string | undefined) ??
      (effectiveToolName === 'assess_property_risk' ? 'flood_risk' : undefined),
  };

  const safeAreaStyle = hostEnv.safeAreaInsets
    ? {
        paddingTop: hostEnv.safeAreaInsets.top || undefined,
        paddingRight: hostEnv.safeAreaInsets.right || undefined,
        paddingBottom: hostEnv.safeAreaInsets.bottom || undefined,
        paddingLeft: hostEnv.safeAreaInsets.left || undefined,
      }
    : undefined;

  const inlineHeightStyle =
    hostEnv.maxHeight && hostEnv.displayMode === 'inline'
      ? { maxHeight: `${hostEnv.maxHeight}px`, overflowY: 'auto' as const }
      : undefined;

  const toggleLocale = () => {
    setLocaleOverride(effectiveLocale === 'ja' ? 'en' : 'ja');
  };

  if (showInlineOnly) {
    if (!activeTool.result) {
      return (
        <div className="rei-widget-inline" style={{ ...safeAreaStyle, ...inlineHeightStyle }}>
          <div className="rei-widget">
            <div className="rei-widget-header">
              <span className="rei-widget-icon">{effectiveConfig?.icon ?? '📊'}</span>
              <h3>
                {effectiveLocale === 'en'
                  ? (effectiveConfig?.titleEn ?? effectiveConfig?.title ?? strings.analyzingTitle)
                  : (effectiveConfig?.title ?? strings.analyzingTitle)}
              </h3>
            </div>
            <p className="rei-widget-summary">{strings.loadingAnalysis}</p>
          </div>
        </div>
      );
    }

    return (
      <div ref={inlineContainerRef} style={{ ...safeAreaStyle, ...inlineHeightStyle }}>
        {error && inHostIframe && !getOpenAiGlobal()?.toolOutput && (
          <div className="rei-widget-inline" role="alert" style={{ padding: 12, marginBottom: 8 }}>
            <strong>{strings.connectionErrorPrefix}</strong> {error.message}
          </div>
        )}
        <WidgetOverlay
          tool={{ name: effectiveToolName, result: activeTool.result, a2ui: activeTool.a2ui }}
          app={app}
          locale={effectiveLocale}
          displayMode={hostEnv.displayMode}
          lastArgs={lastArgs}
          onToggleLocale={toggleLocale}
          variant="inline"
          onOpenMap={(target) => {
            if (target?.layer) setMapLayerOverride(target.layer);
            setViewMode('map');
          }}
          onToolResultUpdate={(nextName, merged, nextA2ui, nextArgs) => {
            setActiveTool({ name: nextName, result: merged, a2ui: nextA2ui });
            if (nextArgs) setLastArgs(nextArgs);
            dispatchToolEvents(merged, nextArgs);
          }}
          onDismiss={() => setActiveTool((prev) => ({ ...prev, result: null, a2ui: null }))}
        />
      </div>
    );
  }

  if (inHostIframe && !isConnected && !error && !handshakeTimedOut && !activeTool.result) {
    return (
      <div className="rei-widget-inline">
        <div className="rei-widget">
          <p className="rei-widget-summary">{strings.connectingHost}</p>
        </div>
      </div>
    );
  }

  return (
    <div style={safeAreaStyle}>
      {error && inHostIframe && !getOpenAiGlobal()?.toolOutput && (
        <div
          role="alert"
          style={{
            padding: '6px 12px',
            background: 'rgba(239,68,68,0.15)',
            borderBottom: '1px solid var(--danger)',
            fontSize: 12,
          }}
        >
          <strong>{strings.connectionErrorPrefix}</strong> {error.message}
        </div>
      )}
      <MapView
        initialTarget={initialTarget}
        locale={effectiveLocale}
        onBackToWidget={hasWidget ? () => setViewMode('auto') : undefined}
      />
      <WidgetOverlay
        tool={{ name: effectiveToolName, result: activeTool.result, a2ui: activeTool.a2ui }}
        app={app}
        locale={effectiveLocale}
        displayMode={hostEnv.displayMode}
        lastArgs={lastArgs}
        onToggleLocale={toggleLocale}
        variant="overlay"
        onToolResultUpdate={(nextName, merged, nextA2ui, nextArgs) => {
          setActiveTool({ name: nextName, result: merged, a2ui: nextA2ui });
          if (nextArgs) setLastArgs(nextArgs);
          dispatchToolEvents(merged, nextArgs);
        }}
        onDismiss={() => setActiveTool((prev) => ({ ...prev, result: null, a2ui: null }))}
      />
    </div>
  );
}
