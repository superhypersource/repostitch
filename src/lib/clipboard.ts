/**
 * Shared clipboard helper.
 * Reports success only when navigator.clipboard.writeText resolves cleanly,
 * and returns a plain-language fallback message when clipboard access is blocked.
 */

export interface ClipboardCopyResult {
  ok: boolean;
  error?: string;
}

export async function copyTextToClipboard(text: string): Promise<ClipboardCopyResult> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    return {
      ok: false,
      error: 'Automatic copy is unavailable in this browser. Select and copy the text below instead.',
    };
  }

  try {
    await navigator.clipboard.writeText(text);
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Could not access the clipboard. Select and copy the text below instead.',
    };
  }
}
