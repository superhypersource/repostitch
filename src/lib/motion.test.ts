import { afterEach, describe, expect, it, vi } from 'vitest';
import { getScrollBehavior } from './motion';

describe('getScrollBehavior', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns "auto" when prefers-reduced-motion: reduce matches', () => {
    vi.stubGlobal('window', {
      matchMedia: vi.fn().mockImplementation((query: string) => ({
        matches: query === '(prefers-reduced-motion: reduce)',
      })),
    });

    expect(getScrollBehavior()).toBe('auto');
  });

  it('returns "smooth" when prefers-reduced-motion: reduce does not match', () => {
    vi.stubGlobal('window', {
      matchMedia: vi.fn().mockImplementation(() => ({
        matches: false,
      })),
    });

    expect(getScrollBehavior()).toBe('smooth');
  });

  it('returns "smooth" when matchMedia is unavailable', () => {
    vi.stubGlobal('window', {});

    expect(getScrollBehavior()).toBe('smooth');
  });

  it('returns "smooth" when window is undefined', () => {
    vi.stubGlobal('window', undefined);

    expect(getScrollBehavior()).toBe('smooth');
  });
});
