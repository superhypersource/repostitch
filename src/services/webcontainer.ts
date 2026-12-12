import { WebContainer, type FileSystemTree } from '@webcontainer/api';
import type {
  ProductBlueprint,
  RepoComponent,
  RepoItem,
  WebContainerPhase,
} from '../types/repostitch';
import { fetchRepoComponentSource } from './github';
import { buildLocalBlueprint } from './productSynthesizer';

export type LogLevel = 'info' | 'success' | 'warning' | 'error';
export type LogCallback = (level: LogLevel, message: string) => void;
export type PhaseCallback = (phase: WebContainerPhase) => void;

interface WebContainerGlobalState {
  baseMounted: boolean;
  depsInstalled: boolean;
  installPromise: Promise<void> | null;
  devServerUrl: string | null;
  devServerPromise: Promise<string> | null;
  stitchChain: Promise<string>;
}

declare global {
  var __REPOSTITCH_WC_INSTANCE__: WebContainer | undefined;
  var __REPOSTITCH_WC_PROMISE__: Promise<WebContainer> | undefined;
  var __REPOSTITCH_WC_STATE__: WebContainerGlobalState | undefined;
}

function getWcState(): WebContainerGlobalState {
  if (!globalThis.__REPOSTITCH_WC_STATE__) {
    globalThis.__REPOSTITCH_WC_STATE__ = {
      baseMounted: false,
      depsInstalled: false,
      installPromise: null,
      devServerUrl: null,
      devServerPromise: null,
      stitchChain: Promise.resolve(''),
    };
  }
  return globalThis.__REPOSTITCH_WC_STATE__;
}

function stripAnsi(str: string): string {
  return str.replace(/\x1B\[[0-9;]*[A-Za-z]/g, '').replace(/\r/g, '');
}

function sanitizeIdentifier(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9]/g, '_').replace(/^_+/, '');
  return /^[0-9]/.test(cleaned) ? `Comp_${cleaned}` : cleaned || 'StitchedComp';
}

function createBaseFiles(): FileSystemTree {
  return {
    'package.json': {
      file: {
        contents: JSON.stringify(
          {
            name: 'repostitch-live-sandbox',
            private: true,
            version: '0.1.0',
            type: 'module',
            scripts: {
              dev: 'vite --port 3100 --host',
              build: 'vite build',
            },
            dependencies: {
              'lucide-react': '^0.468.0',
              react: '^18.3.1',
              'react-dom': '^18.3.1',
            },
            devDependencies: {
              '@vitejs/plugin-react': '^4.3.4',
              autoprefixer: '^10.4.20',
              postcss: '^8.4.49',
              tailwindcss: '^3.4.17',
              vite: '^5.4.11',
            },
          },
          null,
          2
        ),
      },
    },
    'vite.config.js': {
      file: {
        contents: `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '~': fileURLToPath(new URL('./src', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
});
`,
      },
    },
    'tailwind.config.js': {
      file: {
        contents: `export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        background: '#09090B',
        foreground: '#FAFAFA',
        surface: '#18181B',
        'surface-elevated': '#202026',
        'surface-muted': '#121215',
        primary: '#8B5CF6',
        secondary: '#06B6D4',
        muted: '#27272A',
        'muted-foreground': '#A1A1AA',
        border: '#27272A',
        outline: '#27272A',
      },
    },
  },
  plugins: [],
};
`,
      },
    },
    'postcss.config.js': {
      file: {
        contents: `export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
`,
      },
    },
    'index.html': {
      file: {
        contents: `<!DOCTYPE html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>RepoStitch Live Sandbox</title>
  </head>
  <body class="bg-[#09090B] text-[#FAFAFA] antialiased">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
      },
    },
    src: {
      directory: {
        'index.css': {
          file: {
            contents: `@tailwind base;
@tailwind components;
@tailwind utilities;

body {
  margin: 0;
  background-color: #09090B;
  color: #FAFAFA;
  font-family: Inter, system-ui, -apple-system, sans-serif;
}
`,
          },
        },
        'styles.ts': {
          file: {
            contents: `// Fallback stub for ~/styles or @/styles imports
export default {};
`,
          },
        },
        'styles.css': {
          file: {
            contents: `/* Fallback stylesheet for ~/styles.css imports */
`,
          },
        },
        styles: {
          directory: {
            'index.ts': {
              file: {
                contents: `// Fallback directory index stub for ~/styles imports
export default {};
`,
              },
            },
            'index.css': {
              file: {
                contents: `/* Fallback stylesheet for ~/styles/index.css imports */
`,
              },
            },
          },
        },
        'main.tsx': {
          file: {
            contents: `import React from 'react';
import { createRoot } from 'react-dom/client';
import './mocks/fetch-shim';
import App from './App';
import './index.css';

function postWebContainerRuntimeError(message: string, stack?: string) {
  try {
    window.parent?.postMessage(
      {
        type: 'repostitch:runtime-error',
        source: 'webcontainer',
        message: String(message || 'WebContainer runtime error').slice(0, 400),
        stack: stack ? String(stack).slice(0, 1200) : undefined,
      },
      '*'
    );
  } catch {
    // ignore postMessage errors
  }
}

window.addEventListener('error', (event) => {
  if (event?.error || event?.message) {
    postWebContainerRuntimeError(
      event.error?.message || event.message || 'Unhandled WebContainer error',
      event.error?.stack
    );
  }
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event?.reason;
  postWebContainerRuntimeError(
    reason?.message || String(reason || 'Unhandled promise rejection'),
    reason?.stack
  );
});

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
`,
          },
        },
        'App.tsx': {
          file: {
            contents: `import React from 'react';

export default function App() {
  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex items-center justify-center p-6">
      <div className="rounded-xl border border-[#27272A] bg-[#18181B] p-6 max-w-md text-center space-y-2">
        <div className="text-xs font-mono text-[#06B6D4]">WebContainer Ready</div>
        <h1 className="text-lg font-semibold">RepoStitch Live Runtime</h1>
        <p className="text-sm text-[#A1A1AA]">
          Click Run Stitch or Auto-Stitch UI to mount selected GitHub components.
        </p>
      </div>
    </div>
  );
}
`,
          },
        },
        components: {
          directory: {
            'ComponentErrorBoundary.tsx': {
              file: {
                contents: `import React from 'react';

interface Props {
  title: string;
  repoSlug: string;
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ComponentErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: typeof error?.message === 'string' ? error.message : 'Runtime render error',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    try {
      const stack = [error?.stack, info?.componentStack].filter(Boolean).join('\n');
      window.parent?.postMessage(
        {
          type: 'repostitch:runtime-error',
          source: 'webcontainer',
          message: typeof error?.message === 'string' ? error.message : 'Runtime render error',
          stack: stack ? stack.slice(0, 1200) : undefined,
          componentTitle: this.props.title,
          repoSlug: this.props.repoSlug,
        },
        '*'
      );
    } catch {
      // ignore postMessage errors
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-lg border border-amber-500/40 bg-[#18181B] p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono text-amber-300">{this.props.repoSlug}</span>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-200">
              Isolated ErrorBoundary
            </span>
          </div>
          <div className="text-sm font-medium text-zinc-100">{this.props.title}</div>
          <p className="text-xs font-mono text-zinc-400 break-words">
            {String(this.state.errorMessage)}
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}
`,
              },
            },
          },
        },
        mocks: {
          directory: {
            'cva-clsx.ts': {
              file: {
                contents: `export type ClassValue = string | number | boolean | undefined | null | Record<string, unknown> | ClassValue[];

export function clsx(...inputs: ClassValue[]): string {
  const classes: string[] = [];
  for (const item of inputs) {
    if (!item) continue;
    if (typeof item === 'string' || typeof item === 'number') {
      classes.push(String(item));
    } else if (Array.isArray(item)) {
      const inner = clsx(...item);
      if (inner) classes.push(inner);
    } else if (typeof item === 'object') {
      for (const [key, val] of Object.entries(item)) {
        if (val) classes.push(key);
      }
    }
  }
  return classes.join(' ');
}

export function twMerge(...inputs: ClassValue[]): string {
  return clsx(...inputs);
}

export function cn(...inputs: ClassValue[]): string {
  return clsx(...inputs);
}

export function cva(
  base?: ClassValue,
  config?: {
    variants?: Record<string, Record<string, ClassValue>>;
    defaultVariants?: Record<string, string>;
  }
) {
  return (props?: Record<string, unknown>) => {
    const parts: ClassValue[] = [base];
    const variants = config?.variants ?? {};
    const defaults = config?.defaultVariants ?? {};
    for (const [vKey, vMap] of Object.entries(variants)) {
      const chosen = (props?.[vKey] as string | undefined) ?? defaults[vKey];
      if (chosen && vMap[chosen]) {
        parts.push(vMap[chosen]);
      }
    }
    if (props?.className) parts.push(props.className as ClassValue);
    return clsx(...parts);
  };
}
`,
              },
            },
            'framer-motion.tsx': {
              file: {
                contents: `import React from 'react';

const MOTION_PROPS = new Set([
  'initial',
  'animate',
  'exit',
  'transition',
  'variants',
  'whileHover',
  'whileTap',
  'whileFocus',
  'whileInView',
  'viewport',
  'layout',
  'layoutId',
  'drag',
  'dragConstraints',
  'onAnimationComplete',
]);

function stripMotionProps(props: Record<string, unknown>) {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) {
    if (!MOTION_PROPS.has(k)) clean[k] = v;
  }
  return clean;
}

const cache = new Map<string, React.ComponentType<Record<string, unknown>>>();

export const motion: Record<string, React.ComponentType<Record<string, unknown>>> = new Proxy(
  {},
  {
    get(_target, prop: string) {
      if (!cache.has(prop)) {
        const Tag = prop as keyof JSX.IntrinsicElements;
        const Comp = React.forwardRef<HTMLElement, Record<string, unknown>>((props, ref) =>
          React.createElement(Tag as string, { ...stripMotionProps(props), ref }, props.children as React.ReactNode)
        );
        Comp.displayName = 'motion.' + prop;
        cache.set(prop, Comp as React.ComponentType<Record<string, unknown>>);
      }
      return cache.get(prop)!;
    },
  }
);

export function AnimatePresence({ children }: { children?: React.ReactNode }) {
  return <>{children}</>;
}

export function MotionConfig({ children }: { children?: React.ReactNode }) {
  return <>{children}</>;
}

export function useAnimation() {
  return { start: async () => {}, stop: () => {}, set: () => {} };
}

export function useInView() {
  return true;
}

export function useScroll() {
  return { scrollY: { get: () => 0 }, scrollYProgress: { get: () => 0 } };
}

export function useTransform(_val: unknown, _inRange: unknown, outRange: unknown[]) {
  return outRange?.[0] ?? 0;
}

export function useSpring(val: unknown) {
  return val;
}
`,
              },
            },
            'next-navigation.ts': {
              file: {
                contents: `import { useEffect, useState } from 'react';

export type SurfaceRoute = 'landing' | 'dashboard' | 'mobile' | 'onboarding' | 'pricing';

const ROUTE_MAP: Record<string, SurfaceRoute> = {
  '': 'landing',
  '/': 'landing',
  landing: 'landing',
  '/landing': 'landing',
  home: 'landing',
  '/home': 'landing',
  overview: 'landing',
  dashboard: 'dashboard',
  '/dashboard': 'dashboard',
  workspace: 'dashboard',
  '/workspace': 'dashboard',
  app: 'dashboard',
  '/app': 'dashboard',
  mobile: 'mobile',
  '/mobile': 'mobile',
  onboarding: 'onboarding',
  '/onboarding': 'onboarding',
  setup: 'onboarding',
  '/setup': 'onboarding',
  pricing: 'pricing',
  '/pricing': 'pricing',
  billing: 'pricing',
  '/billing': 'pricing',
};

let currentPathname = '/dashboard';
let currentSearch = '';

export function resolveSurfaceFromHref(href: string): SurfaceRoute | null {
  if (!href || typeof href !== 'string') return null;
  const trimmed = href.trim();
  const hashClean = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  const pathOnly = hashClean.split('?')[0].split('#')[0].toLowerCase().replace(/\/+$/, '') || '/';
  if (ROUTE_MAP[pathOnly]) return ROUTE_MAP[pathOnly];
  const segment = pathOnly.replace(/^\/+/, '').split('/')[0] || '';
  return ROUTE_MAP[segment] ?? null;
}

export function navigateToRoute(href: string): SurfaceRoute | null {
  if (!href || typeof href !== 'string') return null;
  const surface = resolveSurfaceFromHref(href);
  const parts = href.split('?');
  currentPathname = surface ? '/' + surface : parts[0] || '/dashboard';
  currentSearch = parts[1] ? '?' + parts[1].split('#')[0] : '';

  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('repostitch:wc-navigate', {
          detail: { href, surface, pathname: currentPathname, search: currentSearch },
        })
      );
      if (surface && window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'repostitch:navigate', surface }, '*');
      }
    } catch {
      // Ignore sandbox restrictions
    }
  }
  return surface;
}

