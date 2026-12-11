import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from './Dialog';

const modalSources = import.meta.glob<string>(
  '../../components/modals/*.tsx',
  { query: '?raw', import: 'default', eager: true }
);

describe('Dialog primitive', () => {
  it('generates unique useId-based aria-labelledby and aria-describedby IDs', () => {
    const html = renderToStaticMarkup(
      <>
        <Dialog open onClose={vi.fn()} title="First dialog" description="First description">
          <p>First body</p>
        </Dialog>
        <Dialog open onClose={vi.fn()} title="Second dialog" description="Second description">
          <p>Second body</p>
        </Dialog>
      </>
    );

    expect(html).not.toContain('id="dialog-title"');
    expect(html).not.toContain('id="dialog-description"');

    const labelledByMatches = [...html.matchAll(/aria-labelledby="([^"]+)"/g)].map((m) => m[1]);
    const describedByMatches = [...html.matchAll(/aria-describedby="([^"]+)"/g)].map((m) => m[1]);

    expect(labelledByMatches).toHaveLength(2);
    expect(describedByMatches).toHaveLength(2);
    expect(labelledByMatches[0]).not.toBe(labelledByMatches[1]);
    expect(describedByMatches[0]).not.toBe(describedByMatches[1]);

    for (const id of labelledByMatches) {
      expect(html).toContain(`id="${id}"`);
    }
    for (const id of describedByMatches) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  it('preserves default layout, padding, width preset, and close button when optional props are omitted', () => {
    const html = renderToStaticMarkup(
      <Dialog
        open
        onClose={vi.fn()}
        title="Default dialog"
        footer={<button type="button">Confirm</button>}
      >
        <p>Default body</p>
      </Dialog>
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-label="Close dialog"');
    expect(html).toContain('max-w-lg');
    expect(html).toContain('flex-1 overflow-y-auto p-5');
    expect(html).toContain('flex items-center justify-end gap-2 p-5 border-t border-outline');
  });

  it('supports custom header render prop, headerActions, panelWidthClassName, bodyClassName, and footerClassName', () => {
    const html = renderToStaticMarkup(
      <Dialog
        open
        onClose={vi.fn()}
        panelWidthClassName="max-w-[960px]"
        headerClassName="px-gutter-lg py-4 border-b border-outline"
        bodyClassName="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12"
        footerClassName="px-gutter-lg py-3.5 border-t border-outline flex justify-between"
        closeLabel="Close inspector"
        header={({ titleId }) => (
          <div>
            <h1 id={titleId}>owner/repo</h1>
          </div>
        )}
        headerActions={<button type="button">Sync</button>}
        footer={<span>Footer status</span>}
      >
        <div>Split pane</div>
      </Dialog>
    );

    const labelledBy = html.match(/aria-labelledby="([^"]+)"/)?.[1];
    expect(labelledBy).toBeTruthy();
    expect(html).toContain(`<h1 id="${labelledBy}">owner/repo</h1>`);
    expect(html).toContain('max-w-[960px]');
    expect(html).not.toContain('max-w-lg');
    expect(html).toContain('flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12');
    expect(html).toContain('px-gutter-lg py-3.5 border-t border-outline flex justify-between');
    expect(html).toContain('aria-label="Close inspector"');
    expect(html).toContain('>Sync</button>');
  });

  it('supports explicit titleId when rendering a static custom header node', () => {
    const html = renderToStaticMarkup(
      <Dialog
        open
        onClose={vi.fn()}
        titleId="custom-static-title"
        header={<h2 id="custom-static-title">Custom Header</h2>}
      >
        <p>Body</p>
      </Dialog>
    );

    expect(html).toContain('aria-labelledby="custom-static-title"');
    expect(html).toContain('<h2 id="custom-static-title">Custom Header</h2>');
  });

  it('returns null markup when closed', () => {
    const html = renderToStaticMarkup(
      <Dialog open={false} onClose={vi.fn()} title="Hidden">
        <p>Should not render</p>
      </Dialog>
    );

    expect(html).toBe('');
  });
});

describe('Workspace modals Dialog adoption invariants', () => {
  const modalEntries = Object.entries(modalSources);

  it('covers all six workspace modals', () => {
    expect(modalEntries).toHaveLength(6);
  });

  it('uses Dialog in every workspace modal without custom window Escape listeners or standalone backdrops', () => {
    for (const [filePath, source] of modalEntries) {
      expect(source, `${filePath} should import Dialog`).toMatch(
        /import\s+\{[^}]*\bDialog\b[^}]*\}\s+from\s+['"]\.\.\/\.\.\/design-system/
      );
      expect(source, `${filePath} should render <Dialog`).toContain('<Dialog');
      expect(
        source,
        `${filePath} must not attach a window keydown listener for Escape`
      ).not.toMatch(/window\.addEventListener\s*\(\s*['"]keydown['"]/);
      expect(
        source,
        `${filePath} must not render a standalone fixed inset-0 backdrop`
      ).not.toContain('fixed inset-0');
    }
  });
});
