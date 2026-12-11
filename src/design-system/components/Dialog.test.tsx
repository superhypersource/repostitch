import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Dialog } from './Dialog';

const modalSources = import.meta.glob<string>(
  ['../../components/modals/*.tsx', '!../../components/modals/*.test.tsx'],
  { query: '?raw', import: 'default', eager: true }
);

describe('Dialog primitive', () => {
  it('generates unique useId()-based aria-labelledby and aria-describedby IDs', () => {
    const html = renderToStaticMarkup(
      <>
        <Dialog open onClose={() => {}} title="First Modal" description="First description">
          Body 1
        </Dialog>
        <Dialog open onClose={() => {}} title="Second Modal" description="Second description">
          Body 2
        </Dialog>
      </>
    );

    const labelledByMatches = [...html.matchAll(/aria-labelledby="([^"]+)"/g)].map((m) => m[1]);
    const describedByMatches = [...html.matchAll(/aria-describedby="([^"]+)"/g)].map((m) => m[1]);

    expect(labelledByMatches).toHaveLength(2);
    expect(describedByMatches).toHaveLength(2);
    expect(labelledByMatches[0]).not.toBe(labelledByMatches[1]);
    expect(describedByMatches[0]).not.toBe(describedByMatches[1]);
    expect(labelledByMatches).not.toContain('dialog-title');
    expect(describedByMatches).not.toContain('dialog-description');

    expect(html).toContain(`<h2 id="${labelledByMatches[0]}"`);
    expect(html).toContain(`<h2 id="${labelledByMatches[1]}"`);
    expect(html).toContain(`<p id="${describedByMatches[0]}"`);
    expect(html).toContain(`<p id="${describedByMatches[1]}"`);
  });

  it('sets tabIndex=-1 on the dialog panel and supports size="2xl" and layout slots', () => {
    const html = renderToStaticMarkup(
      <Dialog
        open
        onClose={() => {}}
        size="2xl"
        title="Inspector"
        description="Inspect repository"
        headerLeading={<span data-slot="leading">icon</span>}
        headerMeta={<span data-slot="meta">Public</span>}
        headerActions={<button type="button">Sync</button>}
        closeLabel="Close inspector"
        bodyClassName="p-0 grid grid-cols-12"
        footerClassName="justify-between px-4"
        footer={<button type="button">Apply</button>}
      >
        <div>Split content</div>
      </Dialog>
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('max-w-[960px]');
    expect(html).toContain('data-slot="leading"');
    expect(html).toContain('data-slot="meta"');
    expect(html).toContain('Sync');
    expect(html).toContain('aria-label="Close inspector"');
    expect(html).toContain('p-0 grid grid-cols-12');
    expect(html).toContain('justify-between px-4');
  });

  it('preserves default padding and close label for backward-compatible consumers', () => {
    const html = renderToStaticMarkup(
      <Dialog open onClose={() => {}} title="Default Dialog" footer={<button type="button">OK</button>}>
        <p>Content</p>
      </Dialog>
    );

    expect(html).toContain('aria-label="Close dialog"');
    expect(html).toContain('max-w-lg');
    expect(html).toContain('flex-1 overflow-y-auto p-5');
    expect(html).toContain('justify-end p-5');
  });
});

describe('Workspace modals migration invariants', () => {
  it('migrates all six workspace modals to Dialog with no raw overlays, h1s, or window Escape handlers', () => {
    const entries = Object.entries(modalSources);
    expect(entries).toHaveLength(6);

    for (const [filePath, source] of entries) {
      expect(source, `${filePath} should use Dialog`).toContain('<Dialog');
      expect(source, `${filePath} should not render raw role="dialog"`).not.toContain('role="dialog"');
      expect(source, `${filePath} should not render h1`).not.toMatch(/<h1\b/);
      expect(source, `${filePath} should not register local Escape listeners`).not.toContain(
        "e.key === 'Escape'"
      );
    }
  });
});
