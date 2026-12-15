import { describe, expect, it } from 'vitest';
import { buildExportIndexHtml, buildExportProjectFiles, escapeHtml } from './ExportShareModal';
import { useStitchStore } from '../../store/useStitchStore';

describe('ExportShareModal HTML escaping', () => {
  it('escapes HTML special characters and handles null, undefined, and non-string values', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(404)).toBe('404');
    expect(escapeHtml(`& < > " '`)).toBe('&amp; &lt; &gt; &quot; &#39;');
  });

  it('escapes productName in exported index.html title while preserving Unicode', () => {
    const breakoutHtml = buildExportIndexHtml('Demo</title><meta name="canary" content="injected">');
    expect(breakoutHtml).not.toContain('</title><meta name="canary" content="injected">');
    expect(breakoutHtml).toContain(
      '<title>Demo&lt;/title&gt;&lt;meta name=&quot;canary&quot; content=&quot;injected&quot;&gt;</title>'
    );

    const unicodeHtml = buildExportIndexHtml(`Café & "Studio" '26 — 🚀`);
    expect(unicodeHtml).toContain('<title>Café &amp; &quot;Studio&quot; &#39;26 — 🚀</title>');
  });

  it('synthesizes missing surfaces and emits all five screens/<surface>.html files on export', async () => {
    useStitchStore.setState({ surfaceMode: 'dashboard' });
    await useStitchStore.getState().ensureWorkspaceInitialized();

    const preExportState = useStitchStore.getState();
    expect(preExportState.htmlVersions.dashboard).toHaveLength(1);
    expect(preExportState.htmlVersions.landing).toHaveLength(0);
    expect(preExportState.htmlVersions.mobile).toHaveLength(0);
    expect(preExportState.htmlVersions.onboarding).toHaveLength(0);
    expect(preExportState.htmlVersions.pricing).toHaveLength(0);

    const files = await buildExportProjectFiles({
      projectTitle: preExportState.projectTitle,
      slugifiedTitle: 'repostitch-export-test',
      workspaceRepos: preExportState.workspaceRepos,
      productBlueprint: preExportState.productBlueprint,
      surfaceMode: preExportState.surfaceMode,
      includeDockerBundle: false,
    });

    const paths = new Set(files.map((f) => f.path));
    expect(paths.has('stitched-design.html')).toBe(true);
    for (const surface of ['landing', 'dashboard', 'mobile', 'onboarding', 'pricing'] as const) {
      const screenPath = `screens/${surface}.html`;
      expect(paths.has(screenPath)).toBe(true);
      const file = files.find((f) => f.path === screenPath);
      expect(file?.content.length).toBeGreaterThan(200);
    }
  });
});
