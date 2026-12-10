import { useMemo, useRef, useState } from 'react';
import type { App } from '@modelcontextprotocol/ext-apps';
import type { ActiveTool } from '../app/AppShell';
import {
  canHostCallTool,
  canHostSendMessage,
  canHostToggleFullscreen,
  hostCallTool,
  hostRequestDisplayMode,
  hostSendMessage,
  hostUpdateContext,
  readCurrentDisplayMode,
} from '../bridge/hostAdapter';
import { extractA2uiPayload, mergeToolResult } from '../bridge/toolResult';
import { A2uiSurfaceRenderer } from '../a2ui/A2uiSurfaceRenderer';
import { buildCashflowRerunArgs, buildFallbackA2uiMessages } from '../a2ui/engine';
import type { A2uiToolResultMeta, A2uiUserAction } from '../a2ui/types';
import { getUiStrings, type UiLocale } from '../utils/i18n';
import { getWidgetConfig } from './registry';
import { AutoWidget } from './AutoWidget';
import { exportWidgetCsv, exportWidgetPng } from './export';
import './widgets.css';

type ExportStatus = 'idle' | 'busy' | 'error';

export function WidgetOverlay({
  tool,
  app,
  locale = 'ja',
  displayMode,
  lastArgs,
  onToggleLocale,
  variant = 'overlay',
  onOpenMap,
  onToolResultUpdate,
  onDismiss,
}: {
  tool: ActiveTool;
  app: App | null | undefined;
  locale?: UiLocale;
  displayMode?: 'inline' | 'fullscreen' | 'pip';
  lastArgs?: Record<string, unknown>;
  onToggleLocale?: () => void;
  variant?: 'inline' | 'overlay';
  onOpenMap?: (target?: { prefecture?: string; area?: string; layer?: string }) => void;
  onToolResultUpdate?: (
    toolName: string,
    merged: Record<string, unknown>,
    a2uiMeta?: A2uiToolResultMeta | null,
    nextArgs?: Record<string, unknown>,
  ) => void;
  onDismiss: () => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [exportStatus, setExportStatus] = useState<ExportStatus>('idle');
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [choiceResetToken, setChoiceResetToken] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const config = getWidgetConfig(tool.name);
  const strings = getUiStrings(locale);

  const a2uiMessages = useMemo(() => {
    if (!tool.result || tool.result.__isError === true) return null;
    if (tool.a2ui?.messages && tool.a2ui.messages.length > 0) {
      return tool.a2ui.messages;
    }
    return buildFallbackA2uiMessages(tool.name, tool.result, config);
  }, [tool.name, tool.result, tool.a2ui, config]);

  if (!tool.result) return null;

  const isError = tool.result.__isError === true;
  if (!config && !isError && !tool.a2ui) return null;

  const effectiveConfig = config ?? {
    toolName: tool.name ?? 'tool',
    title: tool.name ?? (locale === 'en' ? 'Result' : '実行結果'),
    titleEn: tool.name ?? 'Result',
    icon: '📊',
    kpis: [],
  };
  const localizedTitle =
    locale === 'en' ? (effectiveConfig.titleEn ?? effectiveConfig.title) : effectiveConfig.title;

  const canMessage = canHostSendMessage(app);
  const canCallServerTool = canHostCallTool(app);
  const canFullscreen = canHostToggleFullscreen(app);
  const currentDisplayMode = readCurrentDisplayMode(app, displayMode);

  async function handleExport(kind: 'csv' | 'png') {
    if (exportStatus === 'busy' || !tool.result) return;
    setExportStatus('busy');
    try {
      if (kind === 'csv') {
        await exportWidgetCsv(app, effectiveConfig, tool.result, locale);
      } else if (cardRef.current) {
        const computedSurface = getComputedStyle(document.documentElement)
          .getPropertyValue('--surface')
          .trim();
        const isLight = document.documentElement.dataset.theme === 'light';
        const fallbackBg = isLight ? '#ffffff' : '#171d2b';
        await exportWidgetPng(
          app,
          cardRef.current,
          effectiveConfig.toolName,
          computedSurface || fallbackBg,
        );
      }
      setExportStatus('idle');
    } catch {
      setExportStatus('error');
      setTimeout(() => setExportStatus('idle'), 2000);
    }
  }

  async function handleToggleFullscreen() {
    const nextMode = currentDisplayMode === 'fullscreen' ? 'inline' : 'fullscreen';
    await hostRequestDisplayMode(app, nextMode);
  }

  async function handleA2uiAction(action: A2uiUserAction) {
    const { name, context } = action.userAction;
    if (name === 'open_map') {
      const targetLayer = typeof context?.layer === 'string' ? context.layer : undefined;
      void hostUpdateContext(app, {
        activeView: 'map',
        sourceTool: tool.name,
        layer: targetLayer,
      });
      onOpenMap?.({ layer: targetLayer });
      return;
    }

    if (name === 'follow_up') {
      const prompt =
        locale === 'en'
          ? String(
              context?.promptEn ??
                `Please explain the practical investment risks and concrete next steps for this ${localizedTitle} result.`,
            )
          : String(
              context?.promptJa ??
                `「${typeof tool.result?.summary === 'string' ? tool.result.summary : effectiveConfig.title}」について、投資・実務上のリスクと具体的な次のアクションを深掘りして教えてください。`,
            );
      await hostSendMessage(app, prompt);
      return;
    }

    if (name === 'update_what_if') {
      void hostUpdateContext(app, {
        sourceTool: tool.name,
        whatIfAdjustment: context ?? {},
      });
      return;
    }

    if (name === 'rerun_cashflow') {
      const ltvPct = typeof context?.ltvPct === 'number' ? context.ltvPct : Number(context?.ltvPct);
      const interestRatePct =
        typeof context?.interestRatePct === 'number'
          ? context.interestRatePct
          : Number(context?.interestRatePct);
      const nextArgs = buildCashflowRerunArgs(
        tool.result,
        tool.name === 'simulate_leveraged_cashflow' ? lastArgs : undefined,
        ltvPct,
        interestRatePct,
      );

      if (canCallServerTool && nextArgs) {
        setBusyAction(true);
        setActionError(null);
        setActionNotice(null);
        try {
          const rawRes = await hostCallTool(app, 'simulate_leveraged_cashflow', nextArgs);
          if (!rawRes || typeof rawRes !== 'object') {
            setActionError(strings.actionFailedFallback);
            return;
          }
          const merged = mergeToolResult(rawRes as Parameters<typeof mergeToolResult>[0]);
          if (!merged || merged.__isError === true) {
            setActionError(
              typeof merged?.errorMessage === 'string' && merged.errorMessage.trim()
                ? merged.errorMessage
                : strings.actionFailedFallback,
            );
            return;
          }
          const nextA2ui = extractA2uiPayload(rawRes);
          onToolResultUpdate?.('simulate_leveraged_cashflow', merged, nextA2ui, nextArgs);
          const nextKpis =
            merged.summaryKpis && typeof merged.summaryKpis === 'object'
              ? (merged.summaryKpis as Record<string, unknown>)
              : undefined;
          void hostUpdateContext(app, {
            sourceTool: 'simulate_leveraged_cashflow',
            recalculatedLoan: { ltvPct, interestRatePct },
            tenYearIrrPct: nextKpis?.tenYearIrrPct ?? null,
            year1Dscr: nextKpis?.year1Dscr ?? null,
          });
          setActionNotice(
            strings.whatIfRecalculated
              .replace('{ltv}', String(ltvPct))
              .replace('{rate}', String(interestRatePct)),
          );
        } catch {
          setActionError(strings.actionFailedFallback);
        } finally {
          setBusyAction(false);
        }
      } else if (canMessage) {
        setActionError(null);
        setActionNotice(null);
        const prompt =
          locale === 'en'
            ? `Re-run simulate_leveraged_cashflow with LTV ${ltvPct}% and annual interest rate ${interestRatePct}% while keeping the other property assumptions.`
            : `先ほどの物件前提のまま、LTV ${ltvPct}%・金利 ${interestRatePct}% に変更して simulate_leveraged_cashflow を再計算してください。`;
        const sent = await hostSendMessage(app, prompt);
        if (!sent) {
          setActionError(strings.actionFailedFallback);
        }
      } else {
        setActionError(strings.actionFailedFallback);
      }
      return;
    }

    if (name === 'call_tool' && typeof context?.toolName === 'string') {
      const targetTool = context.toolName;
      const basePref =
        (tool.result?.prefecture as string | undefined) ??
        (tool.result?.prefKey as string | undefined) ??
        (typeof lastArgs?.prefecture === 'string' ? lastArgs.prefecture : undefined);
      const baseArea =
        (tool.result?.area as string | undefined) ??
        (tool.result?.city as string | undefined) ??
        (typeof lastArgs?.area === 'string' ? lastArgs.area : undefined) ??
        (typeof lastArgs?.city === 'string' ? lastArgs.city : undefined);

      // Preserve prior tool inputs (e.g. neighborhood, propertyType) when re-invoking the same tool
      const nextArgs: Record<string, unknown> =
        targetTool === tool.name && lastArgs ? { ...lastArgs } : {};
      if (basePref && !nextArgs.prefecture) nextArgs.prefecture = basePref;
      if (targetTool === 'analyze_area' && baseArea && !nextArgs.area) nextArgs.area = baseArea;
      else if (targetTool === 'assess_property_risk' && baseArea && !nextArgs.address) {
        nextArgs.address = baseArea;
      } else if (targetTool !== 'analyze_area' && targetTool !== 'assess_property_risk' && baseArea && !nextArgs.city) {
        nextArgs.city = baseArea;
      }

      if (typeof context.paramKey === 'string' && context.value !== undefined) {
        nextArgs[context.paramKey] = context.value;
      }

      if (canCallServerTool) {
        setBusyAction(true);
        setActionError(null);
        setActionNotice(null);
        try {
          const rawRes = await hostCallTool(app, targetTool, nextArgs);
          if (!rawRes || typeof rawRes !== 'object') {
            setChoiceResetToken((n) => n + 1);
            setActionError(strings.actionFailedFallback);
            return;
          }
          const merged = mergeToolResult(rawRes as Parameters<typeof mergeToolResult>[0]);
          if (!merged || merged.__isError === true) {
            setChoiceResetToken((n) => n + 1);
            setActionError(
              typeof merged?.errorMessage === 'string' && merged.errorMessage.trim()
                ? merged.errorMessage
                : strings.actionFailedFallback,
            );
            return;
          }
          const nextA2ui = extractA2uiPayload(rawRes);
          onToolResultUpdate?.(targetTool, merged, nextA2ui, nextArgs);
          void hostUpdateContext(app, {
            sourceTool: targetTool,
            appliedArgs: nextArgs,
          });
        } catch {
          setChoiceResetToken((n) => n + 1);
          setActionError(strings.actionFailedFallback);
        } finally {
          setBusyAction(false);
        }
      } else if (canMessage) {
        const prompt =
          locale === 'en'
            ? `Run ${targetTool} with ${JSON.stringify(nextArgs)}.`
            : `${targetTool} を条件 ${JSON.stringify(nextArgs)} で再実行してください。`;
        const sent = await hostSendMessage(app, prompt);
        if (!sent) {
          setChoiceResetToken((n) => n + 1);
          setActionError(strings.actionFailedFallback);
        }
      } else {
        setChoiceResetToken((n) => n + 1);
      }
    }
  }

  const rootClass =
    variant === 'inline'
      ? 'rei-widget-inline'
      : `rei-widget-overlay${collapsed ? ' collapsed' : ''}`;

  return (
    <div className={rootClass} role="region" aria-label={localizedTitle}>
      <div className="rei-widget-overlay-controls">
        {!isError && (
          <span className="a2ui-protocol-tag" title="Rendered via A2UI v0.9 declarative surface">
            {strings.a2uiBadgeLabel}
          </span>
        )}
        {!isError && (
          <>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              disabled={exportStatus === 'busy'}
              title={strings.downloadCsvTitle}
              aria-label={strings.downloadCsvTitle}
            >
              {exportStatus === 'error' ? '⚠️' : strings.downloadCsvLabel}
            </button>
            <button
              type="button"
              onClick={() => handleExport('png')}
              disabled={exportStatus === 'busy'}
              title={strings.downloadPngTitle}
              aria-label={strings.downloadPngTitle}
            >
              {strings.downloadPngLabel}
            </button>
          </>
        )}
        {onToggleLocale && (
          <button
            type="button"
            onClick={onToggleLocale}
            title={strings.switchLangTitle}
            aria-label={strings.switchLangTitle}
          >
            🌐 {strings.switchLangLabel}
          </button>
        )}
        {canFullscreen && (
          <button
            type="button"
            onClick={handleToggleFullscreen}
            title={
              currentDisplayMode === 'fullscreen' ? strings.fullscreenExit : strings.fullscreenEnter
            }
            aria-label={
              currentDisplayMode === 'fullscreen' ? strings.fullscreenExit : strings.fullscreenEnter
            }
          >
            {currentDisplayMode === 'fullscreen' ? strings.fullscreenExit : strings.fullscreenEnter}
          </button>
        )}
        {variant === 'overlay' && (
          <>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              title={collapsed ? strings.expand : strings.collapse}
              aria-label={collapsed ? strings.expand : strings.collapse}
              aria-expanded={!collapsed}
            >
              {collapsed ? '▲' : '▼'}
            </button>
            <button
              type="button"
              onClick={onDismiss}
              title={strings.close}
              aria-label={strings.close}
            >
              ✕
            </button>
          </>
        )}
      </div>

      {actionError && (
        <div className="a2ui-action-alert" role="alert">
          <span>⚠️ {actionError}</span>
          <button
            type="button"
            className="a2ui-action-alert-dismiss"
            onClick={() => setActionError(null)}
            aria-label={strings.dismissNotice}
            title={strings.dismissNotice}
          >
            ✕
          </button>
        </div>
      )}

      {actionNotice && !actionError && (
        <div className="a2ui-action-success" role="status" aria-live="polite">
          <span>✓ {actionNotice}</span>
          <button
            type="button"
            className="a2ui-action-alert-dismiss"
            onClick={() => setActionNotice(null)}
            aria-label={strings.dismissNotice}
            title={strings.dismissNotice}
          >
            ✕
          </button>
        </div>
      )}

      {(!collapsed || variant === 'inline') && (
        <div ref={cardRef}>
          {isError || !a2uiMessages ? (
            <AutoWidget config={effectiveConfig} data={tool.result} locale={locale} />
          ) : (
            <A2uiSurfaceRenderer
              messages={a2uiMessages}
              locale={locale}
              onUserAction={handleA2uiAction}
              showActionButtons={variant === 'inline' && (Boolean(onOpenMap) || canMessage)}
              canSendMessage={canMessage}
              canInvokeActions={canCallServerTool || canMessage}
              busyAction={busyAction}
              resetToken={choiceResetToken}
            />
          )}
        </div>
      )}
    </div>
  );
}
