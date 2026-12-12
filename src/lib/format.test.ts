import { afterEach, describe, expect, it, vi } from 'vitest';
import { escapeHtml, nowTime, relativeTime } from './format';

afterEach(() => {
  vi.useRealTimers();
});

describe('relativeTime', () => {
  it('clamps sub-minute and future timestamps to 1m ago', () => {
    const now = new Date('2026-06-15T12:00:00.000Z');
    vi.useFakeTimers();
    vi.setSystemTime(now);

    expect(relativeTime('2026-06-15T12:00:00.000Z')).toBe('1m ago');
    expect(relativeTime('2026-06-15T11:59:40.000Z')).toBe('1m ago');
    expect(relativeTime('2026-06-15T12:05:00.000Z')).toBe('1m ago');
  });

  it('formats minute, hour, and day ranges', () => {
    const now = new Date('2026-06-15T12:00:00.000Z');
    vi.useFakeTimers();
    vi.setSystemTime(now);

    expect(relativeTime('2026-06-15T11:45:00.000Z')).toBe('15m ago');
    expect(relativeTime('2026-06-15T07:00:00.000Z')).toBe('5h ago');
    expect(relativeTime('2026-06-03T12:00:00.000Z')).toBe('12d ago');
  });

  it('falls back to localized date string for timestamps 30+ days old', () => {
    const now = new Date('2026-06-15T12:00:00.000Z');
    vi.useFakeTimers();
    vi.setSystemTime(now);

    const oldIso = '2026-04-01T12:00:00.000Z';
    expect(relativeTime(oldIso)).toBe(new Date(oldIso).toLocaleDateString());
  });
});

describe('nowTime', () => {
  it('returns current time formatted as HH:MM:SS', () => {
    const fixed = new Date('2026-06-15T09:04:07.000Z');
    vi.useFakeTimers();
    vi.setSystemTime(fixed);

    const formatted = nowTime();
    expect(formatted).toMatch(/^\d{2}:\d{2}:\d{2}$/);
    expect(formatted).toBe(fixed.toTimeString().slice(0, 8));
  });
});

describe('escapeHtml', () => {
  it('escapes HTML special characters', () => {
    expect(escapeHtml('&')).toBe('&amp;');
    expect(escapeHtml('<')).toBe('&lt;');
    expect(escapeHtml('>')).toBe('&gt;');
    expect(escapeHtml('"')).toBe('&quot;');
    expect(escapeHtml('<div class="a & b">hello</div>')).toBe(
      '&lt;div class=&quot;a &amp; b&quot;&gt;hello&lt;/div&gt;',
    );
  });

  it('leaves plain text unchanged', () => {
    expect(escapeHtml('RepoStitch Workspace 2026')).toBe('RepoStitch Workspace 2026');
    expect(escapeHtml('')).toBe('');
  });
});
