import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyTextToClipboard } from './clipboard';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('copyTextToClipboard', () => {
  it('returns ok: true when navigator.clipboard.writeText resolves', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    const result = await copyTextToClipboard('https://repostitch.dev/run/demo');
    expect(result).toEqual({ ok: true });
    expect(writeText).toHaveBeenCalledWith('https://repostitch.dev/run/demo');
  });

  it('returns ok: false with a user-facing error when writeText rejects', async () => {
    const writeText = vi.fn().mockRejectedValue(new DOMException('Permission denied', 'NotAllowedError'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    const result = await copyTextToClipboard('secret-snippet');
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
    expect(result.error).not.toMatch(/NotAllowedError|DOMException|stack/i);
  });

  it('returns ok: false when clipboard API is unavailable', async () => {
    vi.stubGlobal('navigator', {});

    const result = await copyTextToClipboard('fallback-text');
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
  });
});
