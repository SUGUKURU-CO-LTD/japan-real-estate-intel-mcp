import {
  A2UI_DOMAIN_CATALOG_ID,
  A2UI_MIME_TYPE,
  A2UI_VERSION,
  type A2uiComponent,
  type A2uiServerMessage,
  type A2uiToolResultMeta,
} from './types.js';

export const A2UI_SUPPORTED_TOOLS = [
  'analyze_area',
  'assess_property_risk',
  'evaluate_store_location',
  'discover_opportunities',
  'get_real_estate_macro_snapshot',
  'detect_arbitrage_signals',
  'review_purchase_recommendation',
  'simulate_leveraged_cashflow',
  'compare_prefectures',
  'forecast_market_trend',
  'optimize_portfolio',
  'check_zoning',
  'open_map_dashboard',
] as const;

export type A2uiSupportedTool = (typeof A2UI_SUPPORTED_TOOLS)[number];

export function isA2uiSupportedTool(name: string): name is A2uiSupportedTool {
  return (A2UI_SUPPORTED_TOOLS as readonly string[]).includes(name);
}

interface SurfaceSpec {
  rootId: string;
  components: A2uiComponent[];
}

function lit(s: string) {
  return { literalString: s };
}

function ptr(p: string) {
  return { path: p };
}

function buildHeader(
  icon: string,
  titleJa: string,
  titleEn: string,
  badgePath?: string,
  badgeVariant: 'info' | 'warning' | 'neutral' = 'info',
): A2uiComponent[] {
  const rowChildren = ['header_title'];
  const comps: A2uiComponent[] = [
    {
      id: 'header_title',
      component: 'Text',
      text: lit(`${icon} ${titleJa}`),
      textEn: lit(`${icon} ${titleEn}`),
      usageHint: 'h3',
    },
  ];
  if (badgePath) {
    rowChildren.push('header_badge');
    comps.push({
      id: 'header_badge',
      component: 'Badge',
      text: ptr(badgePath),
      variant: badgeVariant,
    });
  }
  comps.unshift({
    id: 'header_row',
    component: 'Row',
    children: rowChildren,
    gap: 'sm',
  });
  return comps;
}

function buildAnalyzeAreaSpec(): SurfaceSpec {
  const components: A2uiComponent[] = [
    {
      id: 'root',
      component: 'Card',
      child: 'root_col',
    },
    {
      id: 'root_col',
      component: 'Column',
      children: ['header_row', 'summary_text', 'focus_picker', 'main_tabs', 'actions_row'],
      gap: 'md',
    },
    ...buildHeader('🏆', 'エリア総合分析', 'Area Intelligence', '/tier', 'info'),
    {
      id: 'summary_text',
      component: 'Text',
      text: ptr('/summary'),
      usageHint: 'body',
    },
    {
      id: 'focus_picker',
      component: 'ChoicePicker',
      label: lit('分析視点'),
      labelEn: lit('Scoring Focus'),
      boundPath: '/focus',
      options: [
        { value: 'balanced', label: lit('バランス'), labelEn: lit('Balanced') },
        { value: 'investment', label: lit('投資重視'), labelEn: lit('Investment') },
        { value: 'family', label: lit('ファミリー'), labelEn: lit('Family') },
        { value: 'corporate', label: lit('法人・商業'), labelEn: lit('Corporate') },
      ],
      action: {
        event: {
          name: 'call_tool',
          context: { toolName: 'analyze_area', paramKey: 'focus' },
        },
      },
    },
    {
      id: 'main_tabs',
      component: 'Tabs',
      tabs: [
        { id: 'overview', title: lit('KPI・5軸'), titleEn: lit('KPIs & Axes'), child: 'tab_overview' },
        { id: 'insights', title: lit('インサイト・通勤'), titleEn: lit('Insights & Transit'), child: 'tab_insights' },
      ],
    },
    {
      id: 'tab_overview',
      component: 'Column',
      children: ['kpi_grid', 'axes_title', 'axes_list'],
      gap: 'sm',
    },
    {
      id: 'kpi_grid',
      component: 'Row',
      columns: 2,
      gap: 'sm',
      children: ['kpi_composite', 'kpi_investment', 'kpi_risk', 'kpi_price', 'kpi_change', 'kpi_vacancy'],
    },
    {
      id: 'kpi_composite',
      component: 'MetricCard',
      label: lit('総合スコア'),
      labelEn: lit('Composite Score'),
      value: ptr('/compositeScore'),
      format: 'score',
      tone: 'good-high',
    },
    {
      id: 'kpi_investment',
      component: 'MetricCard',
      label: lit('投資スコア'),
      labelEn: lit('Investment Score'),
      value: ptr('/investmentScore'),
      format: 'score',
      tone: 'good-high',
    },
    {
      id: 'kpi_risk',
      component: 'MetricCard',
      label: lit('災害リスク'),
      labelEn: lit('Hazard Risk'),
      value: ptr('/riskScore'),
      format: 'score',
      tone: 'good-low',
    },
    {
      id: 'kpi_price',
      component: 'MetricCard',
      label: lit('平均地価(㎡)'),
      labelEn: lit('Land Price (/sqm)'),
      value: ptr('/landPricePerSqm'),
      format: 'currency-jpy',
    },
    {
      id: 'kpi_change',
      component: 'MetricCard',
      label: lit('地価変化率'),
      labelEn: lit('Price YoY'),
      value: ptr('/priceChangeRate'),
      format: 'percent',
      tone: 'good-high',
    },
    {
      id: 'kpi_vacancy',
      component: 'MetricCard',
      label: lit('空き家率'),
      labelEn: lit('Vacancy Rate'),
      value: ptr('/vacancyRate'),
      format: 'percent',
      tone: 'good-low',
    },
    {
      id: 'axes_title',
      component: 'Text',
      text: lit('5軸評価'),
      textEn: lit('5-Axis Breakdown'),
      usageHint: 'caption',
    },
    {
      id: 'axes_list',
      component: 'List',
      itemsPath: '/axes',
      templateChildId: 'axis_bar_tpl',
      limit: 5,
    },
    {
      id: 'axis_bar_tpl',
      component: 'ScoreBar',
      label: ptr('label'),
      value: ptr('score'),
      subtitle: ptr('rawValue'),
      tone: 'good-high',
    },
    {
      id: 'tab_insights',
      component: 'Column',
      children: ['insights_title', 'insights_list', 'commute_table'],
      gap: 'sm',
    },
    {
      id: 'insights_title',
      component: 'Text',
      text: lit('主要インサイト'),
      textEn: lit('Key Insights'),
      usageHint: 'caption',
    },
    {
      id: 'insights_list',
      component: 'List',
      itemsPath: '/keyInsights',
      templateChildId: 'insight_text_tpl',
      limit: 5,
    },
    {
      id: 'insight_text_tpl',
      component: 'Text',
      text: ptr('.'),
      usageHint: 'body',
    },
    {
      id: 'commute_table',
      component: 'DataTable',
      caption: lit('主要ハブへの通勤アクセス'),
      captionEn: lit('Commute Access to Major Hubs'),
      itemsPath: '/commuteDestinations',
      limit: 4,
      columnsDef: [
        { key: 'name', label: '駅', labelEn: 'Hub' },
        { key: 'estimatedTimeMin', label: '所要(分)', labelEn: 'Min', format: 'number', align: 'right' },
        { key: 'distanceKm', label: '距離(km)', labelEn: 'km', format: 'number', align: 'right' },
      ],
    },
    {
      id: 'actions_row',
      component: 'Row',
      gap: 'sm',
      wrap: true,
      children: ['btn_open_map', 'btn_check_risk', 'btn_follow_up', 'methodology_modal'],
    },
    {
      id: 'methodology_modal',
      component: 'Modal',
      label: lit('算出根拠・出典'),
      labelEn: lit('Methodology & Sources'),
      trigger: 'btn_methodology',
      content: 'methodology_body',
    },
    {
      id: 'btn_methodology',
      component: 'Button',
      label: lit('出典'),
      labelEn: lit('Sources'),
      icon: 'ℹ️',
      variant: 'ghost',
    },
    {
      id: 'methodology_body',
      component: 'Column',
      gap: 'sm',
      children: ['methodology_heading', 'methodology_attribution', 'methodology_disclaimer'],
    },
    {
      id: 'methodology_heading',
      component: 'Text',
      text: lit('算出根拠・データ出典'),
      textEn: lit('Methodology & Data Attribution'),
      usageHint: 'h2',
    },
    {
      id: 'methodology_attribution',
      component: 'Text',
      text: ptr('/attribution'),
      usageHint: 'body',
    },
    {
      id: 'methodology_disclaimer',
      component: 'Text',
      text: lit('本分析は公的統計に基づく参考推計であり、投資・法務・税務助言ではありません。'),
      textEn: lit('Informational estimate derived from Japanese public statistics; not investment, legal, or tax advice.'),
      usageHint: 'caption',
    },
    {
      id: 'btn_open_map',
      component: 'Button',
      label: lit('地図で開く'),
      labelEn: lit('Open on Map'),
      icon: '🗺️',
      variant: 'primary',
      action: { event: { name: 'open_map', context: { layer: 'land_price' } } },
    },
    {
      id: 'btn_check_risk',
      component: 'Button',
      label: lit('災害リスク詳細'),
      labelEn: lit('Inspect Hazards'),
      icon: '🛡️',
      variant: 'secondary',
      action: { event: { name: 'call_tool', context: { toolName: 'assess_property_risk' } } },
    },
    {
      id: 'btn_follow_up',
      component: 'Button',
      label: lit('この結果を深掘り'),
      labelEn: lit('Ask Follow-up'),
      icon: '💬',
      variant: 'ghost',
      action: {
        event: {
          name: 'follow_up',
          context: {
            promptJa: 'このエリア分析結果について、投資・実務上のリスクと具体的な次のアクションを深掘りして教えてください。',
            promptEn: 'Please provide a deeper investment risk assessment and concrete next actions based on this area analysis.',
          },
        },
      },
    },
  ];
  return { rootId: 'root', components };
}

