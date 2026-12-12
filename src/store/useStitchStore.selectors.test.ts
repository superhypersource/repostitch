import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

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
  Background: () => null,
  BackgroundVariant: { Dots: 'dots' },
  ReactFlow: () => null,
  ReactFlowProvider: ({ children }: { children?: React.ReactNode }) => children ?? null,
  useReactFlow: () => ({
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    fitView: vi.fn(),
  }),
}));

vi.mock('react-router', () => ({
  Link: ({ children }: { children?: React.ReactNode }) => children ?? null,
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: '/workspace', search: '', hash: '', state: null, key: 'test' }),
}));

const injectSpy =
  vi.fn<typeof import('../services/generativeUiEngine').injectGuaranteedBaseStyles>();

vi.mock('../services/generativeUiEngine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/generativeUiEngine')>();
  injectSpy.mockImplementation(actual.injectGuaranteedBaseStyles);
  return {
    ...actual,
    injectGuaranteedBaseStyles: injectSpy,
  };
});

const { useStitchStore } = await import('./useStitchStore');
const { WorkspacePage } = await import('../pages/WorkspacePage');
const { LivePreviewPane, PreviewConsoleDrawer } = await import(
  '../components/workspace/LivePreviewPane'
);
const { StitchCanvasInner } = await import('../components/workspace/StitchCanvas');
const { RepoLibrarySidebar } = await import('../components/workspace/RepoLibrarySidebar');
const { InspectorModal } = await import('../components/modals/InspectorModal');
const { ExportShareModal } = await import('../components/modals/ExportShareModal');
const { ConnectGitHubModal } = await import('../components/modals/ConnectGitHubModal');
const { ImportSheetModal } = await import('../components/modals/ImportSheetModal');
const { GeminiKeyModal } = await import('../components/modals/GeminiKeyModal');
const { ProductBriefModal } = await import('../components/modals/ProductBriefModal');

type HookSlot = {
  kind: 'state' | 'ref' | 'memo' | 'callback' | 'effect' | 'syncExternalStore';
  value?: unknown;
  deps?: readonly unknown[];
  unsubscribe?: () => void;
  getSnapshot?: () => unknown;
};

interface LegacyReactInternals {
  ReactCurrentDispatcher?: { current: unknown };
}

interface React19Internals {
  H: unknown;
}

function getCurrentDispatcher(): unknown {
  const reactAny = React as unknown as {
    __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE?: React19Internals;
    __SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED?: LegacyReactInternals;
  };
  if (reactAny.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE) {
    return reactAny.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE.H;
  }
  return reactAny.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED?.ReactCurrentDispatcher
    ?.current;
}

function setCurrentDispatcher(dispatcher: unknown): void {
  const reactAny = React as unknown as {
    __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE?: React19Internals;
    __SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED?: LegacyReactInternals;
  };
  if (reactAny.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE) {
    reactAny.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE.H = dispatcher;
    return;
  }
  if (reactAny.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED?.ReactCurrentDispatcher) {
    reactAny.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED.ReactCurrentDispatcher.current =
      dispatcher;
  }
}

function depsEqual(prev?: readonly unknown[], next?: readonly unknown[]): boolean {
  if (!prev || !next || prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i++) {
    if (!Object.is(prev[i], next[i])) return false;
  }
  return true;
}

interface MountedComponent {
  getRenderCount: () => number;
  resetRenderCount: () => void;
  unmount: () => void;
}

