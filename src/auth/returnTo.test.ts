import { describe, expect, it } from 'vitest';
import {
  buildAuthSwitchUrl,
  buildPostAuthRedirect,
  getUserInitials,
  normalizeAuthIntent,
  validateReturnTo,
} from './returnTo';

describe('validateReturnTo', () => {
  it('accepts safe relative paths with optional query and hash', () => {
    expect(validateReturnTo('/workspace')).toBe('/workspace');
    expect(validateReturnTo('/workspace?view=split#s=abc')).toBe('/workspace?view=split#s=abc');
    expect(validateReturnTo('/pricing')).toBe('/pricing');
    expect(validateReturnTo('  /workspace  ')).toBe('/workspace');
  });

  it('rejects external, protocol-relative, backslash, and malformed URLs', () => {
    expect(validateReturnTo('https://evil.com/workspace')).toBe('/dashboard');
    expect(validateReturnTo('http://evil.com')).toBe('/dashboard');
    expect(validateReturnTo('//evil.com')).toBe('/dashboard');
    expect(validateReturnTo('///evil.com')).toBe('/dashboard');
    expect(validateReturnTo('/\\evil.com')).toBe('/dashboard');
    expect(validateReturnTo('javascript:alert(1)')).toBe('/dashboard');
    expect(validateReturnTo('workspace')).toBe('/dashboard');
    expect(validateReturnTo('/workspace\r\nSet-Cookie: a=1')).toBe('/dashboard');
    expect(validateReturnTo('')).toBe('/dashboard');
    expect(validateReturnTo(null)).toBe('/dashboard');
    expect(validateReturnTo(undefined)).toBe('/dashboard');
  });
});

describe('buildPostAuthRedirect', () => {
  it('preserves intent=save on validated returnTo paths', () => {
    expect(buildPostAuthRedirect('/workspace', 'save')).toBe('/workspace?intent=save');
    expect(buildPostAuthRedirect('/workspace?view=split', 'save')).toBe(
      '/workspace?view=split&intent=save'
    );
    expect(buildPostAuthRedirect('/workspace', null)).toBe('/workspace');
    expect(buildPostAuthRedirect('/workspace', 'unknown')).toBe('/workspace');
  });

  it('falls back safely to /dashboard without intent when returnTo is invalid or absent', () => {
    expect(buildPostAuthRedirect('//evil.com', 'save')).toBe('/dashboard');
    expect(buildPostAuthRedirect('https://evil.com', 'save')).toBe('/dashboard');
    expect(buildPostAuthRedirect(null, 'save')).toBe('/dashboard');
  });
});

describe('buildAuthSwitchUrl', () => {
  it('preserves returnTo, intent, and plan when switching between /signup and /login', () => {
    const params = new URLSearchParams('returnTo=/workspace&intent=save&plan=pro');
    expect(buildAuthSwitchUrl('/login', params)).toBe(
      '/login?returnTo=%2Fworkspace&intent=save&plan=pro'
    );
    expect(buildAuthSwitchUrl('/signup', params)).toBe(
      '/signup?returnTo=%2Fworkspace&intent=save&plan=pro'
    );
  });

  it('drops unsafe returnTo and unknown params', () => {
    const params = new URLSearchParams('returnTo=//evil.com&intent=hack&plan=enterprise');
    expect(buildAuthSwitchUrl('/login', params)).toBe('/login');
  });
});

describe('normalizeAuthIntent & getUserInitials', () => {
  it('normalizes intent strictly to save or null', () => {
    expect(normalizeAuthIntent('save')).toBe('save');
    expect(normalizeAuthIntent('other')).toBeNull();
    expect(normalizeAuthIntent(null)).toBeNull();
  });

  it('computes user initials without hardcoded fallback', () => {
    expect(getUserInitials('Ada Lovelace')).toBe('AL');
    expect(getUserInitials('Demo Builder')).toBe('DB');
    expect(getUserInitials('Grace')).toBe('GR');
    expect(getUserInitials('   ')).toBe('U');
    expect(getUserInitials(null)).toBe('U');
  });
});