function buildLeveragedCashflowSpec(): SurfaceSpec {
  const components: A2uiComponent[] = [
    { id: 'root', component: 'Card', child: 'root_col' },
    {
      id: 'root_col',
      component: 'Column',
      children: ['header_row', 'summary_text', 'cf_tabs', 'actions_row'],
      gap: 'md',
    },
    ...buildHeader('💰', 'レバレッジキャッシュフロー分析', 'Leveraged Cashflow Simulation'),
    { id: 'summary_text', component: 'Text', text: ptr('/summary'), usageHint: 'body' },
    {
      id: 'cf_tabs',
      component: 'Tabs',
      tabs: [
        { id: 'kpis', title: lit('収益KPI'), titleEn: lit('KPI Summary'), child: 'tab_kpis' },
        { id: 'whatif', title: lit('感応度・What-If'), titleEn: lit('Sensitivity & What-If'), child: 'tab_whatif' },
      ],
    },
    {
      id: 'tab_kpis',
      component: 'Column',
      children: ['kpi_grid', 'flags_title', 'flags_list'],
      gap: 'sm',
    },
    {
      id: 'kpi_grid',
      component: 'Row',
      columns: 2,
      gap: 'sm',
      children: ['kpi_equity', 'kpi_ltv', 'kpi_dscr', 'kpi_coc', 'kpi_irr', 'kpi_em'],
    },
    {
      id: 'kpi_equity',
      component: 'MetricCard',
      label: lit('自己資金'),
      labelEn: lit('Initial Equity'),
      value: ptr('/summaryKpis/initialEquity'),
      format: 'currency-jpy',
    },
    {
      id: 'kpi_ltv',
      component: 'MetricCard',
      label: lit('LTV'),
      labelEn: lit('LTV'),
      value: ptr('/summaryKpis/ltvPct'),
      format: 'percent',
    },
    {
      id: 'kpi_dscr',
      component: 'MetricCard',
      label: lit('1年目DSCR'),
      labelEn: lit('Year-1 DSCR'),
      value: ptr('/summaryKpis/year1Dscr'),
      format: 'number',
      tone: 'good-high',
    },
    {
      id: 'kpi_coc',
      component: 'MetricCard',
      label: lit('1年目CoC利回り'),
      labelEn: lit('Year-1 CoC'),
      value: ptr('/summaryKpis/year1CashOnCashPct'),
      format: 'percent',
      tone: 'good-high',
    },
    {
      id: 'kpi_irr',
      component: 'MetricCard',
      label: lit('10年IRR'),
      labelEn: lit('10Y IRR'),
      value: ptr('/summaryKpis/tenYearIrrPct'),
      format: 'percent',
      tone: 'good-high',
    },
    {
      id: 'kpi_em',
      component: 'MetricCard',
      label: lit('エクイティ倍率'),
      labelEn: lit('Equity Multiple'),
      value: ptr('/summaryKpis/equityMultiple'),
      format: 'number',
      tone: 'good-high',
    },
    {
      id: 'flags_title',
      component: 'Text',
      text: lit('注意点・推奨'),
      textEn: lit('Red Flags & Recommendations'),
      usageHint: 'caption',
    },
    {
      id: 'flags_list',
      component: 'List',
      itemsPath: '/redFlags',
      templateChildId: 'flag_text_tpl',
      limit: 4,
      emptyText: lit('重大なレッドフラグは検出されていません。'),
      emptyTextEn: lit('No critical red flags detected.'),
    },
    { id: 'flag_text_tpl', component: 'Text', text: ptr('.'), usageHint: 'body' },
    {
      id: 'tab_whatif',
      component: 'Column',
      children: ['slider_ltv', 'slider_rate', 'sensitivity_table'],
      gap: 'sm',
    },
    {
      id: 'slider_ltv',
      component: 'Slider',
      label: lit('LTV シミュレーション'),
      labelEn: lit('What-If LTV'),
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
      label: lit('金利 シミュレーション'),
      labelEn: lit('What-If Interest Rate'),
      boundPath: '/assumptions/interestRatePct',
      min: 0.5,
      max: 6.0,
      step: 0.25,
      unit: '%',
      action: { event: { name: 'update_what_if', context: { field: 'interestRatePct' } } },
    },
    {
      id: 'sensitivity_table',
      component: 'DataTable',
      caption: lit('金利・空室率 感応度分析'),
      captionEn: lit('Rate & Vacancy Sensitivity Matrix'),
      itemsPath: '/sensitivity',
      limit: 6,
      columnsDef: [
        { key: 'label', label: 'シナリオ', labelEn: 'Scenario' },
        { key: 'tenYearIrrPct', label: '10年IRR', labelEn: '10Y IRR', format: 'percent', align: 'right' },
        { key: 'minDscr', label: '最低DSCR', labelEn: 'Min DSCR', format: 'number', align: 'right' },
      ],
    },
    {
      id: 'actions_row',
      component: 'Row',
      gap: 'sm',
      wrap: true,
      children: ['btn_open_map', 'btn_follow_up', 'methodology_modal'],
    },
    {
      id: 'methodology_modal',
      component: 'Modal',
      label: lit('前提・出典'),
      labelEn: lit('Assumptions & Sources'),
      trigger: 'btn_methodology',
      content: 'methodology_body',
    },
    {
      id: 'btn_methodology',
      component: 'Button',
      label: lit('出典・注記'),
      labelEn: lit('Sources'),
      icon: 'ℹ️',
      variant: 'ghost',
    },
    {
      id: 'methodology_body',
      component: 'Column',
      gap: 'sm',
      children: ['methodology_heading', 'methodology_attribution', 'methodology_disclaimer'],
    },
    {
      id: 'methodology_heading',
      component: 'Text',
      text: lit('試算前提・データ出典'),
      textEn: lit('Model Assumptions & Attribution'),
      usageHint: 'h2',
    },
    {
      id: 'methodology_attribution',
      component: 'Text',
      text: ptr('/attribution'),
      usageHint: 'body',
    },
    {
      id: 'methodology_disclaimer',
      component: 'Text',
      text: lit('リアルタイムWhat-Ifは年次元利均等返済・税前キャッシュフローの概算です。投資判断の際は専門家にご相談ください。'),
      textEn: lit('Live What-If estimates annual equal-payment debt service and pre-tax CoC. Informational only; not financial advice.'),
      usageHint: 'caption',
    },
    {
      id: 'btn_open_map',
      component: 'Button',
      label: lit('地図で開く'),
      labelEn: lit('Open on Map'),
      icon: '🗺️',
      variant: 'primary',
      action: { event: { name: 'open_map', context: { layer: 'land_price' } } },
    },
    {
      id: 'btn_follow_up',
      component: 'Button',
      label: lit('この結果を深掘り'),
      labelEn: lit('Ask Follow-up'),
      icon: '💬',
      variant: 'ghost',
      action: {
        event: {
          name: 'follow_up',
          context: {
            promptJa: 'このキャッシュフロー試算について、金利上昇・空室ストレス時の耐性と融資条件の改善案を提案してください。',
            promptEn: 'Evaluate rate/vacancy stress resilience for this cashflow projection and suggest financing optimizations.',
          },
        },
      },
    },
  ];
  return { rootId: 'root', components };
}

