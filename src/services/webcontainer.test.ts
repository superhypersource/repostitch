import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebContainer } from '@webcontainer/api';
import {
  ensureBaseAndServer,
  ensureBaseAndServerWithInstance,
  MAX_DEV_SERVER_RESTARTS,
  resetWebContainerStateForTesting,
  type LogLevel,
  type SpawnedWebContainerProcess,
  type WebContainerLike,
} from './webcontainer';

function createEmptyStream(): ReadableStream<string> {
  return new ReadableStream<string>({
    start(controller) {
      controller.close();
    },
  });
}

interface MockDevProcess extends SpawnedWebContainerProcess {
  triggerExit: (code: number) => void;
  kill: ReturnType<typeof vi.fn<() => void>>;
}

function createMockProcess(autoExitCode?: number): MockDevProcess {
  let resolveExit!: (code: number) => void;
  const exit = new Promise<number>((resolve) => {
    resolveExit = resolve;
  });
  if (autoExitCode !== undefined) {
    resolveExit(autoExitCode);
  }
  return {
    output: createEmptyStream(),
    exit,
    triggerExit: resolveExit,
    kill: vi.fn(),
  };
}

function installMockWebContainer() {
  const serverReadyListeners = new Set<(port: number, url: string) => void>();
  const devProcesses: MockDevProcess[] = [];

  const mockWc = {
    mount: vi.fn(async () => undefined),
    on: vi.fn((event: string, listener: (port: number, url: string) => void) => {
      if (event === 'server-ready') {
        serverReadyListeners.add(listener);
      }
      return () => {
        serverReadyListeners.delete(listener);
      };
    }),
    spawn: vi.fn(async (_cmd: string, args: string[]) => {
      if (args[0] === 'install') {
        return createMockProcess(0);
      }
      const proc = createMockProcess();
      devProcesses.push(proc);
      const attemptNum = devProcesses.length;
      queueMicrotask(() => {
        for (const listener of [...serverReadyListeners]) {
          listener(3100, `https://preview-${attemptNum}.webcontainer.test`);
        }
      });
      return proc;
    }),
  };

  globalThis.__REPOSTITCH_WC_INSTANCE__ = mockWc as unknown as WebContainer;
  return { mockWc, devProcesses };
}

describe('webcontainer timeout and cleanup guards', () => {
  beforeEach(() => {
    resetWebContainerStateForTesting();
  });

  afterEach(() => {
    resetWebContainerStateForTesting();
  });

  it('kills stalled npm install, clears installPromise, and allows retry to succeed', async () => {
    const killInstall = vi.fn();
    let installCalls = 0;
    let readyListener: ((port: number, url: string) => void) | null = null;

    const fakeWc: WebContainerLike = {
      mount: vi.fn(async () => {}),
      on: vi.fn((_event, listener) => {
        readyListener = listener;
        return vi.fn();
      }),
      spawn: vi.fn(async (cmd: string, args: string[] = []): Promise<SpawnedWebContainerProcess> => {
        if (cmd === 'npm' && args[0] === 'install') {
          installCalls += 1;
          if (installCalls === 1) {
            return {
              output: createEmptyStream(),
              exit: new Promise<number>(() => {}),
              kill: killInstall,
            };
          }
          return {
            output: createEmptyStream(),
            exit: Promise.resolve(0),
            kill: vi.fn(),
          };
        }
        queueMicrotask(() => readyListener?.(5173, 'https://preview.local'));
        return {
          output: createEmptyStream(),
          exit: new Promise<number>(() => {}),
          kill: vi.fn(),
        };
      }),
    };

    const onLog = vi.fn();
    const onPhase = vi.fn();
    const onServerReady = vi.fn();

    await expect(
      ensureBaseAndServerWithInstance(fakeWc, onLog, onPhase, onServerReady, {
        installTimeoutMs: 40,
        devServerTimeoutMs: 200,
      })
    ).rejects.toThrow(/npm install timed out/i);

    expect(killInstall).toHaveBeenCalledTimes(1);

    // Retry should succeed because state.installPromise was cleared
    const res = await ensureBaseAndServerWithInstance(fakeWc, onLog, onPhase, onServerReady, {
      installTimeoutMs: 500,
      devServerTimeoutMs: 500,
    });
    expect(res.url).toBe('https://preview.local');
    expect(installCalls).toBe(2);
  });

  it('kills stalled npm run dev, unsubscribes server-ready listener, clears devServerPromise, and allows retry', async () => {
    const killDev = vi.fn();
    const unsubscribeFirst = vi.fn();
    let devCalls = 0;
    let readyListener: ((port: number, url: string) => void) | null = null;

    const fakeWc: WebContainerLike = {
      mount: vi.fn(async () => {}),
      on: vi.fn((_event, listener) => {
        readyListener = listener;
        return devCalls === 0 ? unsubscribeFirst : vi.fn();
      }),
      spawn: vi.fn(async (cmd: string, args: string[] = []): Promise<SpawnedWebContainerProcess> => {
        if (cmd === 'npm' && args[0] === 'install') {
          return {
            output: createEmptyStream(),
            exit: Promise.resolve(0),
            kill: vi.fn(),
          };
        }
        devCalls += 1;
        if (devCalls === 1) {
          return {
            output: createEmptyStream(),
            exit: new Promise<number>(() => {}),
            kill: killDev,
          };
        }
        queueMicrotask(() => readyListener?.(5173, 'https://recovered.local'));
        return {
          output: createEmptyStream(),
          exit: new Promise<number>(() => {}),
          kill: vi.fn(),
        };
      }),
    };

    const onLog = vi.fn();
    const onPhase = vi.fn();
    const onServerReady = vi.fn();

    await expect(
      ensureBaseAndServerWithInstance(fakeWc, onLog, onPhase, onServerReady, {
        installTimeoutMs: 500,
        devServerTimeoutMs: 40,
      })
    ).rejects.toThrow(/Vite dev server timed out/i);

    expect(killDev).toHaveBeenCalledTimes(1);
    expect(unsubscribeFirst).toHaveBeenCalledTimes(1);

    const res = await ensureBaseAndServerWithInstance(fakeWc, onLog, onPhase, onServerReady, {
      installTimeoutMs: 500,
      devServerTimeoutMs: 500,
    });
    expect(res.url).toBe('https://recovered.local');
    expect(devCalls).toBe(2);
  });
});

