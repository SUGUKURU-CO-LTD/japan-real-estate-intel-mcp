import type { App } from '@modelcontextprotocol/ext-apps';

export interface LegacyMcpBridge {
  callServerTool: (name: string, args?: Record<string, unknown>) => Promise<unknown>;
  updateContext: (data: Record<string, unknown>) => Promise<unknown>;
  sendMessage: (text: string) => Promise<unknown>;
  readonly connected: boolean;
  readonly hostCapabilities: unknown;
}

declare global {
  interface Window {
    __mcpBridge?: LegacyMcpBridge;
  }
}

let sharedConnectedFlag = { value: false };

export function installLegacyBridgeShim(app: App): void {
  sharedConnectedFlag = { value: false };
  const connectedRef = sharedConnectedFlag;

  const shim: LegacyMcpBridge = {
    async callServerTool(name, args) {
      if (connectedRef.value && !app.getHostCapabilities()?.serverTools) {
        return {
          isError: true,
          content: [{ type: 'text', text: 'serverTools not supported by host' }],
        };
      }
      const payloadArgs: Record<string, unknown> = { ...(args ?? {}) };
      const result = await app.callServerTool({ name, arguments: payloadArgs });
      return result;
    },
    async updateContext(data) {
      if (!app.getHostCapabilities()?.updateModelContext) {
        return { ok: false, reason: 'updateModelContext not supported by host' };
      }
      const contextData: Record<string, unknown> = { ...(data ?? {}) };
      try {
        await app.updateModelContext({
          content: [{ type: 'text', text: JSON.stringify(contextData) }],
        });
        return { ok: true };
      } catch {
        return { ok: false, reason: 'update-model-context rejected' };
      }
    },
    async sendMessage(text) {
      if (!app.getHostCapabilities()?.message) {
        return { ok: false, reason: 'message not supported by host' };
      }
      try {
        const result = await app.sendMessage({ role: 'user', content: [{ type: 'text', text }] });
        return result;
      } catch {
        return { ok: false, reason: 'ui/message rejected' };
      }
    },
    get connected() {
      return connectedRef.value;
    },
    get hostCapabilities() {
      return app.getHostCapabilities();
    },
  };

  window.__mcpBridge = shim;
}

/** AppShell が `useApp` の `isConnected` 遷移をこの関数経由でシムに反映する。 */
export function setLegacyBridgeConnected(value: boolean): void {
  sharedConnectedFlag.value = value;
}