function buildPropertyRiskSpec(): SurfaceSpec {
  const components: A2uiComponent[] = [
    { id: 'root', component: 'Card', child: 'root_col' },
    {
      id: 'root_col',
      component: 'Column',
      children: ['header_row', 'summary_text', 'kpi_grid', 'recs_title', 'recs_list', 'actions_row'],
      gap: 'md',
    },
    ...buildHeader('🛡️', '災害リスク評価', 'Property Hazard Risk', '/floodRisk/level', 'warning'),
    { id: 'summary_text', component: 'Text', text: ptr('/floodRisk/description'), usageHint: 'body' },
    {
      id: 'kpi_grid',
      component: 'Row',
      columns: 2,
      gap: 'sm',
      children: ['kpi_risk', 'kpi_prob', 'kpi_impact'],
    },
    {
      id: 'kpi_risk',
      component: 'MetricCard',
      label: lit('総合リスクスコア'),
      labelEn: lit('Overall Risk Score'),
      value: ptr('/overallRiskScore'),
      format: 'score',
      tone: 'good-low',
    },
    {
      id: 'kpi_prob',
      component: 'MetricCard',
      label: lit('浸水発生確率'),
      labelEn: lit('Flood Probability'),
      value: ptr('/floodRisk/probability'),
      format: 'number',
    },
    {
      id: 'kpi_impact',
      component: 'MetricCard',
      label: lit('価格影響率'),
      labelEn: lit('Price Impact'),
      value: ptr('/adjustedPriceImpact'),
      format: 'percent',
    },
    {
      id: 'recs_title',
      component: 'Text',
      text: lit('推奨対策'),
      textEn: lit('Recommended Mitigations'),
      usageHint: 'caption',
    },
    {
      id: 'recs_list',
      component: 'List',
      itemsPath: '/recommendations',
      templateChildId: 'rec_text_tpl',
      limit: 5,
    },
    { id: 'rec_text_tpl', component: 'Text', text: ptr('.'), usageHint: 'body' },
    {
      id: 'actions_row',
      component: 'Row',
      gap: 'sm',
      wrap: true,
      children: ['btn_open_map', 'btn_follow_up', 'methodology_modal'],
    },
    {
      id: 'methodology_modal',
      component: 'Modal',
      label: lit('前提・出典'),
      labelEn: lit('Assumptions & Sources'),
      trigger: 'btn_methodology',
      content: 'methodology_body',
    },
    {
      id: 'btn_methodology',
      component: 'Button',
      label: lit('出典・注記'),
      labelEn: lit('Sources'),
      icon: 'ℹ️',
      variant: 'ghost',
    },
    {
      id: 'methodology_body',
      component: 'Column',
      gap: 'sm',
      children: ['methodology_heading', 'methodology_attribution', 'methodology_disclaimer'],
    },
    {
      id: 'methodology_heading',
      component: 'Text',
      text: lit('災害リスク評価の出典・注記'),
      textEn: lit('Hazard Risk Data Sources & Notice'),
      usageHint: 'h2',
    },
    {
      id: 'methodology_attribution',
      component: 'Text',
      text: ptr('/attribution'),
      usageHint: 'body',
    },
    {
      id: 'methodology_disclaimer',
      component: 'Text',
      text: lit('自治体ハザードマップ・重要事項説明書と併せて最終確認してください。'),
      textEn: lit('Always confirm against official municipal hazard maps and statutory disclosures.'),
      usageHint: 'caption',
    },
    {
      id: 'btn_open_map',
      component: 'Button',
      label: lit('地図で開く'),
      labelEn: lit('Open on Map'),
      icon: '🗺️',
      variant: 'primary',
      action: { event: { name: 'open_map', context: { layer: 'flood_risk' } } },
    },
    {
      id: 'btn_follow_up',
      component: 'Button',
      label: lit('この結果を深掘り'),
      labelEn: lit('Ask Follow-up'),
      icon: '💬',
      variant: 'ghost',
      action: {
        event: {
          name: 'follow_up',
          context: {
            promptJa: 'この災害リスク評価に基づき、水害保険・構造選定・価格交渉の注意点を整理してください。',
            promptEn: 'Based on this hazard assessment, summarize flood insurance, structural, and price-negotiation points.',
          },
        },
      },
    },
  ];
  return { rootId: 'root', components };
}