export function useRouter() {
  return {
    push: (href: string) => {
      navigateToRoute(href);
    },
    replace: (href: string) => {
      navigateToRoute(href);
    },
    back: () => {
      if (typeof window !== 'undefined') {
        window.history.back();
      }
    },
    refresh: () => {},
    prefetch: async () => {},
  };
}

export function usePathname() {
  const [pathname, setPathname] = useState(currentPathname);
  useEffect(() => {
    const onNav = (ev: Event) => {
      const detail = (ev as CustomEvent<{ pathname?: string }>).detail;
      if (detail?.pathname) setPathname(detail.pathname);
    };
    window.addEventListener('repostitch:wc-navigate', onNav);
    return () => window.removeEventListener('repostitch:wc-navigate', onNav);
  }, []);
  return pathname;
}

export function useSearchParams() {
  return new URLSearchParams(currentSearch);
}

export function useParams() {
  return {};
}

export function redirect(url: string) {
  navigateToRoute(url);
}
`,
              },
            },
            'next-link.tsx': {
              file: {
                contents: `import React from 'react';
import { navigateToRoute } from './next-navigation';

export default function Link({
  href,
  children,
  className,
  onClick,
  ...rest
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        navigateToRoute(href);
        onClick?.(e);
      }}
      className={className}
      {...rest}
    >
      {children}
    </a>
  );
}
`,
              },
            },
            'next-image.tsx': {
              file: {
                contents: `import React from 'react';

export default function Image({
  src,
  alt,
  width,
  height,
  className,
}: {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  className?: string;
}) {
  return <img src={src} alt={alt} width={width} height={height} className={className} />;
}
`,
              },
            },
            'fetch-shim.ts': {
              file: {
                contents: `const originalFetch = window.fetch.bind(window);
let mockApiEnabled = true;

