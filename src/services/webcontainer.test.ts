import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ensureBaseAndServerWithInstance,
  newShellProcess,
  spawnWebContainerShell,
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

describe('webcontainer timeout and cleanup guards', () => {
  beforeEach(() => {
    delete (globalThis as { __REPOSTITCH_WC_STATE__?: unknown }).__REPOSTITCH_WC_STATE__;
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

describe('interactive WebContainer shell launcher', () => {
  beforeEach(() => {
    delete (globalThis as { __REPOSTITCH_WC_STATE__?: unknown }).__REPOSTITCH_WC_STATE__;
    delete (globalThis as { __REPOSTITCH_WC_INSTANCE__?: unknown }).__REPOSTITCH_WC_INSTANCE__;
    delete (globalThis as { __REPOSTITCH_WC_PROMISE__?: unknown }).__REPOSTITCH_WC_PROMISE__;
  });

  it('spawns /bin/jsh with --osc and normalized terminal dimensions and exposes input/resize', async () => {
    const resize = vi.fn();
    const input = new WritableStream<string>();
    const spawn = vi.fn(async (): Promise<SpawnedWebContainerProcess> => ({
      output: createEmptyStream(),
      input,
      exit: new Promise<number>(() => {}),
      kill: vi.fn(),
      resize,
    }));

    const fakeWc: WebContainerLike = {
      mount: vi.fn(async () => {}),
      on: vi.fn(() => vi.fn()),
      spawn,
    };

    const proc = await newShellProcess(fakeWc, { cols: 112.9, rows: 1 });
    expect(spawn).toHaveBeenCalledWith('/bin/jsh', ['--osc'], {
      terminal: { cols: 112, rows: 2 },
    });
    expect(proc.input).toBe(input);
    proc.resize?.({ cols: 100, rows: 30 });
    expect(resize).toHaveBeenCalledWith({ cols: 100, rows: 30 });
  });

  it('reuses existing bootWebContainerSingleton instance and mounts base template once', async () => {
    const mount = vi.fn(async () => {});
    const spawn = vi.fn(async (): Promise<SpawnedWebContainerProcess> => ({
      output: createEmptyStream(),
      input: new WritableStream<string>(),
      exit: new Promise<number>(() => {}),
      kill: vi.fn(),
      resize: vi.fn(),
    }));

    const fakeSingleton = {
      mount,
      on: vi.fn(() => vi.fn()),
      spawn,
    };

    (globalThis as { __REPOSTITCH_WC_INSTANCE__?: unknown }).__REPOSTITCH_WC_INSTANCE__ =
      fakeSingleton;

    await spawnWebContainerShell({ dimensions: { cols: 90, rows: 25 } });
    await spawnWebContainerShell({ dimensions: { cols: 100, rows: 30 } });

    expect(mount).toHaveBeenCalledTimes(1);
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(spawn).toHaveBeenNthCalledWith(1, '/bin/jsh', ['--osc'], {
      terminal: { cols: 90, rows: 25 },
    });
    expect(spawn).toHaveBeenNthCalledWith(2, '/bin/jsh', ['--osc'], {
      terminal: { cols: 100, rows: 30 },
    });
  });

  it('rejects when crossOriginIsolated is false and no singleton exists', async () => {
    vi.stubGlobal('window', { crossOriginIsolated: false });
    try {
      await expect(spawnWebContainerShell()).rejects.toThrow(/Cross-Origin Isolation/i);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

