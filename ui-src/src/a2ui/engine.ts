import type { WidgetConfig } from '../widgets/types';
import { getWidgetConfig } from '../widgets/registry';
import {
  A2UI_DOMAIN_CATALOG_ID,
  A2UI_VERSION,
  type A2uiBoundValue,
  type A2uiComponent,
  type A2uiServerMessage,
  type A2uiSurfaceState,
} from './types';

const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Safely resolves an RFC 6901 JSON Pointer (`/a/b/c`), relative item path (`score`),
 * or current item marker (`.`) against a dataModel without ever touching prototype chains.
 */
export function resolvePointer(
  rootData: unknown,
  pointer: string,
  itemContext?: unknown,
): unknown {
  if (!pointer) return undefined;
  if (pointer === '.') return itemContext !== undefined ? itemContext : rootData;

  const isAbsolute = pointer.startsWith('/');
  const base = isAbsolute ? rootData : itemContext !== undefined ? itemContext : rootData;
  const trimmed = isAbsolute ? pointer.slice(1) : pointer;
  if (!trimmed) return base;

  const segments = trimmed.split('/').map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
  let cur: unknown = base;
  for (const seg of segments) {
    if (FORBIDDEN_SEGMENTS.has(seg)) return undefined;
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur)) {
      if (seg === 'length') {
        cur = cur.length;
        continue;
      }
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) return undefined;
      cur = cur[idx];
      continue;
    }
    if (typeof cur === 'object') {
      const rec = cur as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(rec, seg)) return undefined;
      cur = rec[seg];
      continue;
    }
    return undefined;
  }
  return cur;
}

export function resolveBoundValue(
  bound: A2uiBoundValue | undefined,
  rootData: unknown,
  itemContext?: unknown,
): unknown {
  if (bound === undefined || bound === null) return undefined;
  if (typeof bound === 'string' || typeof bound === 'number' || typeof bound === 'boolean') {
    return bound;
  }
  if ('literalString' in bound) return bound.literalString;
  if ('literalNumber' in bound) return bound.literalNumber;
  if ('literalBoolean' in bound) return bound.literalBoolean;
  if ('path' in bound) return resolvePointer(rootData, bound.path, itemContext);
  return undefined;
}

/**
 * Safely sets a value at a JSON Pointer inside a shallow-cloned object tree.
 */
export function setPointerImmutable(
  root: Record<string, unknown>,
  pointer: string,
  value: unknown,
): Record<string, unknown> {
  if (!pointer || pointer === '/') {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? { ...(value as Record<string, unknown>) }
      : root;
  }
  const segments = pointer
    .replace(/^\//, '')
    .split('/')
    .map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
  if (segments.some((s) => FORBIDDEN_SEGMENTS.has(s))) return root;

  const clone: Record<string, unknown> = { ...root };
  let cur: Record<string, unknown> = clone;
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i]!;
    const existing = cur[seg];
    const next =
      existing && typeof existing === 'object' && !Array.isArray(existing)
        ? { ...(existing as Record<string, unknown>) }
        : {};
    cur[seg] = next;
    cur = next;
  }
  cur[segments[segments.length - 1]!] = value;
  return clone;
}

/**
 * Applies a sequence of A2UI v0.9 server-to-client messages into an immutable surface state.
 */
export function applyA2uiMessages(messages: A2uiServerMessage[]): A2uiSurfaceState | null {
  let state: A2uiSurfaceState | null = null;
  for (const msg of messages) {
    if ('createSurface' in msg) {
      state = {
        surfaceId: msg.createSurface.surfaceId,
        catalogId: msg.createSurface.catalogId,
        rootId: msg.createSurface.rootId ?? 'root',
        components: new Map<string, A2uiComponent>(),
        dataModel: {},
        deleted: false,
      };
    } else if ('updateComponents' in msg && state && msg.updateComponents.surfaceId === state.surfaceId) {
      for (const comp of msg.updateComponents.components) {
        state.components.set(comp.id, comp);
      }
    } else if ('updateDataModel' in msg && state && msg.updateDataModel.surfaceId === state.surfaceId) {
      const path = msg.updateDataModel.path ?? '/';
      state.dataModel = setPointerImmutable(state.dataModel, path, msg.updateDataModel.value);
    } else if ('deleteSurface' in msg && state && msg.deleteSurface.surfaceId === state.surfaceId) {
      state.deleted = true;
    }
  }
  return state;
}

