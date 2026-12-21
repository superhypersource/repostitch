import { describe, expect, it } from 'vitest';
import { buildExportIndexHtml, escapeHtml } from './ExportShareModal';

describe('ExportShareModal HTML escaping', () => {
  it('escapes HTML special characters and handles null, undefined, and non-string values', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(404)).toBe('404');
    expect(escapeHtml(`& < > " '`)).toBe('&amp; &lt; &gt; &quot; &#39;');
  });

  it('escapes productName in exported index.html title while preserving Unicode', () => {
    const breakoutHtml = buildExportIndexHtml(
      'Demo</title><meta name="canary" content="injected">',
    );
    expect(breakoutHtml).not.toContain('</title><meta name="canary" content="injected">');
    expect(breakoutHtml).toContain(
      '<title>Demo&lt;/title&gt;&lt;meta name=&quot;canary&quot; content=&quot;injected&quot;&gt;</title>',
    );

    const unicodeHtml = buildExportIndexHtml(`Café & "Studio" '26 — 🚀`);
    expect(unicodeHtml).toContain('<title>Café &amp; &quot;Studio&quot; &#39;26 — 🚀</title>');
  });
});
