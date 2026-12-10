import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { formatValue, type FieldFormat } from '../widgets/types';
import { toneClass } from '../widgets/AutoWidget';
import { getUiStrings, type UiLocale } from '../utils/i18n';
import {
  applyA2uiMessages,
  computeCashflowWhatIf,
  resolveBoundValue,
  resolvePointer,
} from './engine';
import {
  A2UI_VERSION,
  type A2uiBoundValue,
  type A2uiServerMessage,
  type A2uiUserAction,
} from './types';
import './a2ui.css';

interface A2uiSurfaceRendererProps {
  messages: A2uiServerMessage[];
  locale: UiLocale;
  onUserAction?: (action: A2uiUserAction) => void;
  showActionButtons?: boolean;
  canSendMessage?: boolean;
  canInvokeActions?: boolean;
  busyAction?: boolean;
  resetToken?: number;
}

function formatLocalizedValue(
  value: unknown,
  format: FieldFormat | undefined,
  locale: UiLocale,
): string {
  if (value === null || value === undefined) return '—';
  const numLocale = locale === 'en' ? 'en-US' : 'ja-JP';
  if (format === 'number' && typeof value === 'number') {
    return value.toLocaleString(numLocale);
  }
  if (format === 'currency-jpy' && typeof value === 'number') {
    return `¥${Math.round(value).toLocaleString(numLocale)}`;
  }
  return formatValue(value, format);
}

function formatGenericItem(item: unknown): string {
  if (item === null || item === undefined) return '—';
  if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') {
    return String(item);
  }
  if (typeof item === 'object') {
    const rec = item as Record<string, unknown>;
    if ('label' in rec && 'score' in rec) {
      return `${String(rec.label)}: ${String(rec.score)} (${String(rec.rawValue ?? '')})`;
    }
    if ('city' in rec && 'score' in rec) {
      return `${String(rec.title ?? rec.city)} — ${String(rec.score)}`;
    }
    if ('city' in rec && 'signal' in rec) {
      return `${String(rec.city)} [${String(rec.signal)}] ${String(rec.interpretation ?? '')}`;
    }
    if ('name' in rec && 'currentYield' in rec) {
      return `${String(rec.name)} — ${String(rec.currentYield)}% / ${String(rec.actionRecommendation ?? '')}`;
    }
    if ('prefecture' in rec && 'score' in rec) {
      return `${String(rec.rank ?? '')}: ${String(rec.prefecture)} (${String(rec.score)})`;
    }
    if ('year' in rec && 'estimatedPopulation' in rec) {
      return `${String(rec.year)}: ${Number(rec.estimatedPopulation).toLocaleString()} (${String(rec.agingRate ?? '—')}%)`;
    }
    if ('district' in rec && 'zone_type' in rec) {
      return `${String(rec.city ?? '')} ${String(rec.district)}: ${String(rec.zone_type)} (${String(rec.coverage_ratio ?? '—')}%/${String(rec.floor_area_ratio ?? '—')}%)`;
    }
    return JSON.stringify(rec);
  }
  return String(item);
}

