import { afterEach, beforeEach } from 'vitest';

const CANONICAL_GLOBALS_KEY = Symbol.for('repostitch.vitest.canonicalBrowserGlobals');

interface CanonicalWindow {
  localStorage: Storage;
  crossOriginIsolated: boolean;
  location: {
    origin: string;
    href: string;
    hash: string;
    pathname: string;
    search: string;
  };
  history: {
    replaceState: (...args: unknown[]) => void;
    pushState: (...args: unknown[]) => void;
  };
  addEventListener: (...args: unknown[]) => void;
  removeEventListener: (...args: unknown[]) => void;
  setTimeout: typeof globalThis.setTimeout;
  clearTimeout: typeof globalThis.clearTimeout;
}

interface CanonicalBrowserGlobals {
  localStorage: Storage;
  window: CanonicalWindow;
}

function createMemoryStorage(): Storage {
  const memory = new Map<string, string>();
  return {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memory.set(key, String(value));
    },
    removeItem: (key: string) => {
      memory.delete(key);
    },
    clear: () => {
      memory.clear();
    },
    key: (index: number) => [...memory.keys()][index] ?? null,
    get length() {
      return memory.size;
    },
  };
}

function createCanonicalBrowserGlobals(): CanonicalBrowserGlobals {
  const storage = createMemoryStorage();
  const win: CanonicalWindow = {
    localStorage: storage,
    crossOriginIsolated: false,
    location: {
      origin: 'http://localhost:5173',
      href: 'http://localhost:5173/workspace',
      hash: '',
      pathname: '/workspace',
      search: '',
    },
    history: {
      replaceState: () => {},
      pushState: () => {},
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  };
  return { localStorage: storage, window: win };
}

function installGlobal(name: 'localStorage' | 'window', value: unknown): void {
  Object.defineProperty(globalThis, name, {
    value,
    writable: true,
    configurable: true,
  });
}

function ensureCanonicalBrowserGlobals(): CanonicalBrowserGlobals {
  const holder = globalThis as Record<PropertyKey, unknown>;
  let canonical = holder[CANONICAL_GLOBALS_KEY] as CanonicalBrowserGlobals | undefined;
  if (!canonical) {
    canonical = createCanonicalBrowserGlobals();
    holder[CANONICAL_GLOBALS_KEY] = canonical;
    installGlobal('localStorage', canonical.localStorage);
    installGlobal('window', canonical.window);
  }
  return canonical;
}

function resetCanonicalBrowserGlobals(): void {
  const canonical = ensureCanonicalBrowserGlobals();
  canonical.localStorage.clear();

  const win = canonical.window;
  win.localStorage = canonical.localStorage;
  win.crossOriginIsolated = false;
  win.location.origin = 'http://localhost:5173';
  win.location.href = 'http://localhost:5173/workspace';
  win.location.hash = '';
  win.location.pathname = '/workspace';
  win.location.search = '';
  win.history.replaceState = () => {};
  win.history.pushState = () => {};
  win.addEventListener = () => {};
  win.removeEventListener = () => {};
  win.setTimeout = globalThis.setTimeout.bind(globalThis);
  win.clearTimeout = globalThis.clearTimeout.bind(globalThis);

  if (globalThis.localStorage !== canonical.localStorage) {
    installGlobal('localStorage', canonical.localStorage);
  }
  if ((globalThis as unknown as { window?: unknown }).window !== canonical.window) {
    installGlobal('window', canonical.window);
  }
}

// Install once per worker and ensure clean state before the first file evaluates.
resetCanonicalBrowserGlobals();

beforeEach(() => {
  resetCanonicalBrowserGlobals();
});

afterEach(() => {
  resetCanonicalBrowserGlobals();
});
