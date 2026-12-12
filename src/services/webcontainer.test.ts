import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ensureBaseAndServerWithInstance,
  stitchAndRunInWebContainer,
  streamReadableToLogs,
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

describe('stitchAndRunInWebContainer latest-wins bounded queue', () => {
  beforeEach(() => {
    delete (globalThis as { __REPOSTITCH_WC_STATE__?: unknown }).__REPOSTITCH_WC_STATE__;
  });

  it('executes at most the active run plus the final queued run across 5 rapid triggers and settles superseded runs as cancelled', async () => {
    const executedIds: number[] = [];
    let releaseFirstRun: () => void = () => {};
    const firstRunGate = new Promise<void>((resolve) => {
      releaseFirstRun = resolve;
    });

    const onLog = vi.fn();
    const onPhase = vi.fn();
    const onServerReady = vi.fn();

    const makeCall = (id: number) =>
      stitchAndRunInWebContainer({
        projectTitle: `Run ${id}`,
        repos: [],
        onLog,
        onPhase,
        onServerReady,
        runOverride: async () => {
          executedIds.push(id);
          if (id === 1) {
            await firstRunGate;
          }
          return `https://preview-${id}.local`;
        },
      });

    const p1 = makeCall(1);
    const p2 = makeCall(2);
    const p3 = makeCall(3);
    const p4 = makeCall(4);
    const p5 = makeCall(5);

    releaseFirstRun?.();

    const [r1, r2, r3, r4, r5] = await Promise.all([p1, p2, p3, p4, p5]);

    expect(executedIds).toEqual([1, 5]);
    expect(r1).toEqual({ status: 'completed', url: 'https://preview-1.local' });
    expect(r2.status).toBe('cancelled');
    expect(r2.url).toBeNull();
    expect(r3.status).toBe('cancelled');
    expect(r3.url).toBeNull();
    expect(r4.status).toBe('cancelled');
    expect(r4.url).toBeNull();
    expect(r5).toEqual({ status: 'completed', url: 'https://preview-5.local' });
  });
});

describe('streamReadableToLogs bounded streaming and reader lock cleanup', () => {
  it('exits and releases the reader lock when aborted', async () => {
    const stalledStream = new ReadableStream<string>({
      start() {
        // intentionally never enqueues or closes
      },
    });
    const controller = new AbortController();
    const onLog = vi.fn();

    const promise = streamReadableToLogs(stalledStream, 'info', onLog, {
      signal: controller.signal,
      idleTimeoutMs: 5_000,
      maxLines: 50,
    });

    setTimeout(() => controller.abort(), 15);
    const result = await promise;

    expect(result.stopReason).toBe('aborted');
    expect(stalledStream.locked).toBe(false);
  });

  it('exits and releases the reader lock when idle timeout expires', async () => {
    const stalledStream = new ReadableStream<string>({
      start(controller) {
        controller.enqueue('first line\n');
        // then stalls indefinitely
      },
    });
    const onLog = vi.fn();

    const result = await streamReadableToLogs(stalledStream, 'info', onLog, {
      idleTimeoutMs: 30,
      maxLines: 50,
    });

    expect(result.stopReason).toBe('idle_timeout');
    expect(result.linesEmitted).toBe(1);
    expect(stalledStream.locked).toBe(false);
    expect(onLog).toHaveBeenCalledWith('info', 'first line');
    expect(onLog).toHaveBeenCalledWith('warning', expect.stringContaining('idle timeout'));
  });

  it('exits and releases the reader lock when max line cap is reached', async () => {
    const noisyStream = new ReadableStream<string>({
      start(controller) {
        controller.enqueue('line 1\nline 2\nline 3\nline 4\nline 5\n');
      },
    });
    const onLog = vi.fn();

    const result = await streamReadableToLogs(noisyStream, 'info', onLog, {
      idleTimeoutMs: 5_000,
      maxLines: 3,
    });

    expect(result.stopReason).toBe('line_cap');
    expect(result.linesEmitted).toBe(3);
    expect(noisyStream.locked).toBe(false);
    expect(onLog).toHaveBeenCalledWith('warning', expect.stringContaining('reached cap (3 lines)'));
  });
});