/**
 * Computes an instant client-side leveraged cashflow preview when a user adjusts
 * LTV or interest rate sliders in the A2UI `simulate_leveraged_cashflow` surface.
 */
export function computeCashflowWhatIf(
  dataModel: Record<string, unknown>,
  overrideLtvPct: number,
  overrideRatePct: number,
): { annualDebtService: number; estDscr: number | null; estCocPct: number | null } | null {
  const kpis = dataModel.summaryKpis as Record<string, unknown> | undefined;
  const assumptions = dataModel.assumptions as Record<string, unknown> | undefined;
  if (!kpis) return null;

  const origEquity = typeof kpis.initialEquity === 'number' ? kpis.initialEquity : 0;
  const origLoan = typeof kpis.loanAmount === 'number' ? kpis.loanAmount : 0;
  const origLtv = typeof kpis.ltvPct === 'number' ? kpis.ltvPct : 70;
  const totalCost =
    origEquity + origLoan > 0
      ? origEquity + origLoan
      : origLtv < 100 && origEquity > 0
        ? origEquity / (1 - origLtv / 100)
        : 0;
  if (totalCost <= 0) return null;

  const year1Noi =
    typeof kpis.year1Noi === 'number'
      ? kpis.year1Noi
      : typeof kpis.year1Dscr === 'number' && typeof kpis.annualDebtServiceYear1 === 'number'
        ? kpis.year1Dscr * kpis.annualDebtServiceYear1
        : typeof kpis.year1CashOnCashPct === 'number' && origEquity > 0
          ? (kpis.year1CashOnCashPct / 100) * origEquity + (typeof kpis.annualDebtServiceYear1 === 'number' ? kpis.annualDebtServiceYear1 : 0)
          : null;
  if (year1Noi === null) return null;

  const termYears = typeof assumptions?.termYears === 'number' && assumptions.termYears > 0 ? assumptions.termYears : 25;
  const loanAmount = totalCost * (overrideLtvPct / 100);
  const equity = Math.max(totalCost - loanAmount, 0);

  let annualDebtService = 0;
  if (loanAmount > 0) {
    // Match server-side annual equal-payment amortization (src/analysis/leveraged_cashflow.ts)
    const annualRate = overrideRatePct / 100;
    if (annualRate <= 0) {
      annualDebtService = loanAmount / termYears;
    } else {
      const factor = Math.pow(1 + annualRate, termYears);
      annualDebtService = loanAmount * ((annualRate * factor) / (factor - 1));
    }
  }

  const estDscr = annualDebtService > 0 ? Math.round((year1Noi / annualDebtService) * 100) / 100 : null;
  const beforeTaxCf = year1Noi - annualDebtService;
  const estCocPct = equity > 0 ? Math.round((beforeTaxCf / equity) * 1000) / 10 : null;

  return {
    annualDebtService: Math.round(annualDebtService),
    estDscr,
    estCocPct,
  };
}

/**
 * Builds valid `simulate_leveraged_cashflow` arguments from the prior tool input
 * and/or structured tool result when the user triggers a live 10-year server
 * recalculation from the What-If sliders.
 */
