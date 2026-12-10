import { describe, it, expect } from 'vitest';
import {
  isToolAllowed,
  isBrandedExportAllowed,
  isResourceAllowed,
  isPromptAllowed,
  getTierDisplayInfo,
  TIER_CONFIG,
} from '../src/tiers.js';

describe('Tiering (Smart Freemium)', () => {
  describe('isToolAllowed', () => {
    it('free tier allows all 16 analytical tools on-screen', () => {
      expect(TIER_CONFIG.free.tools).toHaveLength(16);
      expect(isToolAllowed('free', 'search')).toBe(true);
      expect(isToolAllowed('free', 'fetch')).toBe(true);
      expect(isToolAllowed('free', 'analyze_area')).toBe(true);
      expect(isToolAllowed('free', 'assess_property_risk')).toBe(true);
      expect(isToolAllowed('free', 'discover_opportunities')).toBe(true);
      expect(isToolAllowed('free', 'detect_arbitrage_signals')).toBe(true);
      expect(isToolAllowed('free', 'simulate_leveraged_cashflow')).toBe(true);
      expect(isToolAllowed('free', 'forecast_market_trend')).toBe(true);
      expect(isToolAllowed('free', 'check_zoning')).toBe(true);
      expect(isToolAllowed('free', 'open_map_dashboard')).toBe(true);
      expect(isToolAllowed('free', 'generate_area_report')).toBe(true);
      expect(isToolAllowed('free', 'optimize_portfolio')).toBe(true);
      expect(isToolAllowed('free', 'evaluate_store_location')).toBe(true);
      expect(isToolAllowed('free', 'get_real_estate_macro_snapshot')).toBe(true);
      expect(isToolAllowed('free', 'review_purchase_recommendation')).toBe(true);
      expect(isToolAllowed('free', 'compare_prefectures')).toBe(true);
    });

    it('pro tier allows all 16 tools with unlimited monthly calls', () => {
      expect(TIER_CONFIG.pro.tools).toHaveLength(16);
      expect(TIER_CONFIG.pro.monthlyToolCalls).toBe(Infinity);
      expect(TIER_CONFIG.free.monthlyToolCalls).toBe(50);
      expect(isToolAllowed('pro', 'generate_area_report')).toBe(true);
      expect(isToolAllowed('pro', 'optimize_portfolio')).toBe(true);
      expect(isToolAllowed('pro', 'evaluate_store_location')).toBe(true);
      expect(isToolAllowed('pro', 'compare_prefectures')).toBe(true);
      expect(isToolAllowed('pro', 'review_purchase_recommendation')).toBe(true);
      expect(isToolAllowed('pro', 'get_real_estate_macro_snapshot')).toBe(true);
    });

    it('enterprise tier allows everything', () => {
      expect(isToolAllowed('enterprise', 'search')).toBe(true);
      expect(isToolAllowed('enterprise', 'generate_area_report')).toBe(true);
      expect(isToolAllowed('enterprise', 'some_future_tool')).toBe(true);
    });
  });

  describe('isBrandedExportAllowed', () => {
    it('gates downloadable PDF/XLSX/CSV and branded exports to Pro/Enterprise', () => {
      expect(isBrandedExportAllowed('free')).toBe(false);
      expect(isBrandedExportAllowed('pro')).toBe(true);
      expect(isBrandedExportAllowed('enterprise')).toBe(true);
    });
  });

  describe('isResourceAllowed', () => {
    it('free tier allows public and UI resources', () => {
      expect(isResourceAllowed('free', 'realestate://land-price/aichi/名古屋市中区')).toBe(true);
      expect(isResourceAllowed('free', 'ui://japan-real-estate-intel/dashboard')).toBe(true);
    });

    it('pro tier allows UI resources', () => {
      expect(isResourceAllowed('pro', 'ui://japan-real-estate-intel/dashboard')).toBe(true);
    });
  });

  describe('isPromptAllowed', () => {
    it('free tier allows all 6 guided prompts', () => {
      expect(TIER_CONFIG.free.prompts).toHaveLength(6);
      expect(isPromptAllowed('free', 'quick_start_examples')).toBe(true);
      expect(isPromptAllowed('free', 'investment_report')).toBe(true);
      expect(isPromptAllowed('free', 'store_location_evaluation')).toBe(true);
      expect(isPromptAllowed('free', 'prefecture_comparison')).toBe(true);
      expect(isPromptAllowed('free', 'market_trend_forecast')).toBe(true);
      expect(isPromptAllowed('free', 'portfolio_optimization')).toBe(true);
    });

    it('pro tier allows all 6 prompts', () => {
      expect(TIER_CONFIG.pro.prompts).toHaveLength(6);
      expect(isPromptAllowed('pro', 'investment_report')).toBe(true);
      expect(isPromptAllowed('pro', 'store_location_evaluation')).toBe(true);
      expect(isPromptAllowed('pro', 'prefecture_comparison')).toBe(true);
      expect(isPromptAllowed('pro', 'market_trend_forecast')).toBe(true);
      expect(isPromptAllowed('pro', 'portfolio_optimization')).toBe(true);
    });
  });

  describe('getTierDisplayInfo', () => {
    it('returns correct names and prices', () => {
      expect(getTierDisplayInfo('free')).toEqual({ name: 'Free', nameJa: '無料', priceJpy: 0 });
      expect(getTierDisplayInfo('pro')).toEqual({ name: 'Pro', nameJa: 'プロ', priceJpy: 550 });
      expect(getTierDisplayInfo('enterprise')).toEqual({
        name: 'Enterprise',
        nameJa: 'エンタープライズ',
        priceJpy: null,
      });
    });
  });

  describe('TIER_CONFIG consistency', () => {
    it('pro tier includes all free tools', () => {
      for (const tool of TIER_CONFIG.free.tools) {
        expect(TIER_CONFIG.pro.tools).toContain(tool);
      }
    });

    it('enterprise has empty arrays (all-access)', () => {
      expect(TIER_CONFIG.enterprise.tools).toEqual([]);
      expect(TIER_CONFIG.enterprise.resources).toEqual([]);
      expect(TIER_CONFIG.enterprise.prompts).toEqual([]);
    });
  });
});
