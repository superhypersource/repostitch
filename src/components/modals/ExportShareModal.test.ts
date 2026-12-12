import { describe, expect, it } from 'vitest';
import {
  auditExportedProjectFiles,
  buildExportIndexCss,
  buildExportIndexHtml,
  buildExportTailwindConfig,
  escapeHtml,
} from './ExportShareModal';

describe('ExportShareModal HTML escaping and token compliance', () => {
  it('escapes HTML special characters and handles null, undefined, and non-string values', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(404)).toBe('404');
    expect(escapeHtml(`& < > " '`)).toBe('&amp; &lt; &gt; &quot; &#39;');
  });

  it('escapes productName in exported index.html title while preserving Unicode and semantic token classes', () => {
    const breakoutHtml = buildExportIndexHtml('Demo</title><meta name="canary" content="injected">');
    expect(breakoutHtml).not.toContain('</title><meta name="canary" content="injected">');
    expect(breakoutHtml).toContain(
      '<title>Demo&lt;/title&gt;&lt;meta name=&quot;canary&quot; content=&quot;injected&quot;&gt;</title>'
    );
    expect(breakoutHtml).toContain('bg-background text-on-background');
    expect(breakoutHtml).not.toContain('#09090B');
    expect(breakoutHtml).not.toContain('#FAFAFA');

    const unicodeHtml = buildExportIndexHtml(`Café & "Studio" '26 — 🚀`);
    expect(unicodeHtml).toContain('<title>Café &amp; &quot;Studio&quot; &#39;26 — 🚀</title>');
  });

  it('exports Tailwind config referencing @superhypersource/tokens preset and CSS importing tokens.css', () => {
    const tailwindConfig = buildExportTailwindConfig();
    expect(tailwindConfig).toContain('./design/tokens/tailwind.preset.js');
    expect(tailwindConfig).toContain('presets: [shsTokensPreset]');

    const indexCss = buildExportIndexCss();
    expect(indexCss).toContain("../design/tokens/tokens.css");
  });

  it('blocks PR export when hardcoded hex or legacy --rs-* tokens are present, and passes compliant bundles', () => {
    const failingAudit = auditExportedProjectFiles([
      { path: 'index.html', content: '<body class="bg-[#09090B] text-[#FAFAFA]"></body>' },
      { path: 'src/index.css', content: ':root { --rs-bg: #111111; }' },
    ]);
    expect(failingAudit.passed).toBe(false);
    expect(failingAudit.violations.some((v) => v.rule === 'no-hardcoded-hex')).toBe(true);
    expect(failingAudit.violations.some((v) => v.rule === 'no-legacy-rs-tokens')).toBe(true);

    const passingAudit = auditExportedProjectFiles([
      { path: 'index.html', content: buildExportIndexHtml('SuperStudio') },
      { path: 'tailwind.config.js', content: buildExportTailwindConfig() },
      { path: 'src/index.css', content: buildExportIndexCss() },
      { path: 'design/tokens/tokens.css', content: ':root { --shs-color-surface-void: #000000; }' },
    ]);
    expect(passingAudit.passed).toBe(true);
    expect(passingAudit.violations).toEqual([]);
  });
});