export function setMockApiEnabled(enabled: boolean) {
  mockApiEnabled = enabled;
}

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (mockApiEnabled && (url.startsWith('/api/') || url.includes('/api/'))) {
    const payload = {
      ok: true,
      mockedBy: 'RepoStitch',
      endpoint: url,
      timestamp: new Date().toISOString(),
      messages: [
        { id: '1', role: 'assistant', content: 'Auto-mocked /api response active in WebContainer.' },
      ],
    };
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return originalFetch(input, init);
};
`,
              },
            },
            stubs: {
              directory: {},
            },
          },
        },
        stitched: {
          directory: {},
        },
      },
    },
  };
}

function streamReadableToLogs(
  readable: ReadableStream<string>,
  level: LogLevel,
  onLog: LogCallback
): Promise<void> {
  const reader = readable.getReader();
  let buffer = '';

  return (async () => {
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;
        buffer += stripAnsi(value);
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const clean = line.trim();
          if (clean && !/^[\\|/\-]+$/.test(clean)) {
            onLog(level, clean);
          }
        }
      }
      if (buffer.trim()) {
        onLog(level, buffer.trim());
      }
    } finally {
      reader.releaseLock();
    }
  })();
}

export async function bootWebContainerSingleton(
  onLog: LogCallback,
  onPhase?: PhaseCallback
): Promise<WebContainer> {
  if (globalThis.__REPOSTITCH_WC_INSTANCE__) {
    return globalThis.__REPOSTITCH_WC_INSTANCE__;
  }

  if (typeof window === 'undefined' || !window.crossOriginIsolated) {
    throw new Error(
      'Cross-Origin Isolation (COOP/COEP) is not active. WebContainer requires crossOriginIsolated === true.'
    );
  }

  if (!globalThis.__REPOSTITCH_WC_PROMISE__) {
    globalThis.__REPOSTITCH_WC_PROMISE__ = (async () => {
      onPhase?.('booting');
      onLog('info', '[webcontainer] Booting browser Node.js kernel...');
      const instance = await WebContainer.boot();
      globalThis.__REPOSTITCH_WC_INSTANCE__ = instance;
      onLog('success', '✓ WebContainer kernel booted');
      return instance;
    })().catch((err) => {
      globalThis.__REPOSTITCH_WC_PROMISE__ = undefined;
      throw err;
    });
  }

  return globalThis.__REPOSTITCH_WC_PROMISE__;
}

export const DEFAULT_INSTALL_TIMEOUT_MS = 120_000;
export const DEFAULT_DEV_SERVER_TIMEOUT_MS = 60_000;

export interface WebContainerTimeoutOptions {
  installTimeoutMs?: number;
  devServerTimeoutMs?: number;
}

export interface SpawnedWebContainerProcess {
  output: ReadableStream<string>;
  exit: Promise<number>;
  kill: () => void;
}

export interface WebContainerLike {
  mount: WebContainer['mount'];
  spawn: (command: string, args: string[]) => Promise<SpawnedWebContainerProcess>;
  on: (event: 'server-ready', listener: (port: number, url: string) => void) => () => void;
}

export async function ensureBaseAndServerWithInstance(
  wc: WebContainerLike,
  onLog: LogCallback,
  onPhase: PhaseCallback,
  onServerReady: (url: string) => void,
  options: WebContainerTimeoutOptions = {}
): Promise<{ wc: WebContainerLike; url: string }> {
  const state = getWcState();
  const installTimeoutMs = options.installTimeoutMs ?? DEFAULT_INSTALL_TIMEOUT_MS;
  const devServerTimeoutMs = options.devServerTimeoutMs ?? DEFAULT_DEV_SERVER_TIMEOUT_MS;

  if (!state.baseMounted) {
    await wc.mount(createBaseFiles());
    state.baseMounted = true;
    onLog('info', '[webcontainer] Mounted Vite + React + Tailwind + Lucide template');
  }

  if (!state.depsInstalled) {
    if (!state.installPromise) {
      state.installPromise = new Promise<void>((resolve, reject) => {
        let settled = false;
        let installProc: SpawnedWebContainerProcess | null = null;

        const finishResolve = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve();
        };

        const finishReject = (err: Error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(err);
        };

        const timer = setTimeout(() => {
          try {
            installProc?.kill();
          } catch {
            // ignore kill errors
          }
          onLog('error', `[npm] npm install timed out after ${installTimeoutMs}ms`);
          finishReject(new Error(`npm install timed out after ${installTimeoutMs}ms`));
        }, installTimeoutMs);

        onPhase('installing');
        onLog('info', '[npm] Running npm install inside WebContainer...');

        void wc
          .spawn('npm', ['install', '--no-audit', '--no-fund'])
          .then((proc) => {
            installProc = proc;
            if (settled) {
              try {
                proc.kill();
              } catch {
                // ignore kill errors
              }
              return;
            }
            void streamReadableToLogs(proc.output, 'info', onLog);
            return proc.exit.then((exitCode) => {
              if (settled) return;
              if (exitCode !== 0) {
                finishReject(new Error(`npm install exited with code ${exitCode}`));
                return;
              }
              state.depsInstalled = true;
              onLog('success', '✓ Dependencies installed (react, vite, tailwindcss, lucide-react)');
              finishResolve();
            });
          })
          .catch((err) => {
            finishReject(err instanceof Error ? err : new Error(String(err)));
          });
      }).catch((err) => {
        state.installPromise = null;
        throw err;
      });
    }
    await state.installPromise;
  }

  if (state.devServerUrl) {
    onServerReady(state.devServerUrl);
    return { wc, url: state.devServerUrl };
  }

  if (!state.devServerPromise) {
    state.devServerPromise = new Promise<string>((resolve, reject) => {
      let settled = false;
      let devProc: SpawnedWebContainerProcess | null = null;

      const unsubscribe = wc.on('server-ready', (_port, url) => {
        if (settled) return;
        state.devServerUrl = url;
        onLog('success', `✓ Vite dev server ready at ${url}`);
        onServerReady(url);
        settled = true;
        clearTimeout(timer);
        unsubscribe();
        resolve(url);
      });

      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        unsubscribe();
        reject(err);
      };

      const timer = setTimeout(() => {
        try {
          devProc?.kill();
        } catch {
          // ignore kill errors
        }
        onLog('error', `[vite] Vite dev server timed out after ${devServerTimeoutMs}ms`);
        fail(new Error(`Vite dev server timed out after ${devServerTimeoutMs}ms`));
      }, devServerTimeoutMs);

      void wc
        .spawn('npm', ['run', 'dev'])
        .then((proc) => {
          devProc = proc;
          if (settled) {
            try {
              proc.kill();
            } catch {
              // ignore kill errors
            }
            return;
          }
          void streamReadableToLogs(proc.output, 'info', onLog);
          return proc.exit.then((code) => {
            if (!settled) {
              fail(new Error(`Vite dev server exited unexpectedly (code ${code})`));
            }
          });
        })
        .catch((err) => {
          fail(err instanceof Error ? err : new Error(String(err)));
        });
    }).catch((err) => {
      state.devServerPromise = null;
      throw err;
    });
  }

  const url = await state.devServerPromise;
  return { wc, url };
}

async function ensureBaseAndServer(
  onLog: LogCallback,
  onPhase: PhaseCallback,
  onServerReady: (url: string) => void,
  options: WebContainerTimeoutOptions = {}
): Promise<{ wc: WebContainer; url: string }> {
  const wc = await bootWebContainerSingleton(onLog, onPhase);
  const res = await ensureBaseAndServerWithInstance(wc, onLog, onPhase, onServerReady, options);
  return { wc, url: res.url };
}

interface StubFileEntry {
  fileName: string;
  code: string;
}

interface PreparedModule {
  exportName: string;
  fileName: string;
  repoSlug: string;
  componentName: string;
  filePath: string;
  accent: 'primary' | 'secondary';
  mode: 'live-source' | 'sandbox-adapter';
  code: string;
  stubs: StubFileEntry[];
}

function generateStubForImport(
  stubFileName: string,
  clause: string
): StubFileEntry {
  const namedMatches: string[] = [];
  let defaultName: string | null = null;
  let namespaceName: string | null = null;

  const trimmed = clause.trim();
  const nsMatch = trimmed.match(/\*\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
  if (nsMatch) {
    namespaceName = nsMatch[1];
  }

  const braceMatch = trimmed.match(/\{([\s\S]*)\}/);
  if (braceMatch) {
    const items = braceMatch[1].split(',');
    for (const raw of items) {
      const cleaned = raw.replace(/\btype\s+/g, '').trim();
      if (!cleaned) continue;
      const aliasParts = cleaned.split(/\s+as\s+/);
      const originalName = aliasParts[0].trim();
      if (originalName && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(originalName)) {
        namedMatches.push(originalName);
      }
    }
  }

  const beforeBrace = trimmed.replace(/\{[\s\S]*\}/, '').replace(/\*\s+as\s+[A-Za-z_$][A-Za-z0-9_$]*/, '').replace(/,/g, '').trim();
  if (beforeBrace && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(beforeBrace)) {
    defaultName = beforeBrace;
  }

  const makeSymbolExport = (name: string): string => {
    if (name.startsWith('use')) {
      return `export function ${name}(..._args: unknown[]) {
  return {
    data: [],
    items: [],
    isLoading: false,
    open: false,
    setOpen: () => {},
    toggle: () => {},
    toast: () => {},
    theme: 'dark',
    setTheme: () => {},
  };
}`;
    }
    if (/^[A-Z]/.test(name)) {
      return `export const ${name} = React.forwardRef<HTMLDivElement, Record<string, unknown>>((props, ref) => {
  const { children, className, ...rest } = props ?? {};
  return (
    <div ref={ref} data-stub="${name}" className={typeof className === 'string' ? className : ''} {...(rest as Record<string, unknown>)}>
      {children as React.ReactNode}
    </div>
  );
});`;
    }
    return `export const ${name} = (..._args: unknown[]) => ({});`;
  };

  const uniqueNamed = Array.from(new Set(namedMatches));
  const namedDeclarations = uniqueNamed.map(makeSymbolExport).join('\n\n');

  const defaultExport = defaultName
    ? `const DefaultStub = React.forwardRef<HTMLDivElement, Record<string, unknown>>((props, ref) => {
  const { children, className } = props ?? {};
  return (
    <div ref={ref} data-stub="${defaultName}" className={typeof className === 'string' ? className : ''}>
      {children as React.ReactNode}
    </div>
  );
});
export default DefaultStub;`
    : `export default function DefaultStub({ children }: { children?: React.ReactNode }) {
  return <>{children}</>;
}`;

  const nsComment = namespaceName ? `// Namespace stub for ${namespaceName}\n` : '';

  return {
    fileName: stubFileName,
    code: `import React from 'react';
${nsComment}
${namedDeclarations}

${defaultExport}
`,
  };
}

