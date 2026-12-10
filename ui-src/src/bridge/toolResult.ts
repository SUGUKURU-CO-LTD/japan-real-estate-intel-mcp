import type { CallToolResult } from '@modelcontextprotocol/client';
import type { A2uiToolResultMeta } from '../a2ui/types';

/**
 * ツール結果(content/structuredContent)をダッシュボードが消費しやすい単一オブジェクトに正規化する。
 * `isError: true` の場合はエラーメッセージを取り出し明示的なエラーオブジェクトを返す。
 */
export function mergeToolResult(
  result: (CallToolResult & { result?: unknown }) | Record<string, unknown> | undefined | null,
): Record<string, unknown> | null {
  if (!result || typeof result !== 'object') return null;
  const rec = result as Record<string, unknown>;
  const structured = rec.structuredContent;
  const content = rec.content;
  let textPart: string | null = null;
  if (Array.isArray(content)) {
    for (const block of content) {
      if (
        block &&
        typeof block === 'object' &&
        'type' in block &&
        (block as { type?: unknown }).type === 'text' &&
        'text' in block
      ) {
        textPart = String((block as { text: unknown }).text);
        break;
      }
    }
  }
  if (!textPart && typeof rec.result === 'string') {
    textPart = rec.result;
  }

  if (rec.isError === true) {
    return {
      __isError: true,
      errorMessage: textPart ?? 'ツールの実行中にエラーが発生しました。',
    };
  }

  const merged: Record<string, unknown> = {};
  if (textPart) {
    try {
      const parsed: unknown = JSON.parse(textPart);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        Object.assign(merged, parsed as Record<string, unknown>);
      }
    } catch {
      // Not JSON — fall through to structuredContent / rawText below.
    }
  }
  if (rec.result && typeof rec.result === 'object' && !Array.isArray(rec.result)) {
    Object.assign(merged, rec.result as Record<string, unknown>);
  }
  if (structured && typeof structured === 'object' && !Array.isArray(structured)) {
    Object.assign(merged, structured as Record<string, unknown>);
  }
  if (textPart && Object.keys(merged).length === 0) {
    merged.rawText = textPart;
  }
  return Object.keys(merged).length > 0 ? merged : null;
}

/**
 * Extracts a validated A2UI v0.9 payload from `CallToolResult._meta["org.a2ui/ui"]`,
 * `window.openai.toolResponseMetadata["org.a2ui/ui"]`, or `window.openai.callTool` `meta`.
 */
export function extractA2uiPayload(
  metaSource: unknown,
): A2uiToolResultMeta | null {
  if (!metaSource || typeof metaSource !== 'object') return null;
  const rec = metaSource as Record<string, unknown>;
  const metaObj =
    '_meta' in rec && rec._meta && typeof rec._meta === 'object'
      ? (rec._meta as Record<string, unknown>)
      : 'meta' in rec && rec.meta && typeof rec.meta === 'object'
        ? (rec.meta as Record<string, unknown>)
        : rec;
  const candidate = metaObj['org.a2ui/ui'];
  if (!candidate || typeof candidate !== 'object') return null;
  const a2ui = candidate as Partial<A2uiToolResultMeta>;
  if (
    a2ui.version === 'v0.9' &&
    typeof a2ui.surfaceId === 'string' &&
    Array.isArray(a2ui.messages) &&
    a2ui.messages.length > 0
  ) {
    return a2ui as A2uiToolResultMeta;
  }
  return null;
}
