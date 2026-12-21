import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  backupWebContainerStitchFiles,
  ensureBaseAndServerWithInstance,
  restoreWebContainerStitchFiles,
  type SpawnedWebContainerProcess,
  type WebContainerFsLike,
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

  it('backs up src/stitched, src/mocks/stubs, and src/App.tsx before overwrite and restores them on rollback', async () => {
    const files = new Map<string, string>([
      ['src/stitched/CompA.tsx', 'export default function CompA() { return "oldA"; }'],
      ['src/mocks/stubs/stubA.ts', 'export const mockA = 1;'],
      ['src/App.tsx', 'export default function App() { return "original-app"; }'],
    ]);

    const fakeFs: WebContainerFsLike = {
      readdir: vi.fn(async (dir: string) => {
        const prefix = `${dir}/`;
        return [...files.keys()]
          .filter((k) => k.startsWith(prefix))
          .map((k) => k.slice(prefix.length));
      }),
      readFile: vi.fn(async (p: string) => {
        const val = files.get(p);
        if (val === undefined) throw new Error(`ENOENT: ${p}`);
        return val;
      }),
      writeFile: vi.fn(async (p: string, contents: string) => {
        files.set(p, contents);
      }),
      rm: vi.fn(async (p: string) => {
        files.delete(p);
      }),
      mkdir: vi.fn(async () => {}),
    };

    const snapshot = await backupWebContainerStitchFiles(fakeFs);
    expect(snapshot.stitched).toEqual({
      'CompA.tsx': 'export default function CompA() { return "oldA"; }',
    });
    expect(snapshot.stubs).toEqual({
      'stubA.ts': 'export const mockA = 1;',
    });
    expect(snapshot.appTsx).toBe('export default function App() { return "original-app"; }');

    // Simulate destructive overwrite
    await fakeFs.rm('src/stitched/CompA.tsx', { force: true });
    await fakeFs.rm('src/mocks/stubs/stubA.ts', { force: true });
    await fakeFs.writeFile('src/stitched/Broken.tsx', 'broken');
    await fakeFs.writeFile('src/App.tsx', 'broken-app');

    // Restore snapshot
    const restored = await restoreWebContainerStitchFiles(fakeFs, snapshot);
    expect(restored).toBe(true);
    expect(files.get('src/stitched/CompA.tsx')).toBe(
      'export default function CompA() { return "oldA"; }'
    );
    expect(files.has('src/stitched/Broken.tsx')).toBe(false);
    expect(files.get('src/mocks/stubs/stubA.ts')).toBe('export const mockA = 1;');
    expect(files.get('src/App.tsx')).toBe(
      'export default function App() { return "original-app"; }'
    );
  });
});