export function buildCashflowRerunArgs(
  toolResult: Record<string, unknown> | null | undefined,
  lastArgs: Record<string, unknown> | undefined,
  ltvPct: number,
  interestRatePct: number,
): Record<string, unknown> | null {
  if (!Number.isFinite(ltvPct) || !Number.isFinite(interestRatePct)) return null;
  const clampedLtv = Math.min(100, Math.max(0, Math.round(ltvPct * 10) / 10));
  const clampedRate = Math.min(20, Math.max(0, Math.round(interestRatePct * 100) / 100));

  const nextArgs: Record<string, unknown> = lastArgs ? { ...lastArgs } : {};
  const kpis =
    toolResult?.summaryKpis && typeof toolResult.summaryKpis === 'object'
      ? (toolResult.summaryKpis as Record<string, unknown>)
      : undefined;
  const resultAssumptions =
    toolResult?.assumptions && typeof toolResult.assumptions === 'object'
      ? (toolResult.assumptions as Record<string, unknown>)
      : undefined;
  const yearlyRows = Array.isArray(toolResult?.yearlyRows)
    ? (toolResult.yearlyRows as Array<Record<string, unknown>>)
    : [];
  const year1 = yearlyRows[0];

  const prefecture =
    (typeof nextArgs.prefecture === 'string' && nextArgs.prefecture.trim()
      ? nextArgs.prefecture
      : undefined) ??
    (typeof toolResult?.prefecture === 'string' && toolResult.prefecture.trim()
      ? toolResult.prefecture
      : undefined);
  const city =
    (typeof nextArgs.city === 'string' && nextArgs.city.trim() ? nextArgs.city : undefined) ??
    (typeof toolResult?.city === 'string' && toolResult.city.trim() ? toolResult.city : undefined);
  if (!prefecture || !city) return null;
  nextArgs.prefecture = prefecture;
  nextArgs.city = city;

  if (typeof nextArgs.askingPrice !== 'number' || nextArgs.askingPrice <= 0) {
    const origLoan = typeof kpis?.loanAmount === 'number' ? kpis.loanAmount : 0;
    const origLtv = typeof kpis?.ltvPct === 'number' ? kpis.ltvPct : 0;
    const origEquity = typeof kpis?.initialEquity === 'number' ? kpis.initialEquity : 0;
    const inferredPrice =
      origLoan > 0 && origLtv > 0
        ? Math.round(origLoan / (origLtv / 100))
        : origEquity + origLoan > 0
          ? Math.round(origEquity + origLoan)
          : 0;
    if (inferredPrice <= 0) return null;
    nextArgs.askingPrice = inferredPrice;
  }

  if (typeof nextArgs.vacancyRate !== 'number' || nextArgs.vacancyRate < 0 || nextArgs.vacancyRate > 1) {
    const rawVacPct =
      typeof resultAssumptions?.vacancyRate === 'number' ? resultAssumptions.vacancyRate : 5;
    nextArgs.vacancyRate = Math.min(0.95, Math.max(0, rawVacPct > 1 ? rawVacPct / 100 : rawVacPct));
  }

  if (typeof nextArgs.annualRent !== 'number' || nextArgs.annualRent <= 0) {
    const grossRent = typeof year1?.grossRent === 'number' ? year1.grossRent : 0;
    const year1Noi = typeof kpis?.year1Noi === 'number' ? kpis.year1Noi : 0;
    const vac = typeof nextArgs.vacancyRate === 'number' ? nextArgs.vacancyRate : 0.05;
    const inferredRent =
      grossRent > 0
        ? Math.round(grossRent)
        : year1Noi > 0
          ? Math.round(year1Noi / Math.max(0.1, 1 - vac))
          : 0;
    if (inferredRent <= 0) return null;
    nextArgs.annualRent = inferredRent;
  }

  if (nextArgs.operatingExpenseAnnual === undefined && typeof year1?.operatingExpense === 'number') {
    nextArgs.operatingExpenseAnnual = Math.max(0, Math.round(year1.operatingExpense));
  }
  if (nextArgs.propertyTaxAnnual === undefined && typeof year1?.propertyTax === 'number') {
    nextArgs.propertyTaxAnnual = Math.max(0, Math.round(year1.propertyTax));
  }

  const prevLoan =
    nextArgs.loan && typeof nextArgs.loan === 'object'
      ? { ...(nextArgs.loan as Record<string, unknown>) }
      : {};
  // Always clear fixed loanAmount so the server recomputes loan amount from the new ltvPct
  delete prevLoan.loanAmount;
  const nextLoan: Record<string, unknown> = {
    ...prevLoan,
    ltvPct: clampedLtv,
    interestRatePct: clampedRate,
  };
  if (nextLoan.termYears === undefined && typeof resultAssumptions?.termYears === 'number') {
    nextLoan.termYears = Math.max(1, Math.min(50, Math.round(resultAssumptions.termYears)));
  }
  if (nextLoan.paymentType === undefined && typeof resultAssumptions?.paymentType === 'string') {
    nextLoan.paymentType = resultAssumptions.paymentType;
  }
  nextArgs.loan = nextLoan;

  if (nextArgs.assumptions && typeof nextArgs.assumptions === 'object') {
    nextArgs.assumptions = { ...(nextArgs.assumptions as Record<string, unknown>) };
  } else if (resultAssumptions) {
    const restoredAssumptions: Record<string, unknown> = {};
    for (const key of [
      'simulationYears',
      'rentGrowthPct',
      'expenseGrowthPct',
      'depreciationYears',
      'marginalTaxRatePct',
    ] as const) {
      if (typeof resultAssumptions[key] === 'number' && Number.isFinite(resultAssumptions[key])) {
        restoredAssumptions[key] = resultAssumptions[key];
      }
    }
    if (Object.keys(restoredAssumptions).length > 0) {
      nextArgs.assumptions = restoredAssumptions;
    }
  }

  return nextArgs;
}

