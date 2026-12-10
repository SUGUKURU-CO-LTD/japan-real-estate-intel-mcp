import { z } from 'zod';

/**
 * Google A2UI (Agent-to-User Interface) v0.9 protocol types and validators
 * for declarative, catalog-constrained UI rendering over MCP.
 *
 * @see https://a2ui.org
 */
export const A2UI_VERSION = 'v0.9' as const;
export const A2UI_MIME_TYPE = 'application/a2ui+json' as const;
export const A2UI_META_KEY = 'org.a2ui/ui' as const;
export const A2UI_STANDARD_CATALOG_ID =
  'https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json' as const;
export const A2UI_DOMAIN_CATALOG_ID =
  'https://realestate-mcp.jp/a2ui/v0_9/catalog.json' as const;
export const A2UI_CATALOG_URI = 'a2ui://japan-real-estate-intel/catalog' as const;
export const A2UI_SURFACE_URI_PREFIX = 'a2ui://japan-real-estate-intel/surface/' as const;

export const A2uiBoundValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.object({ path: z.string().min(1) }),
  z.object({ literalString: z.string() }),
  z.object({ literalNumber: z.number() }),
  z.object({ literalBoolean: z.boolean() }),
]);
export type A2uiBoundValue = z.infer<typeof A2uiBoundValueSchema>;

export const A2uiActionSchema = z.object({
  event: z.object({
    name: z.string().min(1),
    context: z.record(z.string(), z.unknown()).optional(),
  }),
});
export type A2uiAction = z.infer<typeof A2uiActionSchema>;

export const A2uiTabItemSchema = z.object({
  id: z.string().min(1),
  title: A2uiBoundValueSchema,
  titleEn: A2uiBoundValueSchema.optional(),
  child: z.string().min(1),
});
export type A2uiTabItem = z.infer<typeof A2uiTabItemSchema>;

export const A2uiChoiceOptionSchema = z.object({
  value: z.string(),
  label: A2uiBoundValueSchema,
  labelEn: A2uiBoundValueSchema.optional(),
});
export type A2uiChoiceOption = z.infer<typeof A2uiChoiceOptionSchema>;

export const A2uiTableColumnSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  labelEn: z.string().optional(),
  format: z.enum(['text', 'number', 'percent', 'currency-jpy', 'score']).optional(),
  align: z.enum(['left', 'right']).optional(),
});
export type A2uiTableColumn = z.infer<typeof A2uiTableColumnSchema>;

export const A2uiComponentTypeSchema = z.enum([
  'Column',
  'Row',
  'Card',
  'Text',
  'Badge',
  'Divider',
  'List',
  'Tabs',
  'Button',
  'Slider',
  'ChoicePicker',
  'Modal',
  // Domain-extended real-estate catalog primitives
  'MetricCard',
  'ScoreBar',
  'DataTable',
]);
export type A2uiComponentType = z.infer<typeof A2uiComponentTypeSchema>;

export const A2uiComponentSchema = z.object({
  id: z.string().min(1),
  component: A2uiComponentTypeSchema,
  // Layout children (flat adjacency list)
  children: z.array(z.string().min(1)).optional(),
  child: z.string().min(1).optional(),
  gap: z.enum(['xs', 'sm', 'md', 'lg']).optional(),
  wrap: z.boolean().optional(),
  columns: z.number().int().min(1).max(4).optional(),
  // Text / Badge
  text: A2uiBoundValueSchema.optional(),
  textEn: A2uiBoundValueSchema.optional(),
  usageHint: z.enum(['h1', 'h2', 'h3', 'h4', 'h5', 'body', 'caption']).optional(),
  variant: z.enum(['neutral', 'info', 'success', 'warning', 'danger', 'primary', 'secondary', 'ghost']).optional(),
  // Divider
  axis: z.enum(['horizontal', 'vertical']).optional(),
  // MetricCard & ScoreBar
  label: A2uiBoundValueSchema.optional(),
  labelEn: A2uiBoundValueSchema.optional(),
  value: A2uiBoundValueSchema.optional(),
  format: z.enum(['text', 'number', 'percent', 'currency-jpy', 'score']).optional(),
  tone: z.enum(['good-high', 'good-low', 'neutral']).optional(),
  subtitle: A2uiBoundValueSchema.optional(),
  hideIfMissing: z.boolean().optional(),
  // List
  itemsPath: z.string().optional(),
  templateChildId: z.string().optional(),
  emptyText: A2uiBoundValueSchema.optional(),
  emptyTextEn: A2uiBoundValueSchema.optional(),
  limit: z.number().int().positive().optional(),
  // DataTable
  columnsDef: z.array(A2uiTableColumnSchema).optional(),
  caption: A2uiBoundValueSchema.optional(),
  captionEn: A2uiBoundValueSchema.optional(),
  // Tabs
  tabs: z.array(A2uiTabItemSchema).optional(),
  // Button
  icon: z.string().optional(),
  action: A2uiActionSchema.optional(),
  // Slider
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().optional(),
  unit: z.string().optional(),
  boundPath: z.string().optional(),
  // ChoicePicker
  options: z.array(A2uiChoiceOptionSchema).optional(),
  // Modal
  trigger: z.string().optional(),
  content: z.string().optional(),
});
export type A2uiComponent = z.infer<typeof A2uiComponentSchema>;

export const A2uiCreateSurfaceMessageSchema = z.object({
  version: z.literal(A2UI_VERSION),
  createSurface: z.object({
    surfaceId: z.string().min(1),
    catalogId: z.string().min(1),
    rootId: z.string().min(1).default('root'),
    theme: z
      .object({
        primaryColor: z.string().optional(),
      })
      .optional(),
    sendDataModel: z.boolean().optional(),
  }),
});

export const A2uiUpdateComponentsMessageSchema = z.object({
  version: z.literal(A2UI_VERSION),
  updateComponents: z.object({
    surfaceId: z.string().min(1),
    components: z.array(A2uiComponentSchema).min(1),
  }),
});

export const A2uiUpdateDataModelMessageSchema = z.object({
  version: z.literal(A2UI_VERSION),
  updateDataModel: z.object({
    surfaceId: z.string().min(1),
    path: z.string().optional(),
    value: z.unknown(),
  }),
});

export const A2uiDeleteSurfaceMessageSchema = z.object({
  version: z.literal(A2UI_VERSION),
  deleteSurface: z.object({
    surfaceId: z.string().min(1),
  }),
});

export const A2uiServerMessageSchema = z.union([
  A2uiCreateSurfaceMessageSchema,
  A2uiUpdateComponentsMessageSchema,
  A2uiUpdateDataModelMessageSchema,
  A2uiDeleteSurfaceMessageSchema,
]);
export type A2uiServerMessage = z.infer<typeof A2uiServerMessageSchema>;

export const A2uiUserActionSchema = z.object({
  version: z.literal(A2UI_VERSION),
  userAction: z.object({
    name: z.string().min(1),
    surfaceId: z.string().min(1),
    sourceComponentId: z.string().min(1),
    timestamp: z.string(),
    context: z.record(z.string(), z.unknown()).optional(),
  }),
});
export type A2uiUserAction = z.infer<typeof A2uiUserActionSchema>;

export interface A2uiToolResultMeta {
  version: typeof A2UI_VERSION;
  surfaceId: string;
  catalogId: string;
  mimeType: typeof A2UI_MIME_TYPE;
  messages: A2uiServerMessage[];
}
