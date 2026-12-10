import type { App } from '@modelcontextprotocol/ext-apps';

export interface OpenAiSafeArea {
  insets?: {
    top?: number;
    bottom?: number;
    left?: number;
    right?: number;
  };
}

export interface OpenAiGlobals {
  theme?: 'light' | 'dark';
  locale?: string;
  displayMode?: 'inline' | 'fullscreen' | 'pip';
  maxHeight?: number;
  safeArea?: OpenAiSafeArea;
  toolInput?: Record<string, unknown> | null;
  toolOutput?: Record<string, unknown> | null;
  toolResponseMetadata?: Record<string, unknown> | null;
  widgetState?: Record<string, unknown> | null;
  callTool?: (name: string, args?: Record<string, unknown>) => Promise<unknown>;
  sendFollowUpMessage?: (opts: { prompt: string; scrollToBottom?: boolean }) => Promise<unknown>;
  requestDisplayMode?: (opts: { mode: 'inline' | 'fullscreen' | 'pip' }) => Promise<{ mode?: string }>;
  setWidgetState?: (state: Record<string, unknown>) => Promise<void> | void;
  notifyIntrinsicHeight?: (height: number) => Promise<void> | void;
  openExternal?: (opts: { href: string }) => Promise<void> | void;
}

declare global {
  interface Window {
    openai?: OpenAiGlobals;
  }
}

export interface HostEnvState {
  theme?: 'light' | 'dark';
  locale?: string;
  displayMode?: 'inline' | 'fullscreen' | 'pip';
  maxHeight?: number;
  safeAreaInsets?: { top: number; right: number; bottom: number; left: number };
}

export function getOpenAiGlobal(): OpenAiGlobals | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.openai;
}

export function readOpenAiEnvState(): HostEnvState {
  const oai = getOpenAiGlobal();
  if (!oai) return {};
  const next: HostEnvState = {};
  if (oai.theme === 'light' || oai.theme === 'dark') {
    next.theme = oai.theme;
  }
  if (typeof oai.locale === 'string' && oai.locale.trim().length > 0) {
    next.locale = oai.locale;
  }
  if (oai.displayMode === 'inline' || oai.displayMode === 'fullscreen' || oai.displayMode === 'pip') {
    next.displayMode = oai.displayMode;
  }
  if (typeof oai.maxHeight === 'number' && oai.maxHeight > 0) {
    next.maxHeight = oai.maxHeight;
  }
  const insets = oai.safeArea?.insets;
  if (insets) {
    next.safeAreaInsets = {
      top: Number(insets.top ?? 0),
      right: Number(insets.right ?? 0),
      bottom: Number(insets.bottom ?? 0),
      left: Number(insets.left ?? 0),
    };
  }
  return next;
}

export function readCurrentDisplayMode(
  app: App | null | undefined,
  envDisplayMode?: 'inline' | 'fullscreen' | 'pip',
): 'inline' | 'fullscreen' | 'pip' | undefined {
  const mcpMode = app?.getHostContext()?.displayMode;
  if (mcpMode === 'inline' || mcpMode === 'fullscreen' || mcpMode === 'pip') {
    return mcpMode;
  }
  if (envDisplayMode) return envDisplayMode;
  const oaiMode = getOpenAiGlobal()?.displayMode;
  return oaiMode === 'inline' || oaiMode === 'fullscreen' || oaiMode === 'pip'
    ? oaiMode
    : undefined;
}

export function hostNotifyIntrinsicHeight(height: number): void {
  if (!Number.isFinite(height) || height <= 0) return;
  const oai = getOpenAiGlobal();
  if (typeof oai?.notifyIntrinsicHeight === 'function') {
    try {
      void oai.notifyIntrinsicHeight(Math.ceil(height));
    } catch {
      // Ignore host errors when reporting intrinsic height
    }
  }
}

/**
 * Explicitly synchronizes `data-theme` and CSS `color-scheme` on `<html>` so
 * both light/dark custom properties and native controls (scrollbars, range sliders)
 * adapt accurately even inside Safari iframes where `prefers-color-scheme` does
 * not inherit from the embedding document.
 */
export function applyDocumentThemeState(theme?: 'light' | 'dark'): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') {
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
  }
}

export function canHostSendMessage(app: App | null | undefined): boolean {
  return Boolean(app?.getHostCapabilities()?.message || getOpenAiGlobal()?.sendFollowUpMessage);
}

export function canHostCallTool(app: App | null | undefined): boolean {
  return Boolean(app?.getHostCapabilities()?.serverTools || getOpenAiGlobal()?.callTool);
}

export function canHostToggleFullscreen(app: App | null | undefined): boolean {
  const modes = app?.getHostContext()?.availableDisplayModes;
  if (Array.isArray(modes) && modes.includes('fullscreen')) return true;
  return Boolean(getOpenAiGlobal()?.requestDisplayMode);
}

export async function hostSendMessage(
  app: App | null | undefined,
  text: string,
): Promise<boolean> {
  if (app && app.getHostCapabilities()?.message) {
    try {
      await app.sendMessage({
        role: 'user',
        content: [{ type: 'text', text }],
      });
      return true;
    } catch {
      // fall through to window.openai
    }
  }
  const oai = getOpenAiGlobal();
  if (oai?.sendFollowUpMessage) {
    try {
      await oai.sendFollowUpMessage({ prompt: text, scrollToBottom: true });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export async function hostCallTool(
  app: App | null | undefined,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown | null> {
  if (app && app.getHostCapabilities()?.serverTools) {
    try {
      return await app.callServerTool({ name, arguments: args });
    } catch {
      // fall through
    }
  }
  const oai = getOpenAiGlobal();
  if (oai?.callTool) {
    try {
      return await oai.callTool(name, args);
    } catch {
      return null;
    }
  }
  return null;
}

export async function hostRequestDisplayMode(
  app: App | null | undefined,
  mode: 'inline' | 'fullscreen' | 'pip',
): Promise<string | null> {
  if (app) {
    try {
      const res = await app.requestDisplayMode({ mode });
      return res.mode;
    } catch {
      // fall through
    }
  }
  const oai = getOpenAiGlobal();
  if (oai?.requestDisplayMode) {
    try {
      const res = await oai.requestDisplayMode({ mode });
      return res?.mode ?? mode;
    } catch {
      return null;
    }
  }
  return null;
}

export async function hostUpdateContext(
  app: App | null | undefined,
  state: Record<string, unknown>,
): Promise<void> {
  if (app && app.getHostCapabilities()?.updateModelContext) {
    try {
      await app.updateModelContext({
        content: [{ type: 'text', text: JSON.stringify(state) }],
        structuredContent: state,
      });
      return;
    } catch {
      // fall through
    }
  }
  const oai = getOpenAiGlobal();
  if (oai?.setWidgetState) {
    try {
      await oai.setWidgetState(state);
    } catch {
      // ignore host rejection
    }
  }
}
