import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WebContainer } from '@webcontainer/api';
import {
  ensureBaseAndServer,
  MAX_DEV_SERVER_RESTARTS,
  resetWebContainerStateForTesting,
  type LogLevel,
} from './webcontainer';

interface MockDevProcess {
  output: ReadableStream<string>;
  exit: Promise<number>;
  triggerExit: (code: number) => void;
  kill: ReturnType<typeof vi.fn>;
}

function createMockProcess(autoExitCode?: number): MockDevProcess {
  let resolveExit!: (code: number) => void;
  const exit = new Promise<number>((resolve) => {
    resolveExit = resolve;
  });
  if (autoExitCode !== undefined) {
    resolveExit(autoExitCode);
  }
  const output = new ReadableStream<string>({
    start(controller) {
      controller.close();
    },
  });
  return {
    output,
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
