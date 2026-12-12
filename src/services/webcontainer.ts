import { WebContainer, type DirectoryNode, type FileSystemTree } from '@webcontainer/api';
import {
  createBaseProjectFiles,
  generateStandaloneThreeSurfaceAppTsx,
  synthesizeStitchedProject,
} from './projectSynthesizer';
import type {
  LogCallback,
  LogLevel,
  PhaseCallback,
  SandboxBootResult,
  SandboxFileMap,
  SandboxRunParams,
  SandboxRunner,
} from './sandboxRunner';

export type { LogCallback, LogLevel, PhaseCallback };
export { generateStandaloneThreeSurfaceAppTsx };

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

/**
 * Converts a runtime-neutral flat POSIX file map into the nested `FileSystemTree`
 * structure expected by `@webcontainer/api`.
 */
export function fileMapToWebContainerTree(files: SandboxFileMap): FileSystemTree {
  const root: FileSystemTree = {};
  for (const [rawPath, contents] of Object.entries(files)) {
    const parts = rawPath.replace(/^\/+/, '').split('/').filter(Boolean);
    if (parts.length === 0) continue;

    let cursor: FileSystemTree = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i];
      const existing = cursor[seg];
      if (!existing || !('directory' in existing)) {
        cursor[seg] = { directory: {} };
      }
      cursor = (cursor[seg] as DirectoryNode).directory;
    }
    cursor[parts[parts.length - 1]] = { file: { contents } };
  }

  // Ensure empty directories used during hot-stitching exist on initial mount
  const srcDir = (root.src as DirectoryNode | undefined)?.directory;
  if (srcDir) {
    if (!srcDir.stitched) srcDir.stitched = { directory: {} };
    const mocksDir = (srcDir.mocks as DirectoryNode | undefined)?.directory;
    if (mocksDir && !mocksDir.stubs) {
      mocksDir.stubs = { directory: {} };
    }
  }

  return root;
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
    await wc.mount(fileMapToWebContainerTree(createBaseProjectFiles()));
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

export function stitchAndRunInWebContainer(params: SandboxRunParams): Promise<string> {
  const state = getWcState();
  state.stitchChain = state.stitchChain
    .catch(() => '')
    .then(async () => {
      const { projectTitle, repos, blueprint, token, onLog, onPhase, onServerReady } = params;
      const { wc, url } = await ensureBaseAndServer(onLog, onPhase, onServerReady);

      onPhase('stitching');
      const synthesized = await synthesizeStitchedProject({
        projectTitle,
        repos,
        blueprint,
        token,
        onLog,
      });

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

      // Write synthesized dynamic files into the running WebContainer
      const writes: Promise<void>[] = [];
      for (const [filePath, contents] of Object.entries(synthesized.files)) {
        if (
          filePath === 'src/App.tsx' ||
          filePath.startsWith('src/stitched/') ||
          filePath.startsWith('src/mocks/stubs/') ||
          filePath.startsWith('src/styles')
        ) {
          writes.push(wc.fs.writeFile(filePath, contents));
        }
      }
      await Promise.all(writes);

      onLog(
        'success',
        `✓ Stitched 3-Surface App (${synthesized.blueprint.productName} · ${synthesized.liveCount} live, ${synthesized.adapterCount} adapters)`
      );
      onPhase('ready');
      onServerReady(url);
      return url;
    });

  return state.stitchChain;
}

export class WebContainerRunner implements SandboxRunner {
  readonly kind = 'webcontainer' as const;
  readonly label = 'WebContainer Live';

  async boot(onLog: LogCallback, onPhase?: PhaseCallback): Promise<SandboxBootResult> {
    await bootWebContainerSingleton(onLog, onPhase);
    return {
      ready: true,
      runner: 'webcontainer',
      previewUrl: getWcState().devServerUrl,
    };
  }

  mountAndRun(params: SandboxRunParams): Promise<string> {
    return stitchAndRunInWebContainer(params);
  }
}

export const webContainerRunner = new WebContainerRunner();
