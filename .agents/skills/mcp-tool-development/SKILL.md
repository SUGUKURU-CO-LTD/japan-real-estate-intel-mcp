---
name: mcp-tool-development
description: Guidelines and step-by-step instructions for adding or modifying MCP tools in the Japan Real Estate Intel MCP project.
---
# MCP Tool Development Skill

Use this skill when adding, modifying, or debugging MCP tools in this codebase.

## Architecture Notes (`@modelcontextprotocol/server` v2 + `@modelcontextprotocol/ext-apps`)

- Official SDK imports:
  - Server primitives: `McpServer`, `ResourceTemplate`, `completable` from `@modelcontextprotocol/server`
  - UI App tools/resources: `registerAppTool`, `registerAppResource`, `RESOURCE_MIME_TYPE` from `@modelcontextprotocol/ext-apps/server`
  - Client/InMemory test harness: `Client`, `InMemoryTransport` from `@modelcontextprotocol/client`
- Note: Prefer keeping the consolidated **16-tool** surface (`analyze_area`, `check_zoning`, `forecast_market_trend`, etc.) rather than proliferating single-purpose tools unless specifically requested.

## Step-by-Step Tool Creation / Modification Workflow

1. **Define Schema (`src/schemas.ts`)**:
   Declare both Zod input (`*Input`) and output (`*Output`) schemas. Prefer `outputModeField` (`'compact'` default | `'full'`) when returning large Markdown reports.

2. **Implement Logic (`src/tools/<tool_name>.ts` or `src/analysis/<module>.ts`)**:
   - Always resolve prefectures via `resolvePrefecture()` and load datasets through `getLoader(prefKey)`.
   - Include `attribution: ATTRIBUTION`.
   - Use `.js` extensions on all local ESM imports and structured `logger` from `../logger.js` (`no-console`).

3. **Register in `src/server.ts`**:
   - Use `registerAppTool` when the tool renders an inline widget or the dashboard UI (`_meta: { ui: { resourceUri: DASHBOARD_URI } }`), or `server.registerTool` for pure data tools (`search`, `fetch`).
   - Supply `title`, bilingual `description` (`"English description. | 日本語説明。"`), `inputSchema`, `outputSchema`, `annotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`), and wrap execution with `withErrorHandling(...)` + `applyOutputMode(...)`.

4. **Update Access Tiers & Registry Metadata**:
   - Add the tool name to `FREE_TOOLS` or `ALL_TOOLS` in `src/tiers.ts`.
   - Keep `_meta["io.modelcontextprotocol.registry/publisher-provided"].tools` in `server.json` (`2025-12-11` schema) synchronized with the runtime tool list.

5. **Add Tests & Validate**:
   - Update `tests/output_schemas.test.ts` and add unit tests under `tests/`.
   - Run `pnpm run lint`, `pnpm run lint:eslint`, and `pnpm run test`.
