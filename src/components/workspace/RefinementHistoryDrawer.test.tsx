import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStitchStore } from '../../store/useStitchStore';
import { RefinementHistoryDrawer, findVersionIndexForTurn } from './RefinementHistoryDrawer';
import type { RefinementTurn, StitchHtmlVersion } from '../../types/repostitch';

interface React19Internals {
  H: unknown;
}

const reactInternals19 = (
  React as unknown as {
    __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE?: React19Internals;
  }
).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;

function renderElementWithHooks(fn: () => React.ReactNode): React.ReactNode {
  const prev = reactInternals19?.H;
  const dispatcher = {
    useState<T>(initial: T | (() => T)) {
      const val = typeof initial === 'function' ? (initial as () => T)() : initial;
      return [val, () => {}] as const;
    },
    useRef<T>(initial: T) {
      return { current: initial };
    },
    useMemo<T>(factory: () => T) {
      return factory();
    },
    useCallback<T>(cb: T) {
      return cb;
    },
    useEffect() {},
    useSyncExternalStore<T>(_subscribe: () => () => void, getSnapshot: () => T) {
      return getSnapshot();
    },
    useDebugValue() {},
  };

  if (reactInternals19) {
    reactInternals19.H = dispatcher;
  }
  try {
    return fn();
  } finally {
    if (reactInternals19) {
      reactInternals19.H = prev;
    }
  }
}

type AnyElement = React.ReactElement<Record<string, unknown>>;

function collectElements(node: React.ReactNode, out: AnyElement[] = []): AnyElement[] {
  if (!node || typeof node === 'string' || typeof node === 'number' || typeof node === 'boolean') {
    return out;
  }
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, out);
    return out;
  }
  if (React.isValidElement(node)) {
    const el = node as AnyElement;
    out.push(el);
    collectElements(el.props.children as React.ReactNode, out);
  }
  return out;
}

function textContent(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textContent).join('');
  if (React.isValidElement(node)) {
    const el = node as AnyElement;
    return textContent(el.props.children as React.ReactNode);
  }
  return '';
}

function makeVersions(count: number): StitchHtmlVersion[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `v${idx + 1}-dashboard`,
    versionLabel: `v${idx + 1}`,
    html: `<!DOCTYPE html><html><body><h1>v${idx + 1}</h1></body></html>`,
    prompt: idx === 0 ? 'Initial dashboard' : `Refinement prompt ${idx}`,
    presetId: 'auto',
    source: 'local',
    timestamp: `10:0${idx}:00`,
  }));
}

function makeTurns(count: number): RefinementTurn[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `turn-${idx + 1}`,
    instruction: `Refinement prompt ${idx + 1}`,
    summary: `v${idx + 2} (local · passed)`,
    timestamp: `10:0${idx + 1}:00`,
    versionLabel: `v${idx + 2}`,
  }));
}

describe('RefinementHistoryDrawer', () => {
  beforeEach(() => {
    const versions = makeVersions(6); // v1..v6 (>4 versions)
    const turns = makeTurns(5); // v2..v6
    useStitchStore.setState({
      surfaceMode: 'dashboard',
      htmlVersions: {
        landing: [],
        dashboard: versions,
        mobile: [],
        onboarding: [],
        pricing: [],
      },
      activeHtmlVersionIndex: {
        landing: 0,
        dashboard: 3, // v4 active
        mobile: 0,
        onboarding: 0,
        pricing: 0,
      },
      refinementHistory: {
        landing: [],
        dashboard: turns,
        mobile: [],
        onboarding: [],
        pricing: [],
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns null when collapsed', () => {
    const tree = renderElementWithHooks(() =>
      RefinementHistoryDrawer({
        isOpen: false,
        onClose: () => {},
        onReusePrompt: () => {},
      })
    );
    expect(tree).toBeNull();
  });

  it('renders all >4 versions for one-click jump to v1 and displays turns in chronological order with active highlight', () => {
    const onReuse = vi.fn();
    const tree = renderElementWithHooks(() =>
      RefinementHistoryDrawer({
        isOpen: true,
        onClose: () => {},
        onReusePrompt: onReuse,
      })
    );

    const elements = collectElements(tree);
    const buttons = elements.filter((el) => el.type === 'button');
    const listItems = elements.filter((el) => el.type === 'li');

    // All 6 versions including v1 are directly clickable in the drawer
    const v1Button = buttons.find(
      (b) => typeof b.props['aria-label'] === 'string' && b.props['aria-label'].startsWith('Jump to v1:')
    );
    expect(v1Button).toBeDefined();
    expect(v1Button?.props['aria-pressed']).toBe(false);

    // One-click jump to v1 updates activeHtmlVersionIndex.dashboard to 0
    (v1Button?.props.onClick as () => void)();
    expect(useStitchStore.getState().activeHtmlVersionIndex.dashboard).toBe(0);

    // 5 turns rendered in chronological order
    expect(listItems).toHaveLength(5);
    expect(textContent(listItems[0])).toContain('Refinement prompt 1');
    expect(textContent(listItems[0])).toContain('v2');
    expect(textContent(listItems[0])).toContain('10:01:00');
    expect(textContent(listItems[0])).toContain('v2 (local · passed)');
    expect(textContent(listItems[4])).toContain('Refinement prompt 5');
    expect(textContent(listItems[4])).toContain('v6');

    // Active turn (index 2 -> v4 when activeHtmlVersionIndex was 3 at render time) is highlighted
    expect(listItems[2].props['data-active']).toBe('true');
    expect(listItems[0].props['data-active']).toBe('false');

    // Clicking Reuse invokes onReusePrompt with the turn's instruction
    const reuseBtn = buttons.find(
      (b) =>
        typeof b.props['aria-label'] === 'string' &&
        b.props['aria-label'] === 'Reuse prompt in refine bar: Refinement prompt 2'
    );
    expect(reuseBtn).toBeDefined();
    (reuseBtn?.props.onClick as () => void)();
    expect(onReuse).toHaveBeenCalledWith('Refinement prompt 2');

    // Clicking Clear history clears turns for active surface
    const clearBtn = buttons.find(
      (b) => b.props['aria-label'] === 'Clear refinement history for dashboard'
    );
    expect(clearBtn).toBeDefined();
    (clearBtn?.props.onClick as () => void)();
    expect(useStitchStore.getState().refinementHistory.dashboard).toHaveLength(0);
  });

  it('finds the matching version index for a turn by versionLabel', () => {
    const versions = makeVersions(6);
    const turns = makeTurns(5);
    expect(findVersionIndexForTurn(versions, turns[0])).toBe(1); // v2
    expect(findVersionIndexForTurn(versions, turns[4])).toBe(5); // v6
  });
});
