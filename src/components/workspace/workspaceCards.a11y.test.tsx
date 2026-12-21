import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { NodeProps } from '@xyflow/react';

const memory = new Map<string, string>();
const localStorageStub = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, String(value)),
  removeItem: (key: string) => void memory.delete(key),
  clear: () => memory.clear(),
  key: (index: number) => [...memory.keys()][index] ?? null,
  get length() {
    return memory.size;
  },
};

vi.stubGlobal('localStorage', localStorageStub);
vi.stubGlobal('window', {
  localStorage: localStorageStub,
  crossOriginIsolated: false,
  location: { origin: 'http://localhost:5173', hash: '', pathname: '/workspace' },
  history: { replaceState: () => {} },
  addEventListener: () => {},
  removeEventListener: () => {},
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
});

vi.mock('@xyflow/react', () => ({
  Handle: () => null,
  Position: { Right: 'right', Left: 'left', Top: 'top', Bottom: 'bottom' },
}));

const { Card, InteractiveCard } = await import('../../design-system');
const { useStitchStore } = await import('../../store/useStitchStore');
const { RepoLibrarySidebar } = await import('./RepoLibrarySidebar');
const { RepoNode } = await import('./RepoNode');
const { InspectorModal } = await import('../modals/InspectorModal');
import type { RepoFlowNode } from './RepoNode';

function hasNestedInteractiveInButton(html: string): boolean {
  let buttonDepth = 0;
  const tagRegex = /<\/?button\b[^>]*>|<input\b[^>]*>/gi;
  for (const match of html.matchAll(tagRegex)) {
    const tag = match[0].toLowerCase();
    if (tag.startsWith('</button')) {
      buttonDepth = Math.max(0, buttonDepth - 1);
    } else if (tag.startsWith('<button')) {
      if (buttonDepth > 0) return true;
      buttonDepth += 1;
    } else if (tag.startsWith('<input') && buttonDepth > 0) {
      return true;
    }
  }
  return false;
}

describe('Workspace cards accessibility (WCAG 2.2 SC 2.1.1, 4.1.2, 2.4.7)', () => {
  beforeAll(async () => {
    await useStitchStore.getState().ensureWorkspaceInitialized();
  });

  it('Card never emits role="button" or tabIndex on a div even when interactive', () => {
    const html = renderToStaticMarkup(
      <Card variant="interactive" interactive>
        <span>Preview content</span>
      </Card>
    );

    expect(html).not.toContain('role="button"');
    expect(html).not.toContain('tabindex="0"');
  });

  it('InteractiveCard renders a native button trigger with sibling leading/actions slots and focus-visible ring', () => {
    const html = renderToStaticMarkup(
      <InteractiveCard
        onActivate={() => {}}
        ariaLabel="Preview ChatCard"
        pressed
        leading={<input type="checkbox" aria-label="Select ChatCard" />}
        actions={<button type="button">Remove</button>}
      >
        <span>ChatCard</span>
      </InteractiveCard>
    );

    expect(html).toContain('<button type="button"');
    expect(html).toContain('aria-label="Preview ChatCard"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('focus-visible:ring-2');
    // Leading checkbox and trailing action button are outside the primary button (no nesting)
    expect(hasNestedInteractiveInButton(html)).toBe(false);
  });

  it('RepoLibrarySidebar renders draggable wrappers with native button triggers and distinct linked/unlinked labels', () => {
    const html = renderToStaticMarkup(<RepoLibrarySidebar />);
    const state = useStitchStore.getState();
    const linkedRepo = state.workspaceRepos[0];
    const unlinkedRepo = state.libraryRepos.find(
      (r) => !state.workspaceRepos.some((wr) => wr.id === r.id)
    );

    expect(linkedRepo).toBeDefined();
    expect(unlinkedRepo).toBeDefined();

    // Draggable wrapper div wraps a native button (not a clickable div)
    expect(html).toContain('draggable="true"');
    expect(html).toContain(`aria-label="Inspect ${linkedRepo.slug} (${linkedRepo.framework}, linked on canvas)"`);
    expect(html).toContain(`aria-label="Add ${unlinkedRepo!.slug} (${unlinkedRepo!.framework}) to canvas"`);
    expect(html).not.toContain('role="button"');
    expect(hasNestedInteractiveInButton(html)).toBe(false);
  });

  it('RepoLibrarySidebar drawer mode renders accessible close button, heading id, and all library actions without duplicate pane-sidebar id', () => {
    const html = renderToStaticMarkup(
      <RepoLibrarySidebar
        mode="drawer"
        headingId="repo-library-drawer-title"
        onClose={() => {}}
      />
    );

    expect(html).not.toContain('id="pane-sidebar"');
    expect(html).toContain('id="repo-library-drawer-title"');
    expect(html).toContain('aria-label="Close Repo Library"');
    expect(html).toContain('Paste GitHub URL or search...');
    expect(html).toContain('Public');
    expect(html).toContain('My Private');
    expect(html).toContain('Trending');
    expect(html).toContain('Remove Invalid');
    expect(html).toContain('Clear All');
    expect(html).toContain('Import Sheet / CSV');
    expect(html).toContain('Import from GitHub');
    expect(hasNestedInteractiveInButton(html)).toBe(false);
  });

  it('RepoNode renders a non-interactive article with a nodrag native inspect button and sibling controls', () => {
    const repo = useStitchStore.getState().workspaceRepos[0];
    expect(repo).toBeDefined();

    const nodeProps = {
      id: repo.id,
      type: 'repoNode',
      data: { repo },
      selected: false,
      isConnectable: true,
      positionAbsoluteX: 0,
      positionAbsoluteY: 0,
      zIndex: 0,
      dragging: false,
      draggable: true,
      selectable: true,
      deletable: true,
    } as NodeProps<RepoFlowNode>;

    const html = renderToStaticMarkup(<RepoNode {...nodeProps} />);

    // Article container has no role="button" or tabindex
    expect(html).toMatch(/^<article\b(?![^>]*(role="button"|tabindex))/);
    // Native inspect button inside h3 with nodrag nopan and focus-visible ring
    expect(html).toContain(`aria-label="Inspect ${repo.slug} components"`);
    expect(html).toContain(`aria-label="Remove ${repo.slug} from canvas"`);
    expect(html).toContain('nodrag nopan');
    expect(html).toContain('focus-visible:ring-2');
    // Zero nested buttons
    expect(hasNestedInteractiveInButton(html)).toBe(false);
  });

  it('InspectorModal renders sibling module checkboxes and native preview buttons with aria-pressed', () => {
    const repo = useStitchStore.getState().workspaceRepos[0];
    expect(repo).toBeDefined();
    const initialState = useStitchStore.getInitialState();
    const prevInspectedRepoId = initialState.inspectedRepoId;
    initialState.inspectedRepoId = repo.id;

    try {
      const html = renderToStaticMarkup(<InspectorModal />);
      const firstComp = repo.components[0];
      expect(firstComp).toBeDefined();

      expect(html).toContain(`aria-label="Select ${firstComp.name} for stitching"`);
      expect(html).toContain(`aria-label="Preview ${firstComp.name} (${firstComp.filePath})"`);
      expect(html).toContain('aria-pressed="true"');
      if (repo.components.length > 1) {
        expect(html).toContain('aria-pressed="false"');
      }
      // Zero nested interactive controls inside buttons
      expect(hasNestedInteractiveInButton(html)).toBe(false);
    } finally {
      initialState.inspectedRepoId = prevInspectedRepoId;
    }
  });
});
