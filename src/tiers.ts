/**
 * Tiering configuration for the MCP server.
 * Maps MCP primitives to Free/Pro/Enterprise tiers.
 */
import { verifyLicenseKey } from './auth/license.js';

export type Tier = 'free' | 'pro' | 'enterprise';

export interface TierConfig {
  tools: string[];
  resources: string[];
  prompts: string[];
  monthlyToolCalls: number;
  mcpAppsEnabled: boolean;
  brandedExport: boolean;
  priorityDataUpdates: boolean;
}

const ALL_TOOLS = [
  'search',
  'fetch',
  'analyze_area',
  'assess_property_risk',
  'discover_opportunities',
  'detect_arbitrage_signals',
  'simulate_leveraged_cashflow',
  'forecast_market_trend',
  'check_zoning',
  'open_map_dashboard',
  'evaluate_store_location',
  'get_real_estate_macro_snapshot',
  'review_purchase_recommendation',
  'compare_prefectures',
  'optimize_portfolio',
  'generate_area_report',
];

const ALL_RESOURCES = [
  'artifact://{id}',
  'realestate://land-price/{prefecture}/{area}',
  'hazard://flood/{prefecture}/{area}',
  'stats://population-trend/{prefecture}/{area}',
  'ui://japan-real-estate-intel/dashboard',
  'a2ui://japan-real-estate-intel/catalog',
  'a2ui://japan-real-estate-intel/surface/{tool}',
];

const ALL_PROMPTS = [
  'quick_start_examples',
  'investment_report',
  'store_location_evaluation',
  'prefecture_comparison',
  'market_trend_forecast',
  'portfolio_optimization',
];

export const TIER_CONFIG: Record<Tier, TierConfig> = {
  free: {
    tools: ALL_TOOLS,
    resources: ALL_RESOURCES,
    prompts: ALL_PROMPTS,
    monthlyToolCalls: 50,
    mcpAppsEnabled: true,
    brandedExport: false,
    priorityDataUpdates: false,
  },
  pro: {
    tools: ALL_TOOLS,
    resources: ALL_RESOURCES,
    prompts: ALL_PROMPTS,
    monthlyToolCalls: Infinity,
    mcpAppsEnabled: true,
    brandedExport: true,
    priorityDataUpdates: true,
  },
  enterprise: {
    tools: [], // all tools
    resources: [], // all resources
    prompts: [], // all prompts
    monthlyToolCalls: Infinity,
    mcpAppsEnabled: true,
    brandedExport: true,
    priorityDataUpdates: true,
  },
};

export function isToolAllowed(tier: Tier, toolName: string): boolean {
  if (tier === 'enterprise') return true;
  return TIER_CONFIG[tier].tools.includes(toolName);
}

export function isBrandedExportAllowed(tier: Tier): boolean {
  return TIER_CONFIG[tier].brandedExport;
}

export function isResourceAllowed(tier: Tier, resourceUri: string): boolean {
  if (tier === 'enterprise') return true;
  const config = TIER_CONFIG[tier];
  return config.resources.some((pattern) => {
    const regex = new RegExp('^' + pattern.replace(/\{[^}]+\}/g, '[^/]+') + '$');
    return regex.test(resourceUri);
  });
}

export function isPromptAllowed(tier: Tier, promptName: string): boolean {
  if (tier === 'enterprise') return true;
  return TIER_CONFIG[tier].prompts.includes(promptName);
}

export function getTierDisplayInfo(tier: Tier): {
  name: string;
  nameJa: string;
  priceJpy: number | null;
} {
  switch (tier) {
    case 'free':
      return { name: 'Free', nameJa: '無料', priceJpy: 0 };
    case 'pro':
      return { name: 'Pro', nameJa: 'プロ', priceJpy: 550 };
    case 'enterprise':
      return { name: 'Enterprise', nameJa: 'エンタープライズ', priceJpy: null };
  }
}

/**
 * Dynamically resolves the active tier by validating the requested tier
 * against the provided license key.
 */
export async function resolveTier(
  requestedTier: Tier,
  licenseKey: string | undefined,
): Promise<{ tier: Tier; errorReason?: string }> {
  if (requestedTier === 'free') {
    return { tier: 'free' };
  }

  const result = await verifyLicenseKey(licenseKey);
  if (result.success) {
    if (result.tier === 'enterprise') {
      return { tier: requestedTier };
    }
    if (result.tier === 'pro' && requestedTier === 'pro') {
      return { tier: 'pro' };
    }
    return {
      tier: 'free',
      errorReason: `ライセンスプラン (${result.tier}) は要求されたプラン (${requestedTier}) と一致しません`,
    };
  }

  return { tier: 'free', errorReason: result.reason ?? '有効なライセンスキーがありません' };
}
