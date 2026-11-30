---
name: ui-widget-development
description: Instructions for modifying, testing, and building the inline MCP Apps tool widgets and interactive 2D Leaflet dashboard.
---
# UI Widget Development Skill

Use this skill when modifying the user interface under `ui-src/`. The UI is a **React + Vite + TypeScript** app compiled via `vite-plugin-singlefile` into one MCP Apps resource (`ui/dashboard.html`) backed by `@modelcontextprotocol/ext-apps`.

## Architecture Overview (Inline-First + On-Demand 2D Map)

- `ui-src/src/main.tsx` — React entry point mounting `AppShell`.
- `ui-src/src/app/AppShell.tsx` — Root component:
  - Uses `useApp()` and `useHostStyles()` from `@modelcontextprotocol/ext-apps/react`.
  - Attaches listeners via `createdApp.addEventListener('toolinput' | 'toolresult' | 'toolcancelled' | 'hostcontextchanged', ...)`.
  - When a tool with a registered widget executes (e.g. `analyze_area`, `review_purchase_recommendation`), renders **only the lightweight inline widget card** (`WidgetOverlay variant="inline"`, `body.rei-inline-mode`) so chat threads stay fast and uncluttered.
  - Mounts `MapView` (2D Leaflet) **on demand** when `open_map_dashboard` is called or when the user clicks **「🗺️ 地図で開く」**.
- `ui-src/src/views/MapView.tsx` & `ui-src/src/core/dashboard-core.ts` — 2D Leaflet map with **6 verified layers** (`land_price`, `flood_risk`, `population`, `transport`, `commercial_facilities`, `medical_facilities`), 10-prefecture switcher, side-by-side prefecture comparison mode, and a 3-section insight panel.
- `ui-src/src/utils/safeStorage.ts` — Use `safeGetItem` / `safeSetItem` instead of raw `localStorage` so strict MCP host `iframe` sandboxes never throw `SecurityError`.
- `ui-src/src/bridge/legacyBridgeShim.ts` & `ui-src/src/bridge/toolResult.ts` — Connects `window.__mcpBridge` to the official `App` instance and normalizes `structuredContent` / `isError` payloads.
- `ui-src/src/widgets/` — Declarative `WidgetConfig` cards rendered via `AutoWidget.tsx` across 12 UI tools (`configs/*.ts` + `registry.ts`) with client-side CSV/PNG export (`WidgetOverlay.tsx`).

## Key Rules

- Never edit `ui/dashboard.html` directly — rebuild with `pnpm run build:ui`.
- Never reintroduce CDN `<script>` tags, `localStorage` direct access, `alert()`, `location.reload()`, or external 3D/PWA service workers.
- Style variables in `ui-src/src/styles/dashboard.css` inherit MCP Apps host CSS tokens (`--color-background-primary`, `--color-text-primary`, etc.) with dark defaults.
- Any new browser-fetched tile/API domain must be added to `DASHBOARD_CSP` in `src/server.ts`.

## Verification

1. `pnpm run lint:ui` (`tsc -p ui-src/tsconfig.json`)
2. `pnpm run lint:eslint` (includes `ui-src/src/**/*.{ts,tsx}`)
3. `pnpm run build:ui`
4. `pnpm run test` (includes `tests/mcp_apps.test.ts` & `tests/ui_widgets.test.ts`)
5. `pnpm run verify:ui` (Playwright headless Chromium smoke test in `scripts/verify-dashboard-smoke.mjs`)