function tryPrepareLiveSource(
  repo: RepoItem,
  comp: RepoComponent,
  rawSource: string,
  idx: number
): PreparedModule | null {
  // Skip non-React or Node-server-only files cleanly
  if (/<template[\s>]/i.test(rawSource) || /\bfrom\s+['"](node:)?(fs|child_process|net|tls|dns|path)['"]/.test(rawSource)) {
    return null;
  }

  let transformed = rawSource
    .replace(/^['"]use client['"];?\s*/gm, '')
    .replace(/^['"]use server['"];?\s*/gm, '')
    .replace(/import\s+type\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*/g, '')
    // Strip side-effect CSS/asset/styles imports (including extensionless ~/styles or ./styles)
    .replace(/^\s*import\s+['"][^'"]+['"];?\s*$/gm, '');

  const stubs: StubFileEntry[] = [];
  let stubCounter = 0;

  const knownShims: Record<string, string> = {
    'next/navigation': '../mocks/next-navigation',
    'next/link': '../mocks/next-link',
    'next/image': '../mocks/next-image',
    'framer-motion': '../mocks/framer-motion',
    'motion/react': '../mocks/framer-motion',
    clsx: '../mocks/cva-clsx',
    'tailwind-merge': '../mocks/cva-clsx',
    'class-variance-authority': '../mocks/cva-clsx',
    '@/lib/utils': '../mocks/cva-clsx',
    '~/lib/utils': '../mocks/cva-clsx',
    '~/styles': '../styles',
    '@/styles': '../styles',
  };

  // Rewrite import clauses to built-in shims or generated per-import stubs
  transformed = transformed.replace(
    /import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]\s*;?/g,
    (fullMatch, clause: string, spec: string) => {
      if (spec === 'react' || spec === 'react-dom' || spec === 'react-dom/client' || spec === 'lucide-react') {
        return fullMatch;
      }
      if (repo.mockDataMode && knownShims[spec]) {
        return `import ${clause} from '${knownShims[spec]}';`;
      }
      if (knownShims[spec]) {
        return `import ${clause} from '${knownShims[spec]}';`;
      }
      if (/^[~@]\//.test(spec) && /styles|css|scss|sass|less/i.test(spec)) {
        return `import ${clause} from '../styles';`;
      }

      // Generate a per-import stub for relative, alias, or external unbundled packages
      const stubFile = `stub_${sanitizeIdentifier(repo.slug)}_${idx}_${stubCounter++}.tsx`;
      stubs.push(generateStubForImport(stubFile, clause));
      return `import ${clause} from '../mocks/stubs/${stubFile.replace(/\.tsx$/, '')}';`;
    }
  );

  // Rewrite re-exports (export ... from '~/...') to safe stubs so Vite import analysis never chokes
  transformed = transformed.replace(
    /^\s*export\s+(?:\*|\{[^}]*\})\s+from\s+['"]([^'"]+)['"]\s*;?\s*$/gm,
    (_fullMatch, spec: string) => {
      if (spec === 'react' || spec === 'lucide-react') return _fullMatch;
      return '';
    }
  );

  // Detect default or named React component export
  let hasDefaultExport = /export\s+default\s+/.test(transformed);
  let exportedSymbol: string | null = hasDefaultExport ? 'default' : null;

  if (!hasDefaultExport) {
    const cleanPascal = comp.name.replace(/\s+/g, '');
    const exactMatch = transformed.match(
      new RegExp(`export\\s+(?:function|const|class)\\s+(${cleanPascal})\\b`)
    );
    const anyPascalMatch = transformed.match(/export\s+(?:function|const|class)\s+([A-Z][A-Za-z0-9_]*)/);
    const exportListMatch = transformed.match(/export\s*\{([^}]+)\}/);

    if (exactMatch) {
      exportedSymbol = exactMatch[1];
    } else if (anyPascalMatch) {
      exportedSymbol = anyPascalMatch[1];
    } else if (exportListMatch) {
      const candidates = exportListMatch[1]
        .split(',')
        .map((s) => s.trim().split(/\s+as\s+/).pop()?.trim() || '')
        .filter((s) => /^[A-Z][A-Za-z0-9_]*$/.test(s));
      if (candidates.length > 0) {
        exportedSymbol = candidates[0];
      }
    }
  }

  if (!exportedSymbol) {
    return null;
  }

  const safeBase = sanitizeIdentifier(`${repo.slug}_${comp.name}_${idx}`);
  const finalCode =
    exportedSymbol === 'default'
      ? `${transformed}\n`
      : `${transformed}\nexport default ${exportedSymbol};\n`;

  return {
    exportName: safeBase,
    fileName: `${safeBase}.tsx`,
    repoSlug: repo.slug,
    componentName: comp.name,
    filePath: comp.filePath,
    accent: repo.accent,
    mode: 'live-source',
    code: finalCode,
    stubs,
  };
}

type WidgetArchetype = 'chat' | 'table' | 'canvas' | 'sidebar' | 'settings' | 'generic';

function detectArchetype(name: string, filePath: string): WidgetArchetype {
  const combined = `${name} ${filePath}`.toLowerCase();
  if (/chat|message|prompt|markdown|stream/.test(combined)) return 'chat';
  if (/table|data|grid|list|row/.test(combined)) return 'table';
  if (/canvas|draw|board|shape|toolbar|diagram/.test(combined)) return 'canvas';
  if (/sidebar|nav|menu|command|docs|page/.test(combined)) return 'sidebar';
  if (/setting|model|auth|session|token|dialog|modal/.test(combined)) return 'settings';
  return 'generic';
}

function buildInteractiveSandboxAdapter(
  repo: RepoItem,
  comp: RepoComponent,
  rawSource: string | null,
  idx: number
): PreparedModule {
  const safeBase = sanitizeIdentifier(`${repo.slug}_${comp.name}_${idx}`);
  const exportName = safeBase;
  const fileName = `${safeBase}.tsx`;
  const archetype = detectArchetype(comp.name, comp.filePath);

  const snippetString = (rawSource ?? `// ${comp.filePath}\n// Interactive Obsidian sandbox widget`)
    .split('\n')
    .slice(0, 16)
    .join('\n');
  const contractString = JSON.stringify(comp.propsContract ?? {}, null, 2);
  const accentHex = repo.accent === 'secondary' ? '#06B6D4' : '#8B5CF6';

  const adapterCode = `import React, { useState } from 'react';
import {
  Sparkles,
  Terminal,
  RefreshCw,
  Code2,
  Send,
  Layers,
  CheckCircle2,
  Sliders,
} from 'lucide-react';

const RAW_SNIPPET = ${JSON.stringify(snippetString)};
const PROPS_CONTRACT_TEXT = ${JSON.stringify(contractString)};
const ARCHETYPE = ${JSON.stringify(archetype)};

export default function ${exportName}() {
  const [showCode, setShowCode] = useState(false);
  const [mockStatus, setMockStatus] = useState<string>('${repo.mockDataMode ? 'Mock Mode ON' : 'Live Mode'}');

  // Chat widget state
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<Array<{ role: string; text: string }>>([
    { role: 'assistant', text: 'Connected ${comp.name} stream to stitched workspace state.' },
  ]);

  // Table widget state
  const [tableFilter, setTableFilter] = useState('');
  const [selectedRow, setSelectedRow] = useState(0);
  const tableRows = [
    { name: 'auth-edge.tsx', status: 'Synced', size: '12kb' },
    { name: 'stream-panel.tsx', status: 'Active', size: '18kb' },
    { name: 'canvas-node.tsx', status: 'Ready', size: '9kb' },
  ].filter((r) => r.name.toLowerCase().includes(tableFilter.toLowerCase()));

  // Canvas widget state
  const [nodes, setNodes] = useState<string[]>(['Auth Edge', 'LLM Stream']);

  // Sidebar / Command widget state
  const [activeTab, setActiveTab] = useState('Overview');

  // Settings / Generic widget state
  const [selectedModel, setSelectedModel] = useState('gpt-4o-mini (mock)');
  const [isEnabled, setIsEnabled] = useState(true);

  const runMockApiCheck = async () => {
    try {
      const res = await fetch('/api/stitch/ping', { signal: AbortSignal.timeout(10_000) });
      const data = await res.json();
      const msg = typeof data?.messages?.[0]?.content === 'string'
        ? data.messages[0].content
        : '200 OK · Mock API active';
      setMockStatus(msg);
    } catch {
      setMockStatus('Mock response ready');
    }
  };

  const sendChatMessage = () => {
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    setMessages((prev) => [
      ...prev.slice(-3),
      { role: 'user', text: trimmed },
      { role: 'assistant', text: 'Mocked SSE response for "' + trimmed + '" via ${repo.slug}.' },
    ]);
    setChatInput('');
  };

  return (
    <div className="rounded-lg border border-[#27272A] bg-[#18181B] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: '${accentHex}' }}
          />
          <span className="font-mono text-xs text-zinc-200 truncate">${repo.slug}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#202026] border border-[#3F3F46] text-[#06B6D4]">
            ${comp.name}
          </span>
          <button
            type="button"
            onClick={() => setShowCode((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#202026] border border-[#3F3F46] text-[11px] font-mono text-zinc-200 hover:border-[#8B5CF6]"
          >
            <Code2 className="w-3 h-3" />
            <span>{showCode ? 'UI' : 'Code'}</span>
          </button>
        </div>
      </div>

      <div className="text-[11px] font-mono text-zinc-400 truncate">${comp.filePath}</div>

      {showCode ? (
        <div className="space-y-2">
          <pre className="text-[11px] font-mono text-zinc-300 bg-[#09090B] p-2.5 rounded border border-[#27272A] overflow-x-auto max-h-40">
            {RAW_SNIPPET}
          </pre>
          <pre className="text-[11px] font-mono text-zinc-400 bg-[#09090B] p-2 rounded border border-[#27272A] overflow-x-auto">
            {PROPS_CONTRACT_TEXT}
          </pre>
        </div>
      ) : (
        <div className="rounded border border-[#27272A] bg-[#121215] p-3 space-y-2.5">
          {ARCHETYPE === 'chat' && (
            <div className="space-y-2">
              <div className="space-y-1.5 max-h-28 overflow-y-auto">
                {messages.map((m, i) => (
                  <div
                    key={i}
                    className={
                      m.role === 'user'
                        ? 'ml-6 px-2.5 py-1.5 rounded bg-[#202026] border border-[#3F3F46] text-xs text-zinc-100'
                        : 'mr-4 px-2.5 py-1.5 rounded bg-[#18181B] border border-[#27272A] text-xs text-zinc-300'
                    }
                  >
                    {m.text}
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') sendChatMessage();
                  }}
                  placeholder="Send message to ${comp.name}..."
                  className="flex-1 min-w-0 px-2.5 py-1 rounded bg-[#09090B] border border-[#27272A] text-xs font-mono text-zinc-100 focus:outline-none focus:border-[#06B6D4]"
                />
                <button
                  type="button"
                  onClick={sendChatMessage}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#06B6D4] text-[#09090B] text-xs font-semibold"
                >
                  <Send className="w-3 h-3" />
                  <span>Send</span>
                </button>
              </div>
            </div>
          )}

          {ARCHETYPE === 'table' && (
            <div className="space-y-2">
              <input
                type="search"
                value={tableFilter}
                onChange={(e) => setTableFilter(e.target.value)}
                placeholder="Filter rows..."
                className="w-full px-2.5 py-1 rounded bg-[#09090B] border border-[#27272A] text-xs font-mono text-zinc-100 focus:outline-none focus:border-[#8B5CF6]"
              />
              <div className="divide-y divide-[#27272A] rounded border border-[#27272A] bg-[#09090B]">
                {tableRows.map((row, idx) => (
                  <button
                    key={row.name}
                    type="button"
                    onClick={() => setSelectedRow(idx)}
                    className={
                      'w-full px-2.5 py-1.5 flex items-center justify-between text-xs font-mono ' +
                      (selectedRow === idx ? 'bg-[#202026] text-zinc-100' : 'text-zinc-400 hover:text-zinc-200')
                    }
                  >
                    <span>{row.name}</span>
                    <span className="text-[#06B6D4]">{row.status} · {row.size}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {ARCHETYPE === 'canvas' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 p-2.5 rounded border border-[#27272A] bg-[#09090B]">
                {nodes.map((n, i) => (
                  <React.Fragment key={i}>
                    <span className="px-2.5 py-1 rounded bg-[#18181B] border border-[#8B5CF6]/60 text-xs font-mono text-zinc-100">
                      {n}
                    </span>
                    {i < nodes.length - 1 && <span className="text-[#06B6D4] font-mono text-xs">→</span>}
                  </React.Fragment>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setNodes((prev) => [...prev.slice(-3), 'Node #' + (prev.length + 1)])}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#202026] border border-[#3F3F46] text-xs font-mono text-zinc-200 hover:border-[#06B6D4]"
              >
                <Layers className="w-3 h-3 text-[#06B6D4]" />
                <span>Add Canvas Node</span>
              </button>
            </div>
          )}

          {ARCHETYPE === 'sidebar' && (
            <div className="flex flex-wrap gap-1.5">
              {['Overview', 'Components', 'Tokens', 'Exports'].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={
                    'px-2.5 py-1 rounded text-xs font-mono border ' +
                    (activeTab === tab
                      ? 'bg-[#23005C] border-[#8B5CF6] text-[#E9DDFF]'
                      : 'bg-[#09090B] border-[#27272A] text-zinc-400 hover:text-zinc-200')
                  }
                >
                  {tab}
                </button>
              ))}
            </div>
          )}

          {ARCHETYPE === 'settings' && (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sliders className="w-3.5 h-3.5 text-[#8B5CF6]" />
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="px-2 py-1 rounded bg-[#09090B] border border-[#27272A] text-xs font-mono text-zinc-100"
                >
                  <option value="gpt-4o-mini (mock)">gpt-4o-mini (mock)</option>
                  <option value="claude-sonnet (mock)">claude-sonnet (mock)</option>
                  <option value="gemini-flash (mock)">gemini-flash (mock)</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => setIsEnabled((v) => !v)}
                className={
                  'px-2.5 py-1 rounded text-xs font-mono border ' +
                  (isEnabled
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-[#09090B] border-[#27272A] text-zinc-400')
                }
              >
                {isEnabled ? 'Enabled' : 'Paused'}
              </button>
            </div>
          )}

          {ARCHETYPE === 'generic' && (
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs text-zinc-200">
                <Sparkles className="w-3.5 h-3.5 text-[#8B5CF6]" />
                <span>Interactive {isEnabled ? 'Active' : 'Standby'}</span>
              </span>
              <button
                type="button"
                onClick={() => setIsEnabled((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#202026] border border-[#3F3F46] text-xs font-mono text-zinc-200 hover:border-[#8B5CF6]"
              >
                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                <span>Toggle State</span>
              </button>
            </div>
          )}

          <div className="flex items-center justify-between pt-1.5 border-t border-[#27272A]">
            <button
              type="button"
              onClick={() => void runMockApiCheck()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#23005C] border border-[#8B5CF6]/50 text-[#E9DDFF] text-xs font-mono hover:opacity-90"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Test /api Mock</span>
            </button>
            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400 truncate max-w-[180px]">
              <Terminal className="w-3 h-3 shrink-0" />
              <span className="truncate">{String(mockStatus)}</span>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
`;

  return {
    exportName,
    fileName,
    repoSlug: repo.slug,
    componentName: comp.name,
    filePath: comp.filePath,
    accent: repo.accent,
    mode: 'sandbox-adapter',
    code: adapterCode,
    stubs: [],
  };
}

function buildThreeSurfaceAppCode(params: {
  projectTitle: string;
  repos: RepoItem[];
  blueprint: ProductBlueprint;
  modules: PreparedModule[];
  standalone?: boolean;
}): string {
  const { repos, blueprint, modules, standalone } = params;
  const imports = standalone
    ? ''
    : modules.map((m) => `import ${m.exportName} from './stitched/${m.exportName}';`).join('\n');

  const anyMockEnabled = repos.some((r) => r.mockDataMode);

  const dashboardCards = standalone
    ? blueprint.dashboard.modules
        .map(
          (mod) => `            <div key=${JSON.stringify(mod.repoSlug + mod.title)} className="rounded-lg border border-[#27272A] bg-[#18181B] p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-[#06B6D4]">${mod.repoSlug}</span>
                <span className="text-zinc-400">${mod.metric}</span>
              </div>
              <div className="text-sm font-semibold text-zinc-100">${mod.title}</div>
              <p className="text-xs text-zinc-400">${mod.summary}</p>
            </div>`
        )
        .join('\n')
    : modules
        .map(
          (m) => `            <ComponentErrorBoundary title=${JSON.stringify(m.componentName)} repoSlug=${JSON.stringify(m.repoSlug)}>
              <div className="rounded-lg border border-[#27272A] bg-[#18181B]/90 p-3 space-y-2">
                ${
                  m.mode === 'live-source'
                    ? `<div className="flex items-center justify-between text-[11px] font-mono pb-1.5 border-b border-[#27272A]">
                  <span className="text-zinc-300">${m.repoSlug} · ${m.componentName}</span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">Live Source</span>
                </div>`
                    : ''
                }
                <${m.exportName} />
              </div>
            </ComponentErrorBoundary>`
        )
        .join('\n');

  const safeBlueprintJson = JSON.stringify(blueprint, null, 2);

  return `import React, { useEffect, useState } from 'react';
${
  standalone
    ? ''
    : "import { ComponentErrorBoundary } from './components/ComponentErrorBoundary';\nimport { setMockApiEnabled } from './mocks/fetch-shim';\nimport Link from './mocks/next-link';\nimport { resolveSurfaceFromHref } from './mocks/next-navigation';"
}
${imports}

type SurfaceMode = 'landing' | 'dashboard' | 'mobile' | 'onboarding' | 'pricing';

const BLUEPRINT = ${safeBlueprintJson};
const SURFACE_TABS: Array<{ id: SurfaceMode; label: string; href: string }> = [
  { id: 'landing', label: 'Landing Page', href: '/landing' },
  { id: 'dashboard', label: 'Dashboard', href: '/dashboard' },
  { id: 'mobile', label: 'Mobile App', href: '/mobile' },
  { id: 'onboarding', label: 'Onboarding', href: '/onboarding' },
  { id: 'pricing', label: 'Pricing', href: '/pricing' },
];
const VALID_SURFACES = new Set<SurfaceMode>(['landing', 'dashboard', 'mobile', 'onboarding', 'pricing']);

export default function App() {
  const [surface, setSurface] = useState<SurfaceMode>('dashboard');
  const [activeNav, setActiveNav] = useState(BLUEPRINT.dashboard.navItems[0] || 'Overview');
  const [activeMobileTab, setActiveMobileTab] = useState(BLUEPRINT.mobile.tabs[0] || 'Home');
  const [selectedTier, setSelectedTier] = useState(BLUEPRINT.landing.pricingTiers[1]?.name || 'Pro Studio');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [waitlistEmail, setWaitlistEmail] = useState('');
  const [waitlistJoined, setWaitlistJoined] = useState(false);
  const [workspaceName, setWorkspaceName] = useState(BLUEPRINT.productName + ' Team');
  const [onboardingStep, setOnboardingStep] = useState(0);
  const [selectedRole, setSelectedRole] = useState(BLUEPRINT.onboarding?.roles?.[0] || 'Full-Stack Engineer');
  const [onboardingProvisioned, setOnboardingProvisioned] = useState(false);
  const [mobileToast, setMobileToast] = useState<string | null>(null);

  const syncSharedPatch = (patch: Record<string, string | number | boolean | null>) => {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'repostitch:state-sync', surface, patch }, '*');
      }
    } catch {
      // Ignore sandboxed parent restrictions
    }
  };

  useEffect(() => {
    ${standalone ? '' : `setMockApiEnabled(${anyMockEnabled});`}
    const onWcNavigate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ href?: string; surface?: SurfaceMode | null }>).detail;
      const nextSurface =
        detail?.surface && VALID_SURFACES.has(detail.surface)
          ? detail.surface
          : ${standalone ? 'null' : 'detail?.href ? resolveSurfaceFromHref(detail.href) : null'};
      if (nextSurface && VALID_SURFACES.has(nextSurface)) {
        setSurface(nextSurface);
      }
    };
    const onMessage = (ev: MessageEvent) => {
      const data = ev.data as {
        type?: string;
        surface?: SurfaceMode;
        state?: Record<string, unknown>;
      } | null;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'repostitch:navigate' && data.surface && VALID_SURFACES.has(data.surface)) {
        setSurface(data.surface);
      }
      if (data.type === 'repostitch:state-update' && data.state && typeof data.state === 'object') {
        if (typeof data.state.userEmail === 'string') setWaitlistEmail(data.state.userEmail);
        if (typeof data.state.workspaceName === 'string') setWorkspaceName(data.state.workspaceName);
        if (typeof data.state.selectedTier === 'string') setSelectedTier(data.state.selectedTier);
        if (typeof data.state.selectedRole === 'string') setSelectedRole(data.state.selectedRole);
        if (data.state.billingCycle === 'monthly' || data.state.billingCycle === 'annual') {
          setBillingCycle(data.state.billingCycle);
        }
      }
    };
    window.addEventListener('repostitch:wc-navigate', onWcNavigate);
    window.addEventListener('message', onMessage);
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'repostitch:ready', surface: 'dashboard' }, '*');
      }
    } catch {
      // Ignore
    }
    return () => {
      window.removeEventListener('repostitch:wc-navigate', onWcNavigate);
      window.removeEventListener('message', onMessage);
    };
  }, []);

  const onboardingSteps = BLUEPRINT.onboarding?.steps?.length
    ? BLUEPRINT.onboarding.steps
    : [
        { title: 'Workspace Identity', description: 'Configure organization name and role.', repoSlug: BLUEPRINT.repoRoleMap[0]?.slug || 'core/app' },
        { title: 'Verify Stitched Stack', description: 'Confirm connected repositories and environment contracts.', repoSlug: BLUEPRINT.repoRoleMap[1]?.slug || 'core/api' },
        { title: 'Launch Production', description: 'Provision live runtime and jump into the dashboard.', repoSlug: BLUEPRINT.repoRoleMap[0]?.slug || 'core/app' },
      ];
  const onboardingRoles = BLUEPRINT.onboarding?.roles?.length
    ? BLUEPRINT.onboarding.roles
    : ['Full-Stack Engineer', 'Product Architect', 'AI Platform Lead'];
  const pricingWorkflowSteps = BLUEPRINT.pricing?.workflowSteps?.length
    ? BLUEPRINT.pricing.workflowSteps
    : BLUEPRINT.repoRoleMap.map((r, idx) => ({
        stage: 'Stage ' + (idx + 1),
        repoSlug: r.slug,
        action: r.contribution || r.role,
      }));

  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex flex-col">
      <header className="min-h-12 border-b border-[#27272A] bg-[#121215] px-4 py-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
          <span className="text-sm font-semibold tracking-tight truncate">{BLUEPRINT.productName}</span>
          <span className="hidden sm:inline font-mono text-[11px] text-zinc-400 truncate">
            · {BLUEPRINT.tagline}
          </span>
        </div>

        <nav aria-label="Surface navigation" className="flex flex-wrap items-center gap-1 p-0.5 rounded bg-[#18181B] border border-[#27272A]">
          {SURFACE_TABS.map((tab) =>
            ${
              standalone
                ? `<button
              key={tab.id}
              type="button"
              onClick={() => setSurface(tab.id)}
              className={
                'px-2.5 py-1 rounded text-xs font-mono transition-colors ' +
                (surface === tab.id
                  ? 'bg-[#202026] text-zinc-100 border border-[#3F3F46]'
                  : 'text-zinc-400 hover:text-zinc-200')
              }
            >
              {tab.label}
            </button>`
                : `<Link
              key={tab.id}
              href={tab.href}
              className={
                'px-2.5 py-1 rounded text-xs font-mono transition-colors ' +
                (surface === tab.id
                  ? 'bg-[#202026] text-zinc-100 border border-[#3F3F46]'
                  : 'text-zinc-400 hover:text-zinc-200')
              }
            >
              {tab.label}
            </Link>`
            }
          )}
        </nav>
      </header>

      {surface === 'landing' && (
        <main className="flex-1 max-w-4xl mx-auto w-full p-6 space-y-8">
          <section className="rounded-xl border border-[#27272A] bg-[#18181B] p-6 text-center space-y-4">
            <span className="inline-block px-2.5 py-1 rounded-full bg-[#23005C] border border-[#8B5CF6]/50 text-[#E9DDFF] font-mono text-xs">
              {BLUEPRINT.targetAudience}
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{BLUEPRINT.landing.heroHeadline}</h1>
            <p className="text-sm text-zinc-400 max-w-xl mx-auto">{BLUEPRINT.landing.heroSubheadline}</p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <input
                type="email"
                value={waitlistEmail}
                onChange={(e) => {
                  setWaitlistEmail(e.target.value);
                  syncSharedPatch({ userEmail: e.target.value });
                }}
                placeholder="founder@company.dev"
                className="px-3 py-2 rounded bg-[#09090B] border border-[#3F3F46] text-xs font-mono text-zinc-100"
              />
              <button
                type="button"
                onClick={() => setWaitlistJoined(true)}
                className="px-4 py-2 rounded bg-[#8B5CF6] text-[#09090B] text-xs font-semibold"
              >
                {waitlistJoined ? 'Access Requested ✓' : BLUEPRINT.landing.primaryCta}
              </button>
              <button
                type="button"
                onClick={() => setSurface('dashboard')}
                className="px-4 py-2 rounded bg-[#202026] border border-[#3F3F46] text-xs font-semibold text-zinc-100"
              >
                {BLUEPRINT.landing.secondaryCta}
              </button>
            </div>
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {BLUEPRINT.landing.features.map((feat, i) => (
              <div key={i} className="rounded-lg border border-[#27272A] bg-[#18181B] p-4 space-y-1.5">
                <div className="font-mono text-[11px] text-[#06B6D4]">{feat.sourceRepo}</div>
                <div className="text-sm font-semibold">{feat.title}</div>
                <p className="text-xs text-zinc-400">{feat.description}</p>
              </div>
            ))}
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {BLUEPRINT.landing.pricingTiers.map((tier) => (
              <button
                key={tier.name}
                type="button"
                onClick={() => {
                  setSelectedTier(tier.name);
                  syncSharedPatch({ selectedTier: tier.name });
                }}
                className={
                  'text-left rounded-lg border p-4 space-y-1 transition-colors ' +
                  (selectedTier === tier.name
                    ? 'border-[#8B5CF6] bg-[#23005C]/30'
                    : 'border-[#27272A] bg-[#18181B]')
                }
              >
                <div className="text-xs font-mono text-zinc-400">{tier.name}</div>
                <div className="text-lg font-bold">{tier.price}</div>
                <div className="text-xs text-zinc-400">{tier.summary}</div>
              </button>
            ))}
          </section>
        </main>
      )}

      {surface === 'dashboard' && (
        <div className="flex-1 grid grid-cols-1 md:grid-cols-12">
          <aside className="md:col-span-4 border-b md:border-b-0 md:border-r border-[#27272A] bg-[#121215] p-3 space-y-3">
            <div className="space-y-1">
              {BLUEPRINT.dashboard.navItems.map((nav) => (
                <button
                  key={nav}
                  type="button"
                  onClick={() => setActiveNav(nav)}
                  className={
                    'w-full text-left px-2.5 py-1.5 rounded text-xs font-medium ' +
                    (activeNav === nav
                      ? 'bg-[#202026] text-zinc-100 border border-[#3F3F46]'
                      : 'text-zinc-400 hover:text-zinc-200')
                  }
                >
                  {nav}
                </button>
              ))}
            </div>

            <div className="pt-2 border-t border-[#27272A] space-y-1.5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-zinc-400 px-1">
                Repo Roles
              </div>
              {BLUEPRINT.repoRoleMap.map((r) => (
                <div key={r.slug} className="px-2.5 py-1.5 rounded bg-[#18181B] border border-[#27272A] space-y-0.5">
                  <div className="font-mono text-[11px] text-[#06B6D4] truncate">{r.slug}</div>
                  <div className="text-[11px] text-zinc-300 truncate">{r.role}</div>
                </div>
              ))}
            </div>
          </aside>

          <main className="md:col-span-8 p-3 space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {BLUEPRINT.dashboard.kpis.map((kpi) => (
                <div key={kpi.label} className="rounded-lg border border-[#27272A] bg-[#18181B] p-2.5">
                  <div className="text-[11px] font-mono text-zinc-400 truncate">{kpi.label}</div>
                  <div className="text-base font-bold text-zinc-100">{kpi.value}</div>
                  <div className="text-[11px] font-mono text-emerald-400">{kpi.delta}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3">
${
  dashboardCards ||
  `              <div className="rounded-lg border border-[#27272A] bg-[#18181B] p-6 text-center text-sm text-zinc-400">
                Select at least one component on a Repo Node to render it here.
              </div>`
}
            </div>
          </main>
        </div>
      )}

      {surface === 'mobile' && (
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-[330px] rounded-[28px] border-4 border-[#3F3F46] bg-[#121215] overflow-hidden shadow-2xl flex flex-col min-h-[540px]">
            <div className="h-6 bg-[#09090B] flex items-center justify-center">
              <span className="w-16 h-1.5 rounded-full bg-[#27272A]" />
            </div>
            <div className="p-4 flex-1 space-y-3 overflow-y-auto">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-mono text-[11px] text-[#06B6D4]">{activeMobileTab}</div>
                  <div className="text-sm font-semibold">{BLUEPRINT.mobile.greeting}</div>
                </div>
                <span className="w-7 h-7 rounded-full bg-[#23005C] border border-[#8B5CF6]/50 flex items-center justify-center text-xs font-mono">
                  AI
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {BLUEPRINT.mobile.quickActions.map((act) => (
                  <button
                    key={act}
                    type="button"
                    onClick={() => setMobileToast('Triggered: ' + act)}
                    className="px-2.5 py-1 rounded-full bg-[#202026] border border-[#3F3F46] text-[11px] font-mono text-zinc-100"
                  >
                    {act}
                  </button>
                ))}
              </div>

              {mobileToast && (
                <div className="px-2.5 py-1.5 rounded bg-[#003640]/50 border border-[#06B6D4]/40 font-mono text-[11px] text-[#ACEDFF]">
                  {mobileToast}
                </div>
              )}

              <div className="space-y-2">
                {BLUEPRINT.mobile.cards.map((card, idx) => (
                  <div key={idx} className="rounded-xl border border-[#27272A] bg-[#18181B] p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-100">{card.title}</span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#202026] text-[#8B5CF6]">
                        {card.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400">{card.subtitle}</p>
                    <div className="font-mono text-[10px] text-zinc-500">{card.repoSlug}</div>
                  </div>
                ))}
              </div>
            </div>

            <nav className="h-12 border-t border-[#27272A] bg-[#09090B] px-2 flex items-center justify-around">
              {BLUEPRINT.mobile.tabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveMobileTab(tab)}
                  className={
                    'px-2 py-1 rounded text-[11px] font-mono ' +
                    (activeMobileTab === tab ? 'text-[#06B6D4]' : 'text-zinc-500')
                  }
                >
                  {tab}
                </button>
              ))}
            </nav>
          </div>
        </main>
      )}

      {surface === 'onboarding' && (
        <main className="flex-1 max-w-3xl mx-auto w-full p-6 space-y-6">
          <section className="rounded-xl border border-[#27272A] bg-[#18181B] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-wider text-[#06B6D4]">
                  Onboarding · Step {onboardingStep + 1} of {onboardingSteps.length}
                </div>
                <h1 className="text-xl font-bold mt-1">
                  {BLUEPRINT.onboarding?.welcomeHeadline || ('Set up ' + BLUEPRINT.productName)}
                </h1>
              </div>
              <div className="flex items-center gap-1.5">
                {onboardingSteps.map((step, idx) => (
                  <button
                    key={step.title}
                    type="button"
                    onClick={() => setOnboardingStep(idx)}
                    className={
                      'px-2.5 py-1 rounded text-xs font-mono ' +
                      (onboardingStep === idx
                        ? 'bg-[#8B5CF6] text-[#09090B] font-semibold'
                        : 'bg-[#202026] text-zinc-400 border border-[#3F3F46]')
                    }
                  >
                    {idx + 1}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="font-mono text-[11px] text-zinc-400">Workspace Name</span>
                <input
                  type="text"
                  value={workspaceName}
                  onChange={(e) => {
                    setWorkspaceName(e.target.value);
                    syncSharedPatch({ workspaceName: e.target.value });
                  }}
                  className="w-full px-3 py-2 rounded bg-[#09090B] border border-[#3F3F46] text-xs font-mono text-zinc-100"
                />
              </label>

              <div className="space-y-1.5">
                <div className="font-mono text-[11px] text-zinc-400">Select Role</div>
                <div className="flex flex-wrap gap-2">
                  {onboardingRoles.map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => {
                        setSelectedRole(role);
                        syncSharedPatch({ selectedRole: role });
                      }}
                      className={
                        'px-3 py-1.5 rounded text-xs font-mono border transition-colors ' +
                        (selectedRole === role
                          ? 'border-[#06B6D4] bg-[#003640]/50 text-[#ACEDFF]'
                          : 'border-[#27272A] bg-[#09090B] text-zinc-400')
                      }
                    >
                      {role}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-[#27272A] bg-[#09090B] p-4 space-y-1.5">
                <div className="font-mono text-[11px] text-[#06B6D4]">
                  {onboardingSteps[onboardingStep]?.repoSlug}
                </div>
                <div className="text-sm font-semibold">{onboardingSteps[onboardingStep]?.title}</div>
                <p className="text-xs text-zinc-400">{onboardingSteps[onboardingStep]?.description}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOnboardingProvisioned(true)}
                className="px-4 py-2 rounded bg-[#8B5CF6] text-[#09090B] text-xs font-semibold"
              >
                {onboardingProvisioned ? 'Workspace Provisioned ✓' : 'Complete Setup'}
              </button>
              <button
                type="button"
                onClick={() => setSurface('dashboard')}
                className="px-3 py-2 rounded bg-[#202026] border border-[#3F3F46] text-xs font-mono text-zinc-200"
              >
                Open Dashboard →
              </button>
            </div>
          </section>
        </main>
      )}

      {surface === 'pricing' && (
        <main className="flex-1 max-w-4xl mx-auto w-full p-6 space-y-6">
          <section className="rounded-xl border border-[#27272A] bg-[#18181B] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-wider text-[#06B6D4]">
                  Pricing &amp; Workflow Studio
                </div>
                <h1 className="text-xl font-bold mt-1">
                  {BLUEPRINT.pricing?.billingHeadline || ('Scale ' + BLUEPRINT.productName + ' with your team')}
                </h1>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = billingCycle === 'monthly' ? 'annual' : 'monthly';
                  setBillingCycle(next);
                  syncSharedPatch({ billingCycle: next });
                }}
                className="px-3 py-1.5 rounded bg-[#202026] border border-[#3F3F46] font-mono text-xs text-zinc-100"
              >
                Billing: {billingCycle === 'monthly' ? 'Monthly (Switch to Annual -20%)' : 'Annual (-20% Active)'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {BLUEPRINT.landing.pricingTiers.map((tier) => (
                <button
                  key={tier.name}
                  type="button"
                  onClick={() => {
                    setSelectedTier(tier.name);
                    syncSharedPatch({ selectedTier: tier.name });
                  }}
                  className={
                    'text-left rounded-lg border p-4 space-y-1.5 transition-colors ' +
                    (selectedTier === tier.name
                      ? 'border-[#8B5CF6] bg-[#23005C]/30'
                      : 'border-[#27272A] bg-[#09090B]')
                  }
                >
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-zinc-300">{tier.name}</span>
                    {selectedTier === tier.name && <span className="text-[#06B6D4]">Selected ✓</span>}
                  </div>
                  <div className="text-lg font-bold">{tier.price}</div>
                  <div className="text-xs text-zinc-400">{tier.summary}</div>
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-[#27272A] bg-[#18181B] p-5 space-y-3">
            <div className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
              Stitched Workflow Pipeline ({workspaceName} · {selectedRole})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {pricingWorkflowSteps.map((step, idx) => (
                <div key={idx} className="rounded-lg border border-[#27272A] bg-[#09090B] p-3 space-y-1">
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="text-[#8B5CF6]">{step.stage}</span>
                    <span className="text-[#06B6D4]">{step.repoSlug}</span>
                  </div>
                  <div className="text-xs text-zinc-300">{step.action}</div>
                </div>
              ))}
            </div>
          </section>
        </main>
      )}
    </div>
  );
}
`;
}

export function generateStandaloneThreeSurfaceAppTsx(
  projectTitle: string,
  repos: RepoItem[],
  blueprint?: ProductBlueprint | null
): string {
  const activeBlueprint =
    blueprint ??
    buildLocalBlueprint(
      projectTitle,
      repos.map((r) => ({
        slug: r.slug,
        description: r.description,
        topics: r.topics ?? [],
        readmeExcerpt: '',
        selectedComponents: r.components.filter((c) => c.selected && !c.isPlaceholder).map((c) => c.name),
        framework: r.framework,
      }))
    );

  return buildThreeSurfaceAppCode({
    projectTitle,
    repos,
    blueprint: activeBlueprint,
    modules: [],
    standalone: true,
  });
}

export function generateWebContainerAppTsx(
  projectTitle: string,
  repos: RepoItem[],
  blueprint?: ProductBlueprint | null
): string {
  const activeBlueprint =
    blueprint ??
    buildLocalBlueprint(
      projectTitle,
      repos.map((r) => ({
        slug: r.slug,
        description: r.description,
        topics: r.topics ?? [],
        readmeExcerpt: '',
        selectedComponents: r.components.filter((c) => c.selected && !c.isPlaceholder).map((c) => c.name),
        framework: r.framework,
      }))
    );

  return buildThreeSurfaceAppCode({
    projectTitle,
    repos,
    blueprint: activeBlueprint,
    modules: [],
    standalone: false,
  });
}

export function getWebContainerMockSource(mockFileName: 'next-link.tsx' | 'next-navigation.ts'): string {
  const baseFiles = createBaseFiles();
  const srcDir = baseFiles.src as { directory: Record<string, unknown> };
  const mocksDir = srcDir.directory.mocks as { directory: Record<string, { file: { contents: string } }> };
  return mocksDir.directory[mockFileName]?.file.contents ?? '';
}

export function stitchAndRunInWebContainer(params: {
  projectTitle: string;
  repos: RepoItem[];
  blueprint?: ProductBlueprint | null;
  token?: string | null;
  onLog: LogCallback;
  onPhase: PhaseCallback;
  onServerReady: (url: string) => void;
}): Promise<string> {
  const state = getWcState();
  state.stitchChain = state.stitchChain
    .catch(() => '')
    .then(async () => {
      const { projectTitle, repos, blueprint, token, onLog, onPhase, onServerReady } = params;
      const { wc, url } = await ensureBaseAndServer(onLog, onPhase, onServerReady);

      onPhase('stitching');
      const selectedEntries = repos.flatMap((repo) =>
        repo.components
          .filter((c) => c.selected && !c.isPlaceholder)
          .map((comp) => ({ repo, comp }))
      );

      onLog(
        'info',
        `[stitch] Fetching raw source for ${selectedEntries.length} selected components...`
      );

      const preparedModules: PreparedModule[] = await Promise.all(
        selectedEntries.map(async ({ repo, comp }, idx) => {
          let rawSource: string | null = null;
          try {
            rawSource = await fetchRepoComponentSource(
              repo.owner,
              repo.repo,
              repo.selectedBranch || repo.defaultBranch,
              comp.filePath,
              token
            );
            onLog('success', `✓ Fetched raw ${repo.slug}/${comp.filePath}`);
          } catch {
            onLog(
              'info',
              `[adapter] Using interactive sandbox widget for ${repo.slug}/${comp.filePath}`
            );
          }

          if (rawSource) {
            const liveModule = tryPrepareLiveSource(repo, comp, rawSource, idx);
            if (liveModule) {
              return liveModule;
            }
          }

          return buildInteractiveSandboxAdapter(repo, comp, rawSource, idx);
        })
      );

      for (const dir of ['src/stitched', 'src/mocks/stubs', 'src/styles']) {
        try {
          const existingFiles = await wc.fs.readdir(dir);
          if (dir !== 'src/styles') {
            await Promise.all(existingFiles.map((f) => wc.fs.rm(`${dir}/${f}`, { force: true })));
          }
        } catch {
          await wc.fs.mkdir(dir, { recursive: true });
        }
      }

      // Ensure ~/styles and @/styles fallback stubs exist even on pre-booted containers
      await Promise.all([
        wc.fs.writeFile('src/styles.ts', '// Fallback stub for ~/styles or @/styles imports\nexport default {};\n'),
        wc.fs.writeFile('src/styles.css', '/* Fallback stylesheet for ~/styles.css imports */\n'),
        wc.fs.writeFile('src/styles/index.ts', '// Fallback directory index stub for ~/styles imports\nexport default {};\n'),
        wc.fs.writeFile('src/styles/index.css', '/* Fallback stylesheet for ~/styles/index.css imports */\n'),
      ]);

      const allStubs = preparedModules.flatMap((m) => m.stubs);
      await Promise.all(
        allStubs.map((stub) => wc.fs.writeFile(`src/mocks/stubs/${stub.fileName}`, stub.code))
      );

      await Promise.all(
        preparedModules.map((mod) => wc.fs.writeFile(`src/stitched/${mod.fileName}`, mod.code))
      );

      const activeBlueprint =
        blueprint ??
        buildLocalBlueprint(
          projectTitle,
          repos.map((r) => ({
            slug: r.slug,
            description: r.description,
            topics: r.topics ?? [],
            readmeExcerpt: '',
            selectedComponents: r.components
              .filter((c) => c.selected && !c.isPlaceholder)
              .map((c) => c.name),
            framework: r.framework,
          }))
        );

      const appSource = buildThreeSurfaceAppCode({
        projectTitle,
        repos,
        blueprint: activeBlueprint,
        modules: preparedModules,
        standalone: false,
      });
      await wc.fs.writeFile('src/App.tsx', appSource);

      const liveCount = preparedModules.filter((m) => m.mode === 'live-source').length;
      const adapterCount = preparedModules.length - liveCount;
      onLog(
        'success',
        `✓ Stitched 3-Surface App (${activeBlueprint.productName} · ${liveCount} live, ${adapterCount} adapters)`
      );
      onPhase('ready');
      onServerReady(url);
      return url;
    });

  return state.stitchChain;
}
