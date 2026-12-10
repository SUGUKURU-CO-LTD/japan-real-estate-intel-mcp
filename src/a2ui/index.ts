export {
  A2UI_VERSION,
  A2UI_MIME_TYPE,
  A2UI_META_KEY,
  A2UI_STANDARD_CATALOG_ID,
  A2UI_DOMAIN_CATALOG_ID,
  A2UI_CATALOG_URI,
  A2UI_SURFACE_URI_PREFIX,
  A2uiBoundValueSchema,
  A2uiActionSchema,
  A2uiComponentSchema,
  A2uiServerMessageSchema,
  A2uiUserActionSchema,
  type A2uiBoundValue,
  type A2uiAction,
  type A2uiComponent,
  type A2uiComponentType,
  type A2uiServerMessage,
  type A2uiUserAction,
  type A2uiToolResultMeta,
} from './types.js';
export { getA2uiCatalogDefinition, type A2uiCatalogDefinition } from './catalog.js';
export {
  A2UI_SUPPORTED_TOOLS,
  isA2uiSupportedTool,
  buildA2uiSurfaceTemplate,
  buildA2uiToolResultMeta,
  type A2uiSupportedTool,
} from './surface-builder.js';
