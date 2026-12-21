import { describe, expect, it } from 'vitest';
import {
  buildContactMailtoUrl,
  DIRECT_CHANNELS,
  formatContactPlainText,
  getContactFallbackEmail,
  MAX_MAILTO_URL_LENGTH,
} from './contactFallback';

describe('contactFallback helpers', () => {
  it('routes mailto recipients by intent', () => {
    expect(getContactFallbackEmail('security')).toBe('security@repostitch.dev');
    expect(getContactFallbackEmail('careers')).toBe('careers@repostitch.dev');
    expect(getContactFallbackEmail('enterprise')).toBe('hello@repostitch.dev');
    expect(getContactFallbackEmail('support')).toBe('hello@repostitch.dev');
    expect(getContactFallbackEmail('default')).toBe('hello@repostitch.dev');
  });

  it('builds a prefilled mailto URL with subject and body for each intent', () => {
    const url = buildContactMailtoUrl({
      name: 'Ada Lovelace',
      email: 'ada@acmelabs.io',
      company: 'Acme Labs',
      teamSize: '51-200',
      intent: 'enterprise',
      message: 'Looking for SSO, SCIM, and a self-hosted proof of concept.',
    });

    expect(url.startsWith('mailto:hello@repostitch.dev?subject=')).toBe(true);
    const parsed = new URL(url);
    expect(parsed.searchParams.get('subject')).toBe('Enterprise sales — Acme Labs');
    expect(parsed.searchParams.get('body')).toContain('Name: Ada Lovelace');
    expect(parsed.searchParams.get('body')).toContain('Work email: ada@acmelabs.io');
    expect(parsed.searchParams.get('body')).toContain('Company: Acme Labs');
    expect(parsed.searchParams.get('body')).toContain('Team size: 51-200');
    expect(parsed.searchParams.get('body')).toContain(
      'Looking for SSO, SCIM, and a self-hosted proof of concept.'
    );
  });

  it('keeps mailto URLs strictly under 1,800 encoded characters while preserving full copy text', () => {
    const longMessage = 'Enterprise architecture requirement with UTF-8 🚀 & special chars. '.repeat(
      120
    );
    const draft = {
      name: 'Ada Lovelace',
      email: 'ada@acmelabs.io',
      company: 'Acme Labs',
      teamSize: '201-1000',
      intent: 'security',
      message: longMessage,
    };

    const url = buildContactMailtoUrl(draft);
    expect(url.startsWith('mailto:security@repostitch.dev?')).toBe(true);
    expect(url.length).toBeLessThan(1800);
    expect(url.length).toBeLessThanOrEqual(MAX_MAILTO_URL_LENGTH);

    const parsed = new URL(url);
    expect(parsed.searchParams.get('body')).toContain('[Truncated — use "Copy message" for full text]');

    const fullText = formatContactPlainText(draft);
    expect(fullText).toContain(longMessage.trim());
    expect(fullText).not.toContain('[Truncated');
  });

  it('defines all four direct channels with valid mailto or https targets', () => {
    expect(DIRECT_CHANNELS).toHaveLength(4);
    expect(DIRECT_CHANNELS.map((c) => c.href)).toEqual([
      'mailto:hello@repostitch.dev',
      'mailto:security@repostitch.dev',
      'mailto:careers@repostitch.dev',
      'https://github.com/superhypersource/repostitch',
    ]);
    expect(DIRECT_CHANNELS[3].external).toBe(true);
  });
});