function mountWithHooks(Component: () => React.ReactNode): MountedComponent {
  const slots: HookSlot[] = [];
  let renderCount = 0;
  let unmounted = false;

  const render = () => {
    if (unmounted) return;
    let hookIndex = 0;
    const prevDispatcher = getCurrentDispatcher();

    const dispatcher = {
      useState<T>(initial: T | (() => T)) {
        const idx = hookIndex++;
        if (!slots[idx]) {
          const initVal = typeof initial === 'function' ? (initial as () => T)() : initial;
          slots[idx] = { kind: 'state', value: initVal };
        }
        const setState = (next: T | ((prev: T) => T)) => {
          const prevVal = slots[idx].value as T;
          const nextVal = typeof next === 'function' ? (next as (p: T) => T)(prevVal) : next;
          if (!Object.is(prevVal, nextVal)) {
            slots[idx].value = nextVal;
            render();
          }
        };
        return [slots[idx].value as T, setState] as const;
      },
      useRef<T>(initial: T) {
        const idx = hookIndex++;
        if (!slots[idx]) {
          slots[idx] = { kind: 'ref', value: { current: initial } };
        }
        return slots[idx].value as { current: T };
      },
      useMemo<T>(factory: () => T, deps?: readonly unknown[]) {
        const idx = hookIndex++;
        const slot = slots[idx];
        if (!slot || !depsEqual(slot.deps, deps)) {
          const value = factory();
          slots[idx] = { kind: 'memo', value, deps };
          return value;
        }
        return slot.value as T;
      },
      useCallback<T>(fn: T, deps?: readonly unknown[]) {
        const idx = hookIndex++;
        const slot = slots[idx];
        if (!slot || !depsEqual(slot.deps, deps)) {
          slots[idx] = { kind: 'callback', value: fn, deps };
          return fn;
        }
        return slot.value as T;
      },
      useEffect(_effect: () => void | (() => void), deps?: readonly unknown[]) {
        const idx = hookIndex++;
        slots[idx] = { kind: 'effect', deps };
      },
      useSyncExternalStore<T>(
        subscribe: (onStoreChange: () => void) => () => void,
        getSnapshot: () => T,
      ) {
        const idx = hookIndex++;
        const snapshot = getSnapshot();
        if (!slots[idx]) {
          const slot: HookSlot = {
            kind: 'syncExternalStore',
            value: snapshot,
            getSnapshot,
          };
          slot.unsubscribe = subscribe(() => {
            if (unmounted) return;
            const latest = slot.getSnapshot ? slot.getSnapshot() : getSnapshot();
            if (!Object.is(slot.value, latest)) {
              slot.value = latest;
              render();
            }
          });
          slots[idx] = slot;
        } else {
          slots[idx].value = snapshot;
          slots[idx].getSnapshot = getSnapshot;
        }
        return snapshot;
      },
      useDebugValue() {},
    };

    setCurrentDispatcher(dispatcher);
    try {
      renderCount += 1;
      Component();
    } finally {
      setCurrentDispatcher(prevDispatcher);
    }
  };

  render();

  return {
    getRenderCount: () => renderCount,
    resetRenderCount: () => {
      renderCount = 0;
    },
    unmount: () => {
      unmounted = true;
      for (const slot of slots) {
        slot.unsubscribe?.();
      }
    },
  };
}

const sourceModules = import.meta.glob<string>(
  ['../**/*.ts', '../**/*.tsx', '!**/*.test.ts', '!**/*.test.tsx'],
  { query: '?raw', import: 'default', eager: true },
);