export function A2uiSurfaceRenderer({
  messages,
  locale,
  onUserAction,
  showActionButtons = true,
  canSendMessage = true,
  canInvokeActions = true,
  busyAction = false,
  resetToken = 0,
}: A2uiSurfaceRendererProps) {
  const strings = getUiStrings(locale);
  const instanceId = useId();
  const [activeTabs, setActiveTabs] = useState<Record<string, string>>({});
  const [sliderOverrides, setSliderOverrides] = useState<Record<string, number>>({});
  const [choiceOverrides, setChoiceOverrides] = useState<Record<string, string>>({});
  const dialogRefs = useRef<Record<string, HTMLDialogElement | null>>({});
  const dialogPointerOutsideRef = useRef<Record<string, boolean>>({});

  const surface = useMemo(() => applyA2uiMessages(messages), [messages]);

  // Reset transient local slider/choice overrides when a fresh A2UI surface arrives
  useEffect(() => {
    setSliderOverrides({});
    setChoiceOverrides({});
    setActiveTabs({});
  }, [messages]);

  // Revert optimistic ChoicePicker overrides when host tool re-invocation fails
  useEffect(() => {
    if (resetToken > 0) {
      setChoiceOverrides({});
    }
  }, [resetToken]);

  if (!surface || surface.deleted) return null;

  const { surfaceId, components, dataModel } = surface;

  function emitAction(
    sourceComponentId: string,
    name: string,
    context?: Record<string, unknown>,
  ) {
    if (!onUserAction) return;
    onUserAction({
      version: A2UI_VERSION,
      userAction: {
        name,
        surfaceId,
        sourceComponentId,
        timestamp: new Date().toISOString(),
        context,
      },
    });
  }

  function pickBound(
    ja: A2uiBoundValue | undefined,
    en: A2uiBoundValue | undefined,
    itemCtx?: unknown,
  ): unknown {
    const selected = locale === 'en' && en ? en : ja;
    return resolveBoundValue(selected, dataModel, itemCtx);
  }

  const baseLtv = resolvePointer(dataModel, '/summaryKpis/ltvPct');
  const baseRate = resolvePointer(dataModel, '/assumptions/interestRatePct');
  const effectiveLtv =
    sliderOverrides['/summaryKpis/ltvPct'] ?? (typeof baseLtv === 'number' ? baseLtv : 70);
  const effectiveRate =
    sliderOverrides['/assumptions/interestRatePct'] ?? (typeof baseRate === 'number' ? baseRate : 2.0);
  const hasWhatIfOverride =
    '/summaryKpis/ltvPct' in sliderOverrides || '/assumptions/interestRatePct' in sliderOverrides;
  const whatIfPreview = hasWhatIfOverride
    ? computeCashflowWhatIf(dataModel, effectiveLtv, effectiveRate)
    : null;

  function renderWhatIfPreviewBox() {
    if (!whatIfPreview) return null;
    return (
      <div className="a2ui-whatif-box" role="status" aria-live="polite">
        <div className="a2ui-whatif-header">
          <span>{strings.whatIfHeader}</span>
          <button
            type="button"
            className="a2ui-whatif-reset"
            onClick={() => setSliderOverrides({})}
          >
            {strings.whatIfReset}
          </button>
        </div>
        <div className="a2ui-whatif-metrics">
          <div>
            <span>{strings.whatIfDebtService}</span>
            <strong>
              {formatLocalizedValue(whatIfPreview.annualDebtService, 'currency-jpy', locale)}
            </strong>
          </div>
          <div>
            <span>{strings.whatIfDscr}</span>
            <strong>{whatIfPreview.estDscr !== null ? `${whatIfPreview.estDscr}x` : '—'}</strong>
          </div>
          <div>
            <span>{strings.whatIfCoc}</span>
            <strong>
              {whatIfPreview.estCocPct !== null ? `${whatIfPreview.estCocPct}%` : '—'}
            </strong>
          </div>
        </div>
        {canInvokeActions && (
          <div className="a2ui-whatif-footer">
            <span className="a2ui-whatif-params">
              LTV {effectiveLtv}% / {strings.whatIfRateLabel} {effectiveRate}%
            </span>
            <button
              type="button"
              className="rei-widget-action-btn a2ui-btn primary a2ui-whatif-rerun"
              disabled={busyAction}
              onClick={() =>
                emitAction('whatif_rerun_btn', 'rerun_cashflow', {
                  ltvPct: effectiveLtv,
                  interestRatePct: effectiveRate,
                })
              }
            >
              <span aria-hidden="true">↻ </span>
              {busyAction ? strings.whatIfUpdating : strings.whatIfRerun}
            </button>
          </div>
        )}
      </div>
    );
  }

  function isPointerOutsideDialog(e: PointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement): boolean {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  }

  function renderNode(
    id: string,
    itemCtx?: unknown,
    depth = 0,
    visited?: Set<string>,
  ): ReactNode {
    if (depth > 16) return null;
    const comp = components.get(id);
    if (!comp) return null;
    const seen = visited ? new Set(visited) : new Set<string>();
    if (seen.has(id)) return null;
    seen.add(id);

    const key = itemCtx !== undefined ? `${id}-${depth}` : id;

    switch (comp.component) {
      case 'Card': {
        const kids = comp.child
          ? [comp.child]
          : Array.isArray(comp.children)
            ? comp.children
            : [];
        return (
          <article
            key={key}
            className="rei-widget a2ui-card"
            data-a2ui-surface={surfaceId}
            data-a2ui-version={A2UI_VERSION}
          >
            {kids.map((cid) => renderNode(cid, itemCtx, depth + 1, seen))}
          </article>
        );
      }

      case 'Column': {
        const gapClass = comp.gap ? `a2ui-gap-${comp.gap}` : 'a2ui-gap-sm';
        const isStandaloneWhatIf = id === 'whatif_section' && !components.has('cf_tabs');
        return (
          <div key={key} className={`a2ui-col ${gapClass}`}>
            {(comp.children ?? []).map((cid) => renderNode(cid, itemCtx, depth + 1, seen))}
            {isStandaloneWhatIf && renderWhatIfPreviewBox()}
          </div>
        );
      }

      case 'Row': {
        if (id === 'actions_row' && !showActionButtons) return null;
        if (id === 'header_row') {
          return (
            <header key={key} className="rei-widget-header a2ui-header">
              {(comp.children ?? []).map((cid) => renderNode(cid, itemCtx, depth + 1, seen))}
            </header>
          );
        }
        if (id === 'actions_row') {
          const visibleBtns = (comp.children ?? []).filter((cid) => {
            const btn = components.get(cid);
            if (!btn) return false;
            if (btn.action?.event.name === 'follow_up' && !canSendMessage) return false;
            if (btn.action?.event.name === 'call_tool' && !canInvokeActions) return false;
            return true;
          });
          if (visibleBtns.length === 0) return null;
          return (
            <footer key={key} className="rei-widget-actions a2ui-actions">
              {visibleBtns.map((cid) => renderNode(cid, itemCtx, depth + 1, seen))}
            </footer>
          );
        }
        if (comp.columns && comp.columns >= 2) {
          return (
            <div
              key={key}
              className={`rei-widget-kpis a2ui-grid a2ui-cols-${comp.columns}`}
            >
              {(comp.children ?? []).map((cid) => renderNode(cid, itemCtx, depth + 1, seen))}
            </div>
          );
        }
        const gapClass = comp.gap ? `a2ui-gap-${comp.gap}` : 'a2ui-gap-sm';
        return (
          <div key={key} className={`a2ui-row ${gapClass}${comp.wrap ? ' a2ui-wrap' : ''}`}>
            {(comp.children ?? []).map((cid) => renderNode(cid, itemCtx, depth + 1, seen))}
          </div>
        );
      }

      case 'Text': {
        const raw = pickBound(comp.text, comp.textEn, itemCtx);
        if (raw === undefined || raw === null || raw === '') return null;
        const textStr =
          typeof raw === 'object' ? formatGenericItem(raw) : String(raw);
        switch (comp.usageHint) {
          case 'h1':
          case 'h2':
            return (
              <h2 key={key} className="a2ui-heading">
                {textStr}
              </h2>
            );
          case 'h3':
            return (
              <h3 key={key} className="a2ui-heading">
                {textStr}
              </h3>
            );
          case 'h4':
          case 'h5':
            return (
              <h4 key={key} className="a2ui-subheading">
                {textStr}
              </h4>
            );
          case 'caption':
            return (
              <span key={key} className="rei-widget-list-label a2ui-caption">
                {textStr}
              </span>
            );
          default:
            return (
              <p key={key} className="rei-widget-summary a2ui-body">
                {textStr}
              </p>
            );
        }
      }

      case 'Badge': {
        const raw = pickBound(comp.text, comp.textEn, itemCtx);
        if (raw === undefined || raw === null || raw === '') return null;
        const variant = comp.variant ?? 'info';
        return (
          <span key={key} className={`rei-widget-badge a2ui-badge a2ui-badge--${variant}`}>
            {String(raw)}
          </span>
        );
      }

      case 'Divider':
        return <hr key={key} className="a2ui-divider" />;

      case 'MetricCard': {
        const label = String(pickBound(comp.label, comp.labelEn, itemCtx) ?? '');
        const val = resolveBoundValue(comp.value, dataModel, itemCtx);
        if (comp.hideIfMissing && (val === undefined || val === null)) return null;
        const sub = comp.subtitle
          ? resolveBoundValue(comp.subtitle, dataModel, itemCtx)
          : undefined;
        const tone = toneClass(comp.tone, val, comp.format);
        return (
          <div key={key} className="rei-widget-kpi a2ui-metric">
            <span className="rei-widget-kpi-label">{label}</span>
            <span className={`rei-widget-kpi-value ${tone}`}>
              {formatLocalizedValue(val, comp.format, locale)}
            </span>
            {sub !== undefined && sub !== null && (
              <span className="a2ui-metric-sub">{String(sub)}</span>
            )}
          </div>
        );
      }

      case 'ScoreBar': {
        const label = String(pickBound(comp.label, comp.labelEn, itemCtx) ?? '');
        const rawVal = resolveBoundValue(comp.value, dataModel, itemCtx);
        const num = typeof rawVal === 'number' && Number.isFinite(rawVal) ? Math.max(0, Math.min(100, rawVal)) : 0;
        const sub = comp.subtitle
          ? resolveBoundValue(comp.subtitle, dataModel, itemCtx)
          : undefined;
        const tone = toneClass(comp.tone ?? 'good-high', num, 'score');
        return (
          <div key={key} className="a2ui-scorebar">
            <div className="a2ui-scorebar-head">
              <span className="a2ui-scorebar-label">{label}</span>
              <span className={`a2ui-scorebar-val ${tone}`}>
                {num.toFixed(0)}/100
                {sub !== undefined && sub !== null && String(sub) ? ` · ${String(sub)}` : ''}
              </span>
            </div>
            <meter
              className={`a2ui-meter ${tone}`}
              min={0}
              max={100}
              low={40}
              high={70}
              optimum={comp.tone === 'good-low' ? 15 : 85}
              value={num}
              aria-label={`${label}: ${num.toFixed(0)} / 100`}
            />
          </div>
        );
      }

      case 'List': {
        if (comp.itemsPath && comp.templateChildId) {
          const rawItems = resolvePointer(dataModel, comp.itemsPath, itemCtx);
          const arr = Array.isArray(rawItems) ? rawItems : [];
          if (arr.length === 0) {
            const emptyMsg = pickBound(comp.emptyText, comp.emptyTextEn, itemCtx);
            return emptyMsg ? (
              <p key={key} className="a2ui-empty">
                {String(emptyMsg)}
              </p>
            ) : null;
          }
          const sliced = comp.limit ? arr.slice(0, comp.limit) : arr;
          const tpl = components.get(comp.templateChildId);
          if (tpl?.component === 'ScoreBar') {
            return (
              <div key={key} className="a2ui-score-list">
                {sliced.map((item, i) => (
                  <div key={i}>{renderNode(comp.templateChildId!, item, depth + 1, seen)}</div>
                ))}
              </div>
            );
          }
          return (
            <div key={key} className="rei-widget-list a2ui-list">
              <ul>
                {sliced.map((item, i) => (
                  <li key={i}>{renderNode(comp.templateChildId!, item, depth + 1, seen)}</li>
                ))}
              </ul>
            </div>
          );
        }
        return (
          <div key={key} className="rei-widget-list a2ui-list">
            <ul>
              {(comp.children ?? []).map((cid, i) => (
                <li key={i}>{renderNode(cid, itemCtx, depth + 1, seen)}</li>
              ))}
            </ul>
          </div>
        );
      }

      case 'DataTable': {
        const rawRows = comp.itemsPath ? resolvePointer(dataModel, comp.itemsPath, itemCtx) : [];
        const rows = Array.isArray(rawRows) ? rawRows : [];
        if (rows.length === 0 || !comp.columnsDef || comp.columnsDef.length === 0) return null;
        const sliced = comp.limit ? rows.slice(0, comp.limit) : rows;
        const cap = String(pickBound(comp.caption, comp.captionEn, itemCtx) ?? '');
        return (
          <div
            key={key}
            className="a2ui-table-scroll"
            role="region"
            aria-label={cap || 'Data table'}
            tabIndex={0}
          >
            <table className="a2ui-table">
              {cap && <caption>{cap}</caption>}
              <thead>
                <tr>
                  {comp.columnsDef.map((col) => (
                    <th
                      key={col.key}
                      scope="col"
                      className={col.align === 'right' ? 'a2ui-num' : undefined}
                    >
                      {locale === 'en' && col.labelEn ? col.labelEn : col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sliced.map((row, idx) => {
                  const rec = row && typeof row === 'object' ? (row as Record<string, unknown>) : {};
                  return (
                    <tr key={idx}>
                      {comp.columnsDef!.map((col) => (
                        <td
                          key={col.key}
                          className={col.align === 'right' ? 'a2ui-num' : undefined}
                        >
                          {formatLocalizedValue(rec[col.key], col.format, locale)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      }

      case 'Tabs': {
        const tabs = comp.tabs ?? [];
        if (tabs.length === 0) return null;
        const currentTabId = activeTabs[comp.id] ?? tabs[0]!.id;

        const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
          let nextIdx: number | null = null;
          if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
          else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
          else if (e.key === 'Home') nextIdx = 0;
          else if (e.key === 'End') nextIdx = tabs.length - 1;
          if (nextIdx !== null) {
            e.preventDefault();
            const targetTab = tabs[nextIdx]!;
            setActiveTabs((prev) => ({ ...prev, [comp.id]: targetTab.id }));
            const btnEl = document.getElementById(`${instanceId}-tab-${comp.id}-${targetTab.id}`);
            btnEl?.focus();
          }
        };

        return (
          <div key={key} className="a2ui-tabs">
            <div
              className="a2ui-tablist"
              role="tablist"
              aria-label={locale === 'en' ? 'Analysis views' : '分析ビュー切替'}
            >
              {tabs.map((tab, idx) => {
                const isSelected = tab.id === currentTabId;
                const tabDomId = `${instanceId}-tab-${comp.id}-${tab.id}`;
                const title = String(pickBound(tab.title, tab.titleEn, itemCtx) ?? tab.id);
                return (
                  <button
                    key={tab.id}
                    id={tabDomId}
                    type="button"
                    role="tab"
                    className="a2ui-tab"
                    aria-selected={isSelected}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => setActiveTabs((prev) => ({ ...prev, [comp.id]: tab.id }))}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  >
                    {title}
                  </button>
                );
              })}
            </div>
            {tabs.map((tab) => {
              const isSelected = tab.id === currentTabId;
              const tabDomId = `${instanceId}-tab-${comp.id}-${tab.id}`;
              return (
                <div
                  key={tab.id}
                  role="tabpanel"
                  aria-labelledby={tabDomId}
                  hidden={!isSelected}
                  className="a2ui-tabpanel"
                >
                  {isSelected && (
                    <div className="a2ui-tabpanel-inner">
                      {renderNode(tab.child, itemCtx, depth + 1, seen)}
                      {tab.id === 'whatif' && renderWhatIfPreviewBox()}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      }

      case 'Slider': {
        const path = comp.boundPath ?? '';
        const label = String(pickBound(comp.label, comp.labelEn, itemCtx) ?? path);
        const boundVal = path ? resolvePointer(dataModel, path, itemCtx) : undefined;
        const min = comp.min ?? 0;
        const max = comp.max ?? 100;
        const step = comp.step ?? 1;
        const currentVal =
          path && path in sliderOverrides
            ? sliderOverrides[path]!
            : typeof boundVal === 'number' && Number.isFinite(boundVal)
              ? boundVal
              : min;
        const inputId = `${instanceId}-slider-${comp.id}`;
        return (
          <div key={key} className="a2ui-slider">
            <div className="a2ui-slider-head">
              <label htmlFor={inputId}>{label}</label>
              <output htmlFor={inputId} className="a2ui-slider-val">
                {currentVal}
                {comp.unit ?? ''}
              </output>
            </div>
            <input
              id={inputId}
              type="range"
              min={min}
              max={max}
              step={step}
              value={currentVal}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (path) {
                  setSliderOverrides((prev) => ({ ...prev, [path]: next }));
                }
                if (comp.action) {
                  emitAction(comp.id, comp.action.event.name, {
                    ...(comp.action.event.context ?? {}),
                    path,
                    value: next,
                  });
                }
              }}
            />
          </div>
        );
      }

      case 'ChoicePicker': {
        const options = comp.options ?? [];
        if (options.length === 0) return null;
        const label = String(pickBound(comp.label, comp.labelEn, itemCtx) ?? '');
        const boundVal = comp.boundPath
          ? resolvePointer(dataModel, comp.boundPath, itemCtx)
          : undefined;
        const currentVal =
          choiceOverrides[comp.id] ?? (typeof boundVal === 'string' ? boundVal : options[0]!.value);
        const requiresHostAction = comp.action?.event.name === 'call_tool';
        const isDisabled = busyAction || (requiresHostAction && !canInvokeActions);
        return (
          <div key={key} className="a2ui-choice-picker" role="group" aria-label={label || 'Options'}>
            {label && <span className="a2ui-choice-label">{label}</span>}
            <div className="a2ui-choice-buttons">
              {options.map((opt) => {
                const selected = opt.value === currentVal;
                const optLabel = String(pickBound(opt.label, opt.labelEn, itemCtx) ?? opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    className={`a2ui-choice-btn${selected ? ' active' : ''}`}
                    aria-pressed={selected}
                    disabled={isDisabled}
                    onClick={() => {
                      if (selected || isDisabled) return;
                      if (!requiresHostAction || canInvokeActions) {
                        setChoiceOverrides((prev) => ({ ...prev, [comp.id]: opt.value }));
                      }
                      if (comp.action) {
                        emitAction(comp.id, comp.action.event.name, {
                          ...(comp.action.event.context ?? {}),
                          value: opt.value,
                        });
                      }
                    }}
                  >
                    {optLabel}
                  </button>
                );
              })}
            </div>
          </div>
        );
      }

      case 'Button': {
        const label = String(pickBound(comp.label, comp.labelEn, itemCtx) ?? '');
        const variantClass =
          comp.variant === 'primary'
            ? 'primary'
            : comp.variant === 'secondary'
              ? 'secondary'
              : 'ghost';
        return (
          <button
            key={key}
            type="button"
            className={`rei-widget-action-btn a2ui-btn ${variantClass}`}
            disabled={busyAction}
            onClick={() => {
              if (comp.action) {
                emitAction(comp.id, comp.action.event.name, comp.action.event.context);
              }
            }}
          >
            {comp.icon && <span aria-hidden="true">{comp.icon} </span>}
            {busyAction && comp.action?.event.name === 'call_tool' ? strings.whatIfUpdating : label}
          </button>
        );
      }

      case 'Modal': {
        const modalLabel = String(pickBound(comp.label, comp.labelEn, itemCtx) ?? 'Details');
        const triggerComp = comp.trigger ? components.get(comp.trigger) : undefined;
        const triggerText = triggerComp
          ? String(pickBound(triggerComp.label, triggerComp.labelEn, itemCtx) ?? modalLabel)
          : modalLabel;
        const triggerIcon = triggerComp?.icon;
        const triggerVariant = triggerComp?.variant ?? 'ghost';
        const openModal = () => {
          const dlg = dialogRefs.current[comp.id];
          if (dlg && !dlg.open) dlg.showModal();
        };
        const supportsClosedBy =
          typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;
        return (
          <div key={key} className="a2ui-modal-wrap">
            <button
              type="button"
              className={`rei-widget-action-btn a2ui-btn ${triggerVariant}`}
              data-a2ui-modal-trigger={comp.id}
              onClick={openModal}
            >
              {triggerIcon && <span aria-hidden="true">{triggerIcon} </span>}
              {triggerText}
            </button>
            <dialog
              ref={(el) => {
                dialogRefs.current[comp.id] = el;
              }}
              className="a2ui-dialog"
              aria-label={modalLabel}
              {...({ closedby: 'any' } as Record<string, string>)}
              onPointerDown={(e) => {
                if (supportsClosedBy) return;
                const dlg = dialogRefs.current[comp.id];
                if (dlg) {
                  dialogPointerOutsideRef.current[comp.id] = isPointerOutsideDialog(e, dlg);
                }
              }}
              onPointerUp={(e) => {
                if (supportsClosedBy) return;
                const dlg = dialogRefs.current[comp.id];
                if (
                  dlg &&
                  dialogPointerOutsideRef.current[comp.id] &&
                  isPointerOutsideDialog(e, dlg)
                ) {
                  dlg.close();
                }
                dialogPointerOutsideRef.current[comp.id] = false;
              }}
            >
              <div className="a2ui-dialog-body">
                {comp.content && renderNode(comp.content, itemCtx, depth + 1, seen)}
                <form method="dialog" className="a2ui-dialog-footer">
                  <button
                    type="submit"
                    className="rei-widget-action-btn a2ui-btn secondary"
                    autoFocus
                  >
                    {strings.close}
                  </button>
                </form>
              </div>
            </dialog>
          </div>
        );
      }
    }
  }

  return <>{renderNode(surface.rootId)}</>;
}