function buildGenericWidgetSpec(toolName: A2uiSupportedTool): SurfaceSpec {
  switch (toolName) {
    case 'analyze_area':
      return buildAnalyzeAreaSpec();
    case 'simulate_leveraged_cashflow':
      return buildLeveragedCashflowSpec();
    case 'assess_property_risk':
      return buildPropertyRiskSpec();
    case 'review_purchase_recommendation':
      return {
        rootId: 'root',
        components: [
          { id: 'root', component: 'Card', child: 'root_col' },
          {
            id: 'root_col',
            component: 'Column',
            children: ['header_row', 'pr_tabs', 'actions_row'],
            gap: 'md',
          },
          ...buildHeader('⚖️', '購入判断レビュー', 'Purchase Review', '/decisionLabel', 'info'),
          {
            id: 'pr_tabs',
            component: 'Tabs',
            tabs: [
              { id: 'scores', title: lit('5軸スコア'), titleEn: lit('5-Axis Scores'), child: 'tab_scores' },
              { id: 'flags', title: lit('リスク・交渉'), titleEn: lit('Flags & Clauses'), child: 'tab_flags' },
            ],
          },
          {
            id: 'tab_scores',
            component: 'Column',
            gap: 'sm',
            children: ['kpi_grid'],
          },
          {
            id: 'kpi_grid',
            component: 'Row',
            columns: 2,
            gap: 'sm',
            children: ['kpi_overall', 'kpi_price', 'kpi_yield', 'kpi_risk', 'kpi_gross', 'kpi_payback'],
          },
          { id: 'kpi_overall', component: 'MetricCard', label: lit('総合スコア'), labelEn: lit('Overall Score'), value: ptr('/overallScore'), format: 'score', tone: 'good-high' },
          { id: 'kpi_price', component: 'MetricCard', label: lit('価格スコア'), labelEn: lit('Price Score'), value: ptr('/priceScore'), format: 'score', tone: 'good-high' },
          { id: 'kpi_yield', component: 'MetricCard', label: lit('利回りスコア'), labelEn: lit('Yield Score'), value: ptr('/yieldScore'), format: 'score', tone: 'good-high' },
          { id: 'kpi_risk', component: 'MetricCard', label: lit('リスクスコア'), labelEn: lit('Safety Score'), value: ptr('/riskScore'), format: 'score', tone: 'good-high' },
          { id: 'kpi_gross', component: 'MetricCard', label: lit('表面利回り'), labelEn: lit('Gross Yield'), value: ptr('/keyNumbers/grossYield'), format: 'percent' },
          { id: 'kpi_payback', component: 'MetricCard', label: lit('回収年数'), labelEn: lit('Payback (yr)'), value: ptr('/keyNumbers/paybackYears'), format: 'number' },
          {
            id: 'tab_flags',
            component: 'Column',
            gap: 'sm',
            children: ['rf_title', 'rf_list', 'neg_title', 'neg_list'],
          },
          { id: 'rf_title', component: 'Text', text: lit('レッドフラグ'), textEn: lit('Red Flags'), usageHint: 'caption' },
          { id: 'rf_list', component: 'List', itemsPath: '/redFlags', templateChildId: 'rf_item', limit: 5 },
          { id: 'rf_item', component: 'Text', text: ptr('.'), usageHint: 'body' },
          { id: 'neg_title', component: 'Text', text: lit('交渉ポイント'), textEn: lit('Negotiation Points'), usageHint: 'caption' },
          { id: 'neg_list', component: 'List', itemsPath: '/negotiationPoints', templateChildId: 'neg_item', limit: 5 },
          { id: 'neg_item', component: 'Text', text: ptr('.'), usageHint: 'body' },
          { id: 'actions_row', component: 'Row', gap: 'sm', wrap: true, children: ['btn_open_map', 'btn_follow_up'] },
          { id: 'btn_open_map', component: 'Button', label: lit('地図で開く'), labelEn: lit('Open on Map'), icon: '🗺️', variant: 'primary', action: { event: { name: 'open_map', context: { layer: 'land_price' } } } },
          { id: 'btn_follow_up', component: 'Button', label: lit('この結果を深掘り'), labelEn: lit('Ask Follow-up'), icon: '💬', variant: 'ghost', action: { event: { name: 'follow_up', context: { promptJa: '購入判断レビューの交渉ポイントと推奨契約特約を優先度順に整理してください。', promptEn: 'Prioritize the negotiation points and recommended contract clauses from this purchase review.' } } } },
        ],
      };

    case 'discover_opportunities':
      return {
        rootId: 'root',
        components: [
          { id: 'root', component: 'Card', child: 'root_col' },
          { id: 'root_col', component: 'Column', children: ['header_row', 'summary_text', 'kpi_grid', 'cards_table', 'actions_row'], gap: 'md' },
          ...buildHeader('🎯', '投資機会レーダー', 'Opportunity Radar'),
          { id: 'summary_text', component: 'Text', text: ptr('/summary'), usageHint: 'body' },
          { id: 'kpi_grid', component: 'Row', columns: 2, gap: 'sm', children: ['kpi_count', 'kpi_scanned'] },
          { id: 'kpi_count', component: 'MetricCard', label: lit('検出候補数'), labelEn: lit('Matches'), value: ptr('/cards/length'), format: 'number' },
          { id: 'kpi_scanned', component: 'MetricCard', label: lit('調査都市数'), labelEn: lit('Cities Scanned'), value: ptr('/dataCoverage/citiesScanned'), format: 'number' },
          {
            id: 'cards_table',
            component: 'DataTable',
            caption: lit('候補エリアランキング'),
            captionEn: lit('Top Ranked Areas'),
            itemsPath: '/cards',
            limit: 6,
            columnsDef: [
              { key: 'city', label: '市区町村', labelEn: 'City' },
              { key: 'score', label: 'スコア', labelEn: 'Score', format: 'score', align: 'right' },
              { key: 'signalType', label: 'シグナル', labelEn: 'Signal' },
            ],
          },
          { id: 'actions_row', component: 'Row', gap: 'sm', wrap: true, children: ['btn_open_map', 'btn_follow_up'] },
          { id: 'btn_open_map', component: 'Button', label: lit('地図で開く'), labelEn: lit('Open on Map'), icon: '🗺️', variant: 'primary', action: { event: { name: 'open_map', context: { layer: 'land_price' } } } },
          { id: 'btn_follow_up', component: 'Button', label: lit('この結果を深掘り'), labelEn: lit('Ask Follow-up'), icon: '💬', variant: 'ghost', action: { event: { name: 'follow_up', context: { promptJa: '上位候補エリアの中から最も投資効率の高い1エリアを選び、深掘り分析してください。', promptEn: 'Pick the top-ranked area and perform a deep investment comparison.' } } } },
        ],
      };

    case 'forecast_market_trend':
      return {
        rootId: 'root',
        components: [
          { id: 'root', component: 'Card', child: 'root_col' },
          { id: 'root_col', component: 'Column', children: ['header_row', 'summary_text', 'horizon_picker', 'kpi_grid', 'timeline_table', 'actions_row'], gap: 'md' },
          ...buildHeader('🔮', '市場・人口将来予測', 'Market & Demographic Forecast', '/growthCategoryJa', 'info'),
          { id: 'summary_text', component: 'Text', text: ptr('/summary'), usageHint: 'body' },
          {
            id: 'horizon_picker',
            component: 'ChoicePicker',
            label: lit('予測期間'),
            labelEn: lit('Horizon'),
            boundPath: '/horizon',
            options: [
              { value: '3y', label: lit('3年'), labelEn: lit('3Y') },
              { value: '5y', label: lit('5年'), labelEn: lit('5Y') },
              { value: '10y', label: lit('10年'), labelEn: lit('10Y') },
            ],
            action: { event: { name: 'call_tool', context: { toolName: 'forecast_market_trend', paramKey: 'horizon' } } },
          },
          { id: 'kpi_grid', component: 'Row', columns: 2, gap: 'sm', children: ['kpi_cur', 'kpi_proj', 'kpi_cagr', 'kpi_pop10', 'kpi_dec50', 'kpi_aging'] },
          { id: 'kpi_cur', component: 'MetricCard', label: lit('現在地価(㎡)'), labelEn: lit('Current Price'), value: ptr('/currentPricePerSqm'), format: 'currency-jpy' },
          { id: 'kpi_proj', component: 'MetricCard', label: lit('予測地価(㎡)'), labelEn: lit('Projected Price'), value: ptr('/projectedPricePerSqm'), format: 'currency-jpy' },
          { id: 'kpi_cagr', component: 'MetricCard', label: lit('地価CAGR'), labelEn: lit('Price CAGR'), value: ptr('/priceCagrPct'), format: 'percent', tone: 'good-high' },
          { id: 'kpi_pop10', component: 'MetricCard', label: lit('10年人口変化'), labelEn: lit('10Y Pop Shift'), value: ptr('/tenYearPopulationChangeRate'), format: 'percent', tone: 'good-high' },
          { id: 'kpi_dec50', component: 'MetricCard', label: lit('2050年減少率'), labelEn: lit('2050 Decline'), value: ptr('/declineRate2050Pct'), format: 'percent', tone: 'good-low' },
          { id: 'kpi_aging', component: 'MetricCard', label: lit('2035年高齢化率'), labelEn: lit('2035 Aging'), value: ptr('/agingRate2035'), format: 'percent', tone: 'good-low' },
          {
            id: 'timeline_table',
            component: 'DataTable',
            caption: lit('将来推移タイムライン'),
            captionEn: lit('Demographic Timeline'),
            itemsPath: '/timeline',
            limit: 5,
            columnsDef: [
              { key: 'year', label: '年', labelEn: 'Year', format: 'number' },
              { key: 'estimatedPopulation', label: '推計人口', labelEn: 'Population', format: 'number', align: 'right' },
              { key: 'agingRate', label: '高齢化率', labelEn: 'Aging %', format: 'percent', align: 'right' },
            ],
          },
          { id: 'actions_row', component: 'Row', gap: 'sm', wrap: true, children: ['btn_open_map', 'btn_follow_up'] },
          { id: 'btn_open_map', component: 'Button', label: lit('地図で開く'), labelEn: lit('Open on Map'), icon: '🗺️', variant: 'primary', action: { event: { name: 'open_map', context: { layer: 'population' } } } },
          { id: 'btn_follow_up', component: 'Button', label: lit('この結果を深掘り'), labelEn: lit('Ask Follow-up'), icon: '💬', variant: 'ghost', action: { event: { name: 'follow_up', context: { promptJa: 'この地価・人口予測を踏まえ、長期保有と出口戦略のリスクを分析してください。', promptEn: 'Analyze long-term holding and exit strategy risks based on this market trend forecast.' } } } },
        ],
      };

    case 'check_zoning':
      return {
        rootId: 'root',
        components: [
          { id: 'root', component: 'Card', child: 'root_col' },
          { id: 'root_col', component: 'Column', children: ['header_row', 'summary_text', 'kpi_grid', 'records_table', 'actions_row'], gap: 'md' },
          ...buildHeader('🏗️', '用途地域・建築法規チェック', 'Zoning & Compliance Audit', '/primaryZoneType', 'info'),
          { id: 'summary_text', component: 'Text', text: ptr('/summary'), usageHint: 'body' },
          { id: 'kpi_grid', component: 'Row', columns: 2, gap: 'sm', children: ['kpi_lcov', 'kpi_lfar', 'kpi_records', 'kpi_pcov', 'kpi_pfar'] },
          { id: 'kpi_lcov', component: 'MetricCard', label: lit('法定建蔽率'), labelEn: lit('Max Coverage'), value: ptr('/legalMaxCoverageRatio'), format: 'percent' },
          { id: 'kpi_lfar', component: 'MetricCard', label: lit('法定容積率'), labelEn: lit('Max FAR'), value: ptr('/legalMaxFloorAreaRatio'), format: 'percent' },
          { id: 'kpi_records', component: 'MetricCard', label: lit('該当地区数'), labelEn: lit('Matched Districts'), value: ptr('/records/length'), format: 'number' },
          { id: 'kpi_pcov', component: 'MetricCard', label: lit('計画建蔽率'), labelEn: lit('Planned Coverage'), value: ptr('/complianceAudit/proposedCoverageRatio'), format: 'percent', hideIfMissing: true },
          { id: 'kpi_pfar', component: 'MetricCard', label: lit('計画容積率'), labelEn: lit('Planned FAR'), value: ptr('/complianceAudit/proposedFloorAreaRatio'), format: 'percent', hideIfMissing: true },
          {
            id: 'records_table',
            component: 'DataTable',
            caption: lit('用途地域サンプル'),
            captionEn: lit('Zoning Records'),
            itemsPath: '/records',
            limit: 5,
            columnsDef: [
              { key: 'district', label: '地区', labelEn: 'District' },
              { key: 'zone_type', label: '用途地域', labelEn: 'Zone' },
              { key: 'coverage_ratio', label: '建蔽率', labelEn: 'Cov%', format: 'percent', align: 'right' },
              { key: 'floor_area_ratio', label: '容積率', labelEn: 'FAR%', format: 'percent', align: 'right' },
            ],
          },
          { id: 'actions_row', component: 'Row', gap: 'sm', wrap: true, children: ['btn_open_map', 'btn_follow_up'] },
          { id: 'btn_open_map', component: 'Button', label: lit('地図で開く'), labelEn: lit('Open on Map'), icon: '🗺️', variant: 'primary', action: { event: { name: 'open_map', context: { layer: 'land_price' } } } },
          { id: 'btn_follow_up', component: 'Button', label: lit('この結果を深掘り'), labelEn: lit('Ask Follow-up'), icon: '💬', variant: 'ghost', action: { event: { name: 'follow_up', context: { promptJa: 'この用途地域条件で容積消化と建築計画を最適化するポイントを教えてください。', promptEn: 'Suggest ways to optimize floor-area ratio and compliance under these zoning rules.' } } } },
        ],
      };

    case 'compare_prefectures':
      return {
        rootId: 'root',
        components: [
          { id: 'root', component: 'Card', child: 'root_col' },
          { id: 'root_col', component: 'Column', children: ['header_row', 'summary_text', 'kpi_grid', 'ranking_list', 'actions_row'], gap: 'md' },
          ...buildHeader('⚖️', '都道府県クロス比較', 'Prefecture Comparison'),
          { id: 'summary_text', component: 'Text', text: ptr('/summary'), usageHint: 'body' },
          { id: 'kpi_grid', component: 'Row', columns: 3, gap: 'sm', children: ['kpi_inv', 'kpi_safe', 'kpi_grow'] },
          { id: 'kpi_inv', component: 'MetricCard', label: lit('投資最適'), labelEn: lit('Best Investment'), value: ptr('/bestFor/investment'), format: 'text' },
          { id: 'kpi_safe', component: 'MetricCard', label: lit('安全性最適'), labelEn: lit('Safest'), value: ptr('/bestFor/safety'), format: 'text' },
          { id: 'kpi_grow', component: 'MetricCard', label: lit('成長性最適'), labelEn: lit('Highest Growth'), value: ptr('/bestFor/growth'), format: 'text' },
          { id: 'ranking_list', component: 'List', itemsPath: '/ranking', templateChildId: 'rank_bar', limit: 5 },
          { id: 'rank_bar', component: 'ScoreBar', label: ptr('prefecture'), value: ptr('score'), tone: 'good-high' },
          { id: 'actions_row', component: 'Row', gap: 'sm', wrap: true, children: ['btn_open_map', 'btn_follow_up'] },
          { id: 'btn_open_map', component: 'Button', label: lit('地図で開く'), labelEn: lit('Open on Map'), icon: '🗺️', variant: 'primary', action: { event: { name: 'open_map', context: { layer: 'land_price' } } } },
          { id: 'btn_follow_up', component: 'Button', label: lit('この結果を深掘り'), labelEn: lit('Ask Follow-up'), icon: '💬', variant: 'ghost', action: { event: { name: 'follow_up', context: { promptJa: '比較した都道府県それぞれの投資戦略の違いをまとめてください。', promptEn: 'Summarize the strategic investment trade-offs across the compared prefectures.' } } } },
        ],
      };

    case 'evaluate_store_location':
      return {
        rootId: 'root',
        components: [
          { id: 'root', component: 'Card', child: 'root_col' },
          { id: 'root_col', component: 'Column', children: ['header_row', 'kpi_grid', 'diff_title', 'diff_list', 'actions_row'], gap: 'md' },
          ...buildHeader('🏪', '店舗出店適地評価', 'Store Location Scoring', '/storeType', 'info'),
          { id: 'kpi_grid', component: 'Row', columns: 2, gap: 'sm', children: ['kpi_overall', 'kpi_flow', 'kpi_trans', 'kpi_comp'] },
          { id: 'kpi_overall', component: 'MetricCard', label: lit('出店総合スコア'), labelEn: lit('Overall Score'), value: ptr('/overallScore'), format: 'score', tone: 'good-high' },
          { id: 'kpi_flow', component: 'MetricCard', label: lit('人流スコア'), labelEn: lit('Foot Traffic'), value: ptr('/breakdown/humanFlow'), format: 'score', tone: 'good-high' },
          { id: 'kpi_trans', component: 'MetricCard', label: lit('交通スコア'), labelEn: lit('Transit'), value: ptr('/breakdown/transport'), format: 'score', tone: 'good-high' },
          { id: 'kpi_comp', component: 'MetricCard', label: lit('競合余裕度'), labelEn: lit('Competition Room'), value: ptr('/breakdown/competition'), format: 'score', tone: 'good-high' },
          { id: 'diff_title', component: 'Text', text: lit('差別化提案'), textEn: lit('Differentiation Tips'), usageHint: 'caption' },
          { id: 'diff_list', component: 'List', itemsPath: '/differentiationSuggestions', templateChildId: 'diff_item', limit: 4 },
          { id: 'diff_item', component: 'Text', text: ptr('.'), usageHint: 'body' },
          { id: 'actions_row', component: 'Row', gap: 'sm', wrap: true, children: ['btn_open_map', 'btn_follow_up'] },
          { id: 'btn_open_map', component: 'Button', label: lit('地図で開く'), labelEn: lit('Open on Map'), icon: '🗺️', variant: 'primary', action: { event: { name: 'open_map', context: { layer: 'commercial_facilities' } } } },
          { id: 'btn_follow_up', component: 'Button', label: lit('この結果を深掘り'), labelEn: lit('Ask Follow-up'), icon: '💬', variant: 'ghost', action: { event: { name: 'follow_up', context: { promptJa: 'この出店適地評価の競合対策と商圏戦略を提案してください。', promptEn: 'Suggest catchment and differentiation strategies for this store location.' } } } },
        ],
      };

    case 'get_real_estate_macro_snapshot':
      return {
        rootId: 'root',
        components: [
          { id: 'root', component: 'Card', child: 'root_col' },
          { id: 'root_col', component: 'Column', children: ['header_row', 'summary_text', 'kpi_grid', 'warn_list', 'actions_row'], gap: 'md' },
          ...buildHeader('📊', '不動産マクロスナップショット', 'Real Estate Macro Snapshot', '/prefectureDisplay', 'info'),
          { id: 'summary_text', component: 'Text', text: ptr('/summary'), usageHint: 'body' },
          { id: 'kpi_grid', component: 'Row', columns: 2, gap: 'sm', children: ['kpi_med', 'kpi_yoy', 'kpi_pop', 'kpi_rate'] },
          { id: 'kpi_med', component: 'MetricCard', label: lit('公示地価中央値(㎡)'), labelEn: lit('Median Land Price'), value: ptr('/landPrice/medianLatestPerSqm'), format: 'currency-jpy' },
          { id: 'kpi_yoy', component: 'MetricCard', label: lit('地価中央値YoY'), labelEn: lit('Land Price YoY'), value: ptr('/landPrice/yoyMedianPct'), format: 'percent', tone: 'good-high' },
          { id: 'kpi_pop', component: 'MetricCard', label: lit('2050年人口減少率'), labelEn: lit('2050 Pop Decline'), value: ptr('/population/avgDecline2050'), format: 'percent', tone: 'good-low' },
          { id: 'kpi_rate', component: 'MetricCard', label: lit('短期金利プロキシ'), labelEn: lit('Policy Rate Proxy'), value: ptr('/policyRate/latestRatePct'), format: 'percent' },
          { id: 'warn_list', component: 'List', itemsPath: '/externalWarnings', templateChildId: 'warn_item', limit: 4 },
          { id: 'warn_item', component: 'Text', text: ptr('.'), usageHint: 'caption' },
          { id: 'actions_row', component: 'Row', gap: 'sm', wrap: true, children: ['btn_open_map', 'btn_follow_up'] },
          { id: 'btn_open_map', component: 'Button', label: lit('地図で開く'), labelEn: lit('Open on Map'), icon: '🗺️', variant: 'primary', action: { event: { name: 'open_map', context: { layer: 'land_price' } } } },
          { id: 'btn_follow_up', component: 'Button', label: lit('この結果を深掘り'), labelEn: lit('Ask Follow-up'), icon: '💬', variant: 'ghost', action: { event: { name: 'follow_up', context: { promptJa: 'このマクロ指標が物件利回りと融資環境に与える影響を解説してください。', promptEn: 'Explain how these macro indicators affect yields and financing conditions.' } } } },
        ],
      };

    case 'detect_arbitrage_signals':
      return {
        rootId: 'root',
        components: [
          { id: 'root', component: 'Card', child: 'root_col' },
          { id: 'root_col', component: 'Column', children: ['header_row', 'summary_text', 'kpi_grid', 'signals_table', 'actions_row'], gap: 'md' },
          ...buildHeader('💹', '価格アービトラージ検出', 'Price Arbitrage Scan'),
          { id: 'summary_text', component: 'Text', text: ptr('/dataMethodologyNote'), usageHint: 'body' },
          { id: 'kpi_grid', component: 'Row', columns: 2, gap: 'sm', children: ['kpi_cities', 'kpi_signals'] },
          { id: 'kpi_cities', component: 'MetricCard', label: lit('スキャン都市数'), labelEn: lit('Scanned Cities'), value: ptr('/scannedCities'), format: 'number' },
          { id: 'kpi_signals', component: 'MetricCard', label: lit('検出シグナル数'), labelEn: lit('Signals Found'), value: ptr('/items/length'), format: 'number' },
          {
            id: 'signals_table',
            component: 'DataTable',
            caption: lit('検出シグナル'),
            captionEn: lit('Detected Signals'),
            itemsPath: '/items',
            limit: 6,
            columnsDef: [
              { key: 'city', label: '市区町村', labelEn: 'City' },
              { key: 'signal', label: '判定', labelEn: 'Signal' },
              { key: 'transactionKojiRatio', label: '取引/公示比', labelEn: 'Tx/Koji', format: 'number', align: 'right' },
            ],
          },
          { id: 'actions_row', component: 'Row', gap: 'sm', wrap: true, children: ['btn_open_map', 'btn_follow_up'] },
          { id: 'btn_open_map', component: 'Button', label: lit('地図で開く'), labelEn: lit('Open on Map'), icon: '🗺️', variant: 'primary', action: { event: { name: 'open_map', context: { layer: 'land_price' } } } },
          { id: 'btn_follow_up', component: 'Button', label: lit('この結果を深掘り'), labelEn: lit('Ask Follow-up'), icon: '💬', variant: 'ghost', action: { event: { name: 'follow_up', context: { promptJa: '割安・過熱シグナルが出た市区町村の背景要因と実務上の確認点を教えてください。', promptEn: 'Explain the drivers behind these discount/overheated signals and due diligence checks.' } } } },
        ],
      };

    case 'optimize_portfolio':
      return {
        rootId: 'root',
        components: [
          { id: 'root', component: 'Card', child: 'root_col' },
          { id: 'root_col', component: 'Column', children: ['header_row', 'summary_text', 'kpi_grid', 'items_table', 'actions_row'], gap: 'md' },
          ...buildHeader('📈', 'ポートフォリオ最適化', 'Portfolio Optimization'),
          { id: 'summary_text', component: 'Text', text: ptr('/optimizationStrategyJa'), usageHint: 'body' },
          { id: 'kpi_grid', component: 'Row', columns: 2, gap: 'sm', children: ['kpi_assets', 'kpi_yield', 'kpi_risk', 'kpi_div'] },
          { id: 'kpi_assets', component: 'MetricCard', label: lit('総資産'), labelEn: lit('Total Assets'), value: ptr('/totalAssetsJpy'), format: 'currency-jpy' },
          { id: 'kpi_yield', component: 'MetricCard', label: lit('平均利回り'), labelEn: lit('Overall Yield'), value: ptr('/overallYield'), format: 'percent', tone: 'good-high' },
          { id: 'kpi_risk', component: 'MetricCard', label: lit('リスクスコア'), labelEn: lit('Risk Score'), value: ptr('/portfolioRiskScore'), format: 'score', tone: 'good-low' },
          { id: 'kpi_div', component: 'MetricCard', label: lit('分散度スコア'), labelEn: lit('Diversification'), value: ptr('/diversificationScore'), format: 'score', tone: 'good-high' },
          {
            id: 'items_table',
            component: 'DataTable',
            caption: lit('物件別評価'),
            captionEn: lit('Property Breakdown'),
            itemsPath: '/items',
            limit: 6,
            columnsDef: [
              { key: 'name', label: '物件名', labelEn: 'Property' },
              { key: 'currentYield', label: '利回り', labelEn: 'Yield', format: 'percent', align: 'right' },
              { key: 'hazardRiskScore', label: 'リスク', labelEn: 'Risk', format: 'score', align: 'right' },
              { key: 'actionRecommendation', label: '推奨アクション', labelEn: 'Action' },
            ],
          },
          { id: 'actions_row', component: 'Row', gap: 'sm', wrap: true, children: ['btn_open_map', 'btn_follow_up'] },
          { id: 'btn_open_map', component: 'Button', label: lit('地図で開く'), labelEn: lit('Open on Map'), icon: '🗺️', variant: 'primary', action: { event: { name: 'open_map', context: { layer: 'land_price' } } } },
          { id: 'btn_follow_up', component: 'Button', label: lit('この結果を深掘り'), labelEn: lit('Ask Follow-up'), icon: '💬', variant: 'ghost', action: { event: { name: 'follow_up', context: { promptJa: 'ポートフォリオの具体的なリバランス手順と売却・入替の優先度を提案してください。', promptEn: 'Propose concrete portfolio rebalancing steps and prioritization.' } } } },
        ],
      };

    case 'open_map_dashboard':
      return {
        rootId: 'root',
        components: [
          { id: 'root', component: 'Card', child: 'root_col' },
          { id: 'root_col', component: 'Column', children: ['header_row', 'summary_text', 'kpi_grid', 'actions_row'], gap: 'md' },
          ...buildHeader('🗺️', '2D不動産マップダッシュボード', '2D Real Estate Map Dashboard', '/layer', 'info'),
          { id: 'summary_text', component: 'Text', text: ptr('/summary'), usageHint: 'body' },
          { id: 'kpi_grid', component: 'Row', columns: 2, gap: 'sm', children: ['kpi_pref', 'kpi_area'] },
          { id: 'kpi_pref', component: 'MetricCard', label: lit('都道府県'), labelEn: lit('Prefecture'), value: ptr('/prefecture'), format: 'text' },
          { id: 'kpi_area', component: 'MetricCard', label: lit('対象エリア'), labelEn: lit('Target Area'), value: ptr('/area'), format: 'text' },
          { id: 'actions_row', component: 'Row', gap: 'sm', wrap: true, children: ['btn_open_map'] },
          { id: 'btn_open_map', component: 'Button', label: lit('地図で開く'), labelEn: lit('Open on Map'), icon: '🗺️', variant: 'primary', action: { event: { name: 'open_map' } } },
        ],
      };
  }
}