function dotPathToPointer(dotPath: string): string {
  return '/' + dotPath.split('.').join('/');
}

/**
 * Fallback client-side A2UI v0.9 surface generator used when an MCP host
 * strips `_meta["org.a2ui/ui"]` or invokes the widget via `window.openai.toolOutput`.
 */
export function buildFallbackA2uiMessages(
  toolName: string | undefined,
  data: Record<string, unknown>,
  explicitConfig?: WidgetConfig,
): A2uiServerMessage[] {
  const cfg = explicitConfig ?? getWidgetConfig(toolName);
  const safeName = toolName ?? 'tool';
  const surfaceId = `rei-${safeName}`;

  const components: A2uiComponent[] = [];
  const rootChildren: string[] = ['header_row'];

  const headerChildren = ['header_title'];
  components.push({
    id: 'header_title',
    component: 'Text',
    text: { literalString: `${cfg?.icon ?? '📊'} ${cfg?.title ?? safeName}` },
    textEn: { literalString: `${cfg?.icon ?? '📊'} ${cfg?.titleEn ?? cfg?.title ?? safeName}` },
    usageHint: 'h3',
  });

  if (cfg?.badgePath) {
    headerChildren.push('header_badge');
    components.push({
      id: 'header_badge',
      component: 'Badge',
      text: { path: dotPathToPointer(cfg.badgePath) },
      variant: safeName === 'assess_property_risk' ? 'warning' : 'info',
    });
  }

  components.push({
    id: 'header_row',
    component: 'Row',
    children: headerChildren,
    gap: 'sm',
  });

  if (cfg?.summaryPath) {
    rootChildren.push('summary_text');
    components.push({
      id: 'summary_text',
      component: 'Text',
      text: { path: dotPathToPointer(cfg.summaryPath) },
      usageHint: 'body',
    });
  }

  if (cfg && cfg.kpis.length > 0) {
    const kpiIds: string[] = [];
    cfg.kpis.forEach((kpi, idx) => {
      const id = `kpi_${idx}`;
      kpiIds.push(id);
      components.push({
        id,
        component: 'MetricCard',
        label: { literalString: kpi.label },
        labelEn: { literalString: kpi.labelEn ?? kpi.label },
        value: { path: dotPathToPointer(kpi.path) },
        format: kpi.format,
        tone: kpi.tone,
      });
    });
    rootChildren.push('kpi_grid');
    components.push({
      id: 'kpi_grid',
      component: 'Row',
      columns: 2,
      gap: 'sm',
      children: kpiIds,
    });
  }

  // Add interactive what-if sliders for leveraged cashflow even in fallback mode
  if (safeName === 'simulate_leveraged_cashflow') {
    const kpiIdx = rootChildren.indexOf('kpi_grid');
    if (kpiIdx !== -1) {
      rootChildren.splice(kpiIdx, 1, 'cf_tabs');
      components.push(
        {
          id: 'cf_tabs',
          component: 'Tabs',
          tabs: [
            { id: 'kpis', title: { literalString: '収益KPI' }, titleEn: { literalString: 'KPI Summary' }, child: 'kpi_grid' },
            { id: 'whatif', title: { literalString: '感応度・What-If' }, titleEn: { literalString: 'Sensitivity & What-If' }, child: 'whatif_section' },
          ],
        },
        {
          id: 'whatif_section',
          component: 'Column',
          gap: 'sm',
          children: ['slider_ltv', 'slider_rate'],
        },
        {
          id: 'slider_ltv',
          component: 'Slider',
          label: { literalString: 'LTV シミュレーション' },
          labelEn: { literalString: 'What-If LTV' },
          boundPath: '/summaryKpis/ltvPct',
          min: 0,
          max: 95,
          step: 5,
          unit: '%',
          action: { event: { name: 'update_what_if', context: { field: 'ltvPct' } } },
        },
        {
          id: 'slider_rate',
          component: 'Slider',
          label: { literalString: '金利 シミュレーション' },
          labelEn: { literalString: 'What-If Interest Rate' },
          boundPath: '/assumptions/interestRatePct',
          min: 0.5,
          max: 6.0,
          step: 0.25,
          unit: '%',
          action: { event: { name: 'update_what_if', context: { field: 'interestRatePct' } } },
        },
      );
    } else {
      rootChildren.push('whatif_section');
      components.push(
        {
          id: 'whatif_section',
          component: 'Column',
          gap: 'sm',
          children: ['slider_ltv', 'slider_rate'],
        },
        {
          id: 'slider_ltv',
          component: 'Slider',
          label: { literalString: 'LTV シミュレーション' },
          labelEn: { literalString: 'What-If LTV' },
          boundPath: '/summaryKpis/ltvPct',
          min: 0,
          max: 95,
          step: 5,
          unit: '%',
          action: { event: { name: 'update_what_if', context: { field: 'ltvPct' } } },
        },
        {
          id: 'slider_rate',
          component: 'Slider',
          label: { literalString: '金利 シミュレーション' },
          labelEn: { literalString: 'What-If Interest Rate' },
          boundPath: '/assumptions/interestRatePct',
          min: 0.5,
          max: 6.0,
          step: 0.25,
          unit: '%',
          action: { event: { name: 'update_what_if', context: { field: 'interestRatePct' } } },
        },
      );
    }
  }

  if (cfg?.lists && cfg.lists.length > 0) {
    cfg.lists.forEach((list, idx) => {
      const titleId = `list_title_${idx}`;
      const listId = `list_${idx}`;
      const tplId = `list_tpl_${idx}`;
      rootChildren.push(titleId, listId);
      components.push(
        {
          id: titleId,
          component: 'Text',
          text: { literalString: list.label },
          textEn: { literalString: list.labelEn ?? list.label },
          usageHint: 'caption',
        },
        {
          id: listId,
          component: 'List',
          itemsPath: dotPathToPointer(list.path),
          templateChildId: tplId,
          limit: list.limit,
        },
        {
          id: tplId,
          component: 'Text',
          text: { path: '.' },
          usageHint: 'body',
        },
      );
    });
  }

  const preferredLayer =
    safeName === 'assess_property_risk'
      ? 'flood_risk'
      : safeName === 'forecast_market_trend'
        ? 'population'
        : safeName === 'evaluate_store_location'
          ? 'commercial_facilities'
          : 'land_price';

  rootChildren.push('actions_row');
  components.push(
    {
      id: 'actions_row',
      component: 'Row',
      gap: 'sm',
      wrap: true,
      children: ['btn_open_map', 'btn_follow_up'],
    },
    {
      id: 'btn_open_map',
      component: 'Button',
      label: { literalString: '地図で開く' },
      labelEn: { literalString: 'Open on Map' },
      icon: '🗺️',
      variant: 'primary',
      action: { event: { name: 'open_map', context: { layer: preferredLayer } } },
    },
    {
      id: 'btn_follow_up',
      component: 'Button',
      label: { literalString: 'この結果を深掘り' },
      labelEn: { literalString: 'Ask Follow-up' },
      icon: '💬',
      variant: 'ghost',
      action: {
        event: {
          name: 'follow_up',
          context: {
            promptJa: 'この結果について、投資・実務上のリスクと具体的な次のアクションを深掘りして教えてください。',
            promptEn: 'Please explain the practical investment risks and recommended next steps based on this analysis.',
          },
        },
      },
    },
  );

  components.unshift(
    { id: 'root', component: 'Card', child: 'root_col' },
    { id: 'root_col', component: 'Column', children: rootChildren, gap: 'md' },
  );

  return [
    {
      version: A2UI_VERSION,
      createSurface: {
        surfaceId,
        catalogId: A2UI_DOMAIN_CATALOG_ID,
        rootId: 'root',
        theme: { primaryColor: '#2563eb' },
        sendDataModel: true,
      },
    },
    {
      version: A2UI_VERSION,
      updateComponents: {
        surfaceId,
        components,
      },
    },
    {
      version: A2UI_VERSION,
      updateDataModel: {
        surfaceId,
        path: '/',
        value: data,
      },
    },
  ];
}
