import type { WidgetConfig } from './types';
import { analyzeAreaWidget } from './configs/analyzeArea';
import { propertyRiskWidget } from './configs/propertyRisk';
import { storeLocationWidget } from './configs/storeLocation';
import { discoverOpportunitiesWidget } from './configs/discoverOpportunities';
import { macroSnapshotWidget } from './configs/macroSnapshot';
import { arbitrageSignalsWidget } from './configs/arbitrageSignals';
import { purchaseReviewWidget } from './configs/purchaseReview';
import { leveragedCashflowWidget } from './configs/leveragedCashflow';
import { comparePrefecturesWidget } from './configs/comparePrefectures';
import { forecastMarketTrendWidget } from './configs/forecastMarketTrend';
import { portfolioAllocationWidget } from './configs/portfolioAllocation';
import { checkZoningWidget } from './configs/checkZoning';

const WIDGETS: WidgetConfig[] = [
  analyzeAreaWidget,
  propertyRiskWidget,
  storeLocationWidget,
  discoverOpportunitiesWidget,
  macroSnapshotWidget,
  arbitrageSignalsWidget,
  purchaseReviewWidget,
  leveragedCashflowWidget,
  comparePrefecturesWidget,
  forecastMarketTrendWidget,
  portfolioAllocationWidget,
  checkZoningWidget,
];

const REGISTRY: Map<string, WidgetConfig> = new Map(WIDGETS.map((w) => [w.toolName, w]));

export function getWidgetConfig(toolName: string | undefined): WidgetConfig | undefined {
  if (!toolName) return undefined;
  return REGISTRY.get(toolName);
}