/**
 * Builds a cacheable A2UI v0.9 layout template (`createSurface` + `updateComponents`)
 * served at `a2ui://japan-real-estate-intel/surface/{tool}`.
 */
export function buildA2uiSurfaceTemplate(toolName: A2uiSupportedTool): A2uiServerMessage[] {
  const spec = buildGenericWidgetSpec(toolName);
  const surfaceId = `rei-${toolName}`;
  return [
    {
      version: A2UI_VERSION,
      createSurface: {
        surfaceId,
        catalogId: A2UI_DOMAIN_CATALOG_ID,
        rootId: spec.rootId,
        theme: { primaryColor: '#2563eb' },
        sendDataModel: true,
      },
    },
    {
      version: A2UI_VERSION,
      updateComponents: {
        surfaceId,
        components: spec.components,
      },
    },
  ];
}

/**
 * Builds a complete A2UI v0.9 payload (`createSurface` + `updateComponents` + `updateDataModel`)
 * attached to `CallToolResult._meta["org.a2ui/ui"]`.
 */
export function buildA2uiToolResultMeta(
  toolName: A2uiSupportedTool,
  structuredContent: Record<string, unknown>,
): A2uiToolResultMeta {
  const template = buildA2uiSurfaceTemplate(toolName);
  const surfaceId = `rei-${toolName}`;
  return {
    version: A2UI_VERSION,
    surfaceId,
    catalogId: A2UI_DOMAIN_CATALOG_ID,
    mimeType: A2UI_MIME_TYPE,
    messages: [
      ...template,
      {
        version: A2UI_VERSION,
        updateDataModel: {
          surfaceId,
          path: '/',
          value: structuredContent,
        },
      },
    ],
  };
}
