export const A2UI_VERSION = 'v0.9' as const;
export const A2UI_DOMAIN_CATALOG_ID =
  'https://realestate-mcp.jp/a2ui/v0_9/catalog.json' as const;

export type A2uiBoundValue =
  | string
  | number
  | boolean
  | { path: string }
  | { literalString: string }
  | { literalNumber: number }
  | { literalBoolean: boolean };

export interface A2uiAction {
  event: {
    name: string;
    context?: Record<string, unknown>;
  };
}

export interface A2uiTabItem {
  id: string;
  title: A2uiBoundValue;
  titleEn?: A2uiBoundValue;
  child: string;
}

export interface A2uiChoiceOption {
  value: string;
  label: A2uiBoundValue;
  labelEn?: A2uiBoundValue;
}

export interface A2uiTableColumn {
  key: string;
  label: string;
  labelEn?: string;
  format?: 'text' | 'number' | 'percent' | 'currency-jpy' | 'score';
  align?: 'left' | 'right';
}

export type A2uiComponentType =
  | 'Column'
  | 'Row'
  | 'Card'
  | 'Text'
  | 'Badge'
  | 'Divider'
  | 'List'
  | 'Tabs'
  | 'Button'
  | 'Slider'
  | 'ChoicePicker'
  | 'Modal'
  | 'MetricCard'
  | 'ScoreBar'
  | 'DataTable';

export interface A2uiComponent {
  id: string;
  component: A2uiComponentType;
  children?: string[];
  child?: string;
  gap?: 'xs' | 'sm' | 'md' | 'lg';
  wrap?: boolean;
  columns?: number;
  text?: A2uiBoundValue;
  textEn?: A2uiBoundValue;
  usageHint?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'body' | 'caption';
  variant?:
    | 'neutral'
    | 'info'
    | 'success'
    | 'warning'
    | 'danger'
    | 'primary'
    | 'secondary'
    | 'ghost';
  axis?: 'horizontal' | 'vertical';
  label?: A2uiBoundValue;
  labelEn?: A2uiBoundValue;
  value?: A2uiBoundValue;
  format?: 'text' | 'number' | 'percent' | 'currency-jpy' | 'score';
  tone?: 'good-high' | 'good-low' | 'neutral';
  subtitle?: A2uiBoundValue;
  hideIfMissing?: boolean;
  itemsPath?: string;
  templateChildId?: string;
  emptyText?: A2uiBoundValue;
  emptyTextEn?: A2uiBoundValue;
  limit?: number;
  columnsDef?: A2uiTableColumn[];
  caption?: A2uiBoundValue;
  captionEn?: A2uiBoundValue;
  tabs?: A2uiTabItem[];
  icon?: string;
  action?: A2uiAction;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  boundPath?: string;
  options?: A2uiChoiceOption[];
  trigger?: string;
  content?: string;
}

export type A2uiServerMessage =
  | {
      version: typeof A2UI_VERSION;
      createSurface: {
        surfaceId: string;
        catalogId: string;
        rootId?: string;
        theme?: { primaryColor?: string };
        sendDataModel?: boolean;
      };
    }
  | {
      version: typeof A2UI_VERSION;
      updateComponents: {
        surfaceId: string;
        components: A2uiComponent[];
      };
    }
  | {
      version: typeof A2UI_VERSION;
      updateDataModel: {
        surfaceId: string;
        path?: string;
        value: unknown;
      };
    }
  | {
      version: typeof A2UI_VERSION;
      deleteSurface: {
        surfaceId: string;
      };
    };

export interface A2uiUserAction {
  version: typeof A2UI_VERSION;
  userAction: {
    name: string;
    surfaceId: string;
    sourceComponentId: string;
    timestamp: string;
    context?: Record<string, unknown>;
  };
}

export interface A2uiToolResultMeta {
  version: typeof A2UI_VERSION;
  surfaceId: string;
  catalogId: string;
  mimeType: 'application/a2ui+json';
  messages: A2uiServerMessage[];
}

export interface A2uiSurfaceState {
  surfaceId: string;
  catalogId: string;
  rootId: string;
  components: Map<string, A2uiComponent>;
  dataModel: Record<string, unknown>;
  deleted: boolean;
}
