import type { CallToolResult } from '@modelcontextprotocol/client';

/**
 * ツール結果(content/structuredContent)をダッシュボードが消費しやすい単一オブジェクトに正規化する。
 * `isError: true` の場合はエラーメッセージを取り出し明示的なエラーオブジェクトを返す。
 */
export function mergeToolResult(
  result: CallToolResult | undefined | null,
): Record<string, unknown> | null {
  if (!result) return null;
  const structured = result.structuredContent;
  const content = result.content;
  let textPart: string | null = null;
  if (Array.isArray(content)) {
    for (const block of content) {
      if (
        block &&
        typeof block === 'object' &&
        'type' in block &&
        block.type === 'text' &&
        'text' in block
      ) {
        textPart = String((block as { text: unknown }).text);
        break;
      }
    }
  }

  if (result.isError) {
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
  if (structured && typeof structured === 'object' && !Array.isArray(structured)) {
    Object.assign(merged, structured as Record<string, unknown>);
  }
  if (textPart && Object.keys(merged).length === 0) {
    merged.rawText = textPart;
  }
  return Object.keys(merged).length > 0 ? merged : null;
}