describe('ensureBaseAndServer Vite lifecycle recovery', () => {
  afterEach(() => {
    resetWebContainerStateForTesting();
    vi.restoreAllMocks();
  });

  it('clears stale devServerUrl on post-ready Vite exit, logs a warning, and recovers on next preview', async () => {
    const { mockWc, devProcesses } = installMockWebContainer();
    const logs: Array<{ level: LogLevel; message: string }> = [];
    const readyUrls: string[] = [];

    const onLog = (level: LogLevel, message: string) => logs.push({ level, message });
    const onPhase = vi.fn();
    const onServerReady = (url: string) => readyUrls.push(url);

    // 1. Initial boot starts Vite and caches the preview URL
    const first = await ensureBaseAndServer(onLog, onPhase, onServerReady);
    expect(first.url).toBe('https://preview-1.webcontainer.test');
    expect(devProcesses).toHaveLength(1);

    // 2. While Vite is alive, cached URL is reused without respawning
    const cached = await ensureBaseAndServer(onLog, onPhase, onServerReady);
    expect(cached.url).toBe('https://preview-1.webcontainer.test');
    expect(devProcesses).toHaveLength(1);

    // 3. Simulate unexpected post-ready Vite crash
    devProcesses[0].triggerExit(137);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(globalThis.__REPOSTITCH_WC_STATE__?.devServerUrl).toBeNull();
    expect(globalThis.__REPOSTITCH_WC_STATE__?.devServerPromise).toBeNull();
    expect(
      logs.some(
        (entry) =>
          entry.level === 'warning' &&
          entry.message.includes('code 137') &&
          entry.message.includes('Cleared stale preview URL')
      )
    ).toBe(true);

    // 4. Next preview call spawns a fresh Vite process and resolves the new URL
    const recovered = await ensureBaseAndServer(onLog, onPhase, onServerReady);
    expect(recovered.url).toBe('https://preview-2.webcontainer.test');
    expect(devProcesses).toHaveLength(2);
    expect(mockWc.mount).toHaveBeenCalledTimes(1);
    expect(readyUrls).toEqual([
      'https://preview-1.webcontainer.test',
      'https://preview-1.webcontainer.test',
      'https://preview-2.webcontainer.test',
    ]);
  });

  it('bounds consecutive Vite restart attempts to prevent infinite crash loops', async () => {
    const { devProcesses } = installMockWebContainer();
    const logs: Array<{ level: LogLevel; message: string }> = [];
    const onLog = (level: LogLevel, message: string) => logs.push({ level, message });
    const onPhase = vi.fn();
    const onServerReady = vi.fn();

    // Initial boot + MAX_DEV_SERVER_RESTARTS recoveries all crash immediately
    for (let i = 0; i <= MAX_DEV_SERVER_RESTARTS; i++) {
      const res = await ensureBaseAndServer(onLog, onPhase, onServerReady);
      expect(res.url).toBe(`https://preview-${i + 1}.webcontainer.test`);
      devProcesses[i].triggerExit(1);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    // Next attempt must fail fast instead of spawning an unbounded loop
    await expect(ensureBaseAndServer(onLog, onPhase, onServerReady)).rejects.toThrow(
      /exceeded maximum restart attempts/i
    );
    expect(devProcesses).toHaveLength(MAX_DEV_SERVER_RESTARTS + 1);
    expect(logs.some((entry) => entry.level === 'error' && entry.message.includes('maximum restart'))).toBe(true);
  });
});