describe('Zustand selector scoping and preview style memoization', () => {
  const mounted: MountedComponent[] = [];

  afterEach(() => {
    while (mounted.length > 0) {
      mounted.pop()?.unmount();
    }
  });

  it('has zero unscoped useStitchStore() calls anywhere in src/', () => {
    const entries = Object.entries(sourceModules);
    expect(entries.length).toBeGreaterThan(20);

    const violations: string[] = [];
    for (const [filePath, content] of entries) {
      if (/\buseStitchStore\s*\(\s*\)/.test(content)) {
        violations.push(filePath);
      }
    }

    expect(violations).toEqual([]);
  });

  it('isolates re-renders across node drag, log streaming, and sidebar search', async () => {
    await useStitchStore.getState().ensureWorkspaceInitialized();
    injectSpy.mockClear();

    const workspace = mountWithHooks(WorkspacePage);
    const preview = mountWithHooks(LivePreviewPane);
    const consoleDrawer = mountWithHooks(PreviewConsoleDrawer);
    const canvas = mountWithHooks(StitchCanvasInner);
    const sidebar = mountWithHooks(RepoLibrarySidebar);
    const inspector = mountWithHooks(InspectorModal);
    const exportModal = mountWithHooks(ExportShareModal);
    const githubModal = mountWithHooks(ConnectGitHubModal);
    const importSheet = mountWithHooks(ImportSheetModal);
    const geminiModal = mountWithHooks(GeminiKeyModal);
    const briefModal = mountWithHooks(ProductBriefModal);

    mounted.push(
      workspace,
      preview,
      consoleDrawer,
      canvas,
      sidebar,
      inspector,
      exportModal,
      githubModal,
      importSheet,
      geminiModal,
      briefModal,
    );

    const allComponents = [
      workspace,
      preview,
      consoleDrawer,
      canvas,
      sidebar,
      inspector,
      exportModal,
      githubModal,
      importSheet,
      geminiModal,
      briefModal,
    ];
    const modals = [inspector, exportModal, githubModal, importSheet, geminiModal, briefModal];

    // Initial LivePreviewPane render invokes injectGuaranteedBaseStyles once
    expect(injectSpy).toHaveBeenCalledTimes(1);

    // 1. Simulate 60Hz canvas node drag via 60 updateNodePosition mutations
    for (const c of allComponents) {
      c.resetRenderCount();
    }
    injectSpy.mockClear();

    const targetRepoId = useStitchStore.getState().workspaceRepos[0]?.id ?? 'stitched-frontend';
    for (let i = 0; i < 60; i++) {
      useStitchStore.getState().updateNodePosition(targetRepoId, { x: 100 + i, y: 120 + i });
    }

    expect(canvas.getRenderCount()).toBe(60);
    expect(workspace.getRenderCount()).toBe(0);
    expect(preview.getRenderCount()).toBe(0);
    expect(consoleDrawer.getRenderCount()).toBe(0);
    expect(sidebar.getRenderCount()).toBe(0);
    for (const m of modals) {
      expect(m.getRenderCount()).toBe(0);
    }
    expect(injectSpy).toHaveBeenCalledTimes(0);

    // 2. Simulate 50 rapid WebContainer stdout log entries via appendLog
    for (const c of allComponents) {
      c.resetRenderCount();
    }
    injectSpy.mockClear();

    for (let i = 0; i < 50; i++) {
      useStitchStore.getState().appendLog('info', `[vite] build output line ${i}`);
    }

    expect(consoleDrawer.getRenderCount()).toBe(50);
    expect(workspace.getRenderCount()).toBe(0);
    expect(preview.getRenderCount()).toBe(0);
    expect(canvas.getRenderCount()).toBe(0);
    expect(sidebar.getRenderCount()).toBe(0);
    for (const m of modals) {
      expect(m.getRenderCount()).toBe(0);
    }
    expect(injectSpy).toHaveBeenCalledTimes(0);

    // 3. Simulate sidebar repository search updates via setRepoSearchQuery
    for (const c of allComponents) {
      c.resetRenderCount();
    }
    injectSpy.mockClear();

    useStitchStore.getState().setRepoSearchQuery('shadcn');
    useStitchStore.getState().setRepoSearchQuery('excalidraw');
    useStitchStore.getState().setRepoSearchQuery('');

    expect(sidebar.getRenderCount()).toBe(3);
    expect(workspace.getRenderCount()).toBe(0);
    expect(canvas.getRenderCount()).toBe(0);
    expect(preview.getRenderCount()).toBe(0);
    expect(consoleDrawer.getRenderCount()).toBe(0);
    for (const m of modals) {
      expect(m.getRenderCount()).toBe(0);
    }
    expect(injectSpy).toHaveBeenCalledTimes(0);

    // 4. Verify injectGuaranteedBaseStyles is memoized across unrelated LivePreviewPane re-renders
    preview.resetRenderCount();
    injectSpy.mockClear();

    useStitchStore.getState().setPreviewDevice('mobile');
    useStitchStore.getState().setPreviewDevice('desktop');

    expect(preview.getRenderCount()).toBe(2);
    expect(injectSpy).toHaveBeenCalledTimes(0);

    // 5. Verify injectGuaranteedBaseStyles re-runs when its memo dependencies change
    const surface = useStitchStore.getState().surfaceMode;
    const versions = useStitchStore.getState().htmlVersions[surface];
    const activeIdx = useStitchStore.getState().activeHtmlVersionIndex[surface] ?? 0;
    const updatedVersions = versions.map((v, idx) =>
      idx === activeIdx ? { ...v, html: `${v.html}\n<!-- updated -->` } : v,
    );
    useStitchStore.setState((s) => ({
      htmlVersions: {
        ...s.htmlVersions,
        [surface]: updatedVersions,
      },
    }));

    expect(injectSpy).toHaveBeenCalledTimes(1);
  });
});
