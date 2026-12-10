import {
  A2UI_DOMAIN_CATALOG_ID,
  A2UI_STANDARD_CATALOG_ID,
  A2UI_VERSION,
} from './types.js';

export interface A2uiCatalogDefinition {
  $schema: string;
  version: typeof A2UI_VERSION;
  catalogId: string;
  extends: string[];
  title: string;
  description: string;
  components: Record<
    string,
    {
      category: 'layout' | 'display' | 'data' | 'input' | 'overlay';
      description: string;
      props: string[];
    }
  >;
  actions: Record<
    string,
    {
      description: string;
      contextSchema: Record<string, string>;
    }
  >;
}

/**
 * Returns the A2UI v0.9 domain catalog definition published at
 * `a2ui://japan-real-estate-intel/catalog` and `GET /a2ui/v0_9/catalog.json`.
 */
export function getA2uiCatalogDefinition(): A2uiCatalogDefinition {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    version: A2UI_VERSION,
    catalogId: A2UI_DOMAIN_CATALOG_ID,
    extends: [A2UI_STANDARD_CATALOG_ID],
    title: 'Japan Real Estate Intel A2UI v0.9 Catalog',
    description:
      'Declarative A2UI v0.9 component catalog extending the A2UI basic catalog with real-estate analytics primitives (MetricCard, ScoreBar, DataTable) and host-mediated MCP actions.',
    components: {
      Column: {
        category: 'layout',
        description: 'Vertical stack container referencing child component IDs.',
        props: ['children', 'gap'],
      },
      Row: {
        category: 'layout',
        description: 'Horizontal or multi-column responsive flex/grid container.',
        props: ['children', 'gap', 'wrap', 'columns'],
      },
      Card: {
        category: 'layout',
        description: 'Semantic <article> container with container-query responsive layout.',
        props: ['child', 'children'],
      },
      Text: {
        category: 'display',
        description: 'Typographic text block bound to dataModel path or literal string.',
        props: ['text', 'textEn', 'usageHint'],
      },
      Badge: {
        category: 'display',
        description: 'Status pill displaying tier, rating, or hazard category.',
        props: ['text', 'textEn', 'variant'],
      },
      Divider: {
        category: 'display',
        description: 'Visual and semantic section divider.',
        props: ['axis'],
      },
      List: {
        category: 'data',
        description: 'Bound list rendering dataModel arrays using templateChildId or explicit children.',
        props: ['itemsPath', 'templateChildId', 'children', 'limit', 'emptyText', 'emptyTextEn'],
      },
      Tabs: {
        category: 'layout',
        description: 'Keyboard-accessible WAI-ARIA tabbed panel switching.',
        props: ['tabs'],
      },
      Button: {
        category: 'input',
        description: 'Interactive action button emitting an A2UI userAction event.',
        props: ['label', 'labelEn', 'icon', 'variant', 'action'],
      },
      Slider: {
        category: 'input',
        description: 'Interactive range slider bound to a dataModel path for live what-if modeling.',
        props: ['label', 'labelEn', 'boundPath', 'min', 'max', 'step', 'unit', 'action'],
      },
      ChoicePicker: {
        category: 'input',
        description: 'Segmented choice selector bound to a dataModel path or server tool re-query.',
        props: ['label', 'labelEn', 'boundPath', 'options', 'action'],
      },
      Modal: {
        category: 'overlay',
        description: 'Native HTML <dialog> overlay linked to a trigger button and content node.',
        props: ['trigger', 'content', 'label', 'labelEn'],
      },
      MetricCard: {
        category: 'data',
        description: 'Real-estate KPI metric tile with locale formatting and threshold tone.',
        props: ['label', 'labelEn', 'value', 'format', 'tone', 'subtitle', 'hideIfMissing'],
      },
      ScoreBar: {
        category: 'data',
        description: '0-100 score bar rendered with native <meter> semantics and raw value readout.',
        props: ['label', 'labelEn', 'value', 'tone', 'subtitle'],
      },
      DataTable: {
        category: 'data',
        description: 'Accessible scrollable data table bound to an array path in dataModel.',
        props: ['itemsPath', 'columnsDef', 'caption', 'captionEn', 'limit'],
      },
    },
    actions: {
      open_map: {
        description: 'Switch the host view to the 2D GSI Leaflet map centered on a target area and layer.',
        contextSchema: {
          prefecture: 'string?',
          area: 'string?',
          layer: 'land_price | flood_risk | population | transport | commercial_facilities | medical_facilities',
        },
      },
      follow_up: {
        description: 'Send a contextual follow-up prompt into the host conversation.',
        contextSchema: {
          promptJa: 'string',
          promptEn: 'string',
        },
      },
      call_tool: {
        description: 'Invoke a read-only MCP tool directly from the A2UI surface.',
        contextSchema: {
          toolName: 'string',
          arguments: 'object',
        },
      },
      update_what_if: {
        description: 'Recalculate local leveraged cashflow sensitivity preview from slider values.',
        contextSchema: {
          field: 'ltvPct | interestRatePct',
        },
      },
    },
  };
}
