import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRESET_REPOS } from './github';
import { buildLocalBlueprint } from './productSynthesizer';

const { bootMock } = vi.hoisted(() => ({
  bootMock: vi.fn(),
}));

vi.mock('@webcontainer/api', () => ({
  WebContainer: {
    boot: bootMock,
  },
}));

import {
  bootWebContainerSingleton,
  generateStandaloneThreeSurfaceAppTsx,
  stitchAndRunInWebContainer,
} from './webcontainer';

function createTextStream(chunks: string[]): ReadableStream<string> {
  return new ReadableStream<string>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

function createMockWebContainer() {
  const writtenFiles = new Map<string, string>();
  const serverReadyListeners: Array<(port: number, url: string) => void> = [];

  const mockWc = {
    mount: vi.fn(async () => {}),
    on: vi.fn((event: string, cb: (port: number, url: string) => void) => {
      if (event === 'server-ready') {
        serverReadyListeners.push(cb);
      }
      return () => {
        const idx = serverReadyListeners.indexOf(cb);
        if (idx !== -1) serverReadyListeners.splice(idx, 1);
      };
    }),
    spawn: vi.fn(async (cmd: string, args: string[]) => {
      if (cmd === 'npm' && args[0] === 'install') {
        return {
          output: createTextStream(['added 12 packages\n']),
          exit: Promise.resolve(0),
        };
      }
      // Simulate Vite dev server firing server-ready asynchronously
      queueMicrotask(() => {
        for (const listener of serverReadyListeners) {
          listener(5173, 'https://mock-wc.local:5173');
        }
      });
      return {
        output: createTextStream(['VITE v5 ready\n']),
        exit: new Promise<number>(() => {}),
      };
    }),
    fs: {
      readdir: vi.fn(async () => [] as string[]),
      rm: vi.fn(async () => {}),
      mkdir: vi.fn(async () => {}),
      writeFile: vi.fn(async (filePath: string, content: string) => {
        writtenFiles.set(filePath, content);
      }),
    },
  };

  return { mockWc, writtenFiles };
}

function resetWcGlobals() {
  const g = globalThis as Record<string, unknown>;
  delete g.__REPOSTITCH_WC_INSTANCE__;
  delete g.__REPOSTITCH_WC_PROMISE__;
  delete g.__REPOSTITCH_WC_STATE__;
}

describe('webcontainer service', () => {
  beforeEach(() => {
    resetWcGlobals();
    bootMock.mockReset();
  });

  afterEach(() => {
    resetWcGlobals();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('generates standalone three-surface App.tsx source code offline', () => {
    const repos = [PRESET_REPOS['shadcn/ui'], PRESET_REPOS['open-webui']];
    const blueprint = buildLocalBlueprint(
      'Demo Stitch',
      repos.map((r) => ({
        slug: r.slug,
        description: r.description,
        topics: [],
        readmeExcerpt: '',
        selectedComponents: r.components.filter((c) => c.selected).map((c) => c.name),
        framework: r.framework,
        architectureLayer: r.architectureLayer,
      }))
    );

    const code = generateStandaloneThreeSurfaceAppTsx('Demo Stitch', repos, blueprint);
    expect(code).toContain('export default function App()');
    expect(code).toContain('Demo Stitch');
    expect(code).toContain('shadcn/ui');
    expect(code).toContain('open-webui');
  });

  it('rejects bootWebContainerSingleton when Cross-Origin Isolation is inactive', async () => {
    vi.stubGlobal('window', { crossOriginIsolated: false });
    const logs: Array<{ level: string; message: string }> = [];

    await expect(
      bootWebContainerSingleton((level, message) => logs.push({ level, message }))
    ).rejects.toThrow(/Cross-Origin Isolation/i);
    expect(bootMock).not.toHaveBeenCalled();
  });

  it('boots singleton once and reuses cached instance on subsequent calls', async () => {
    vi.stubGlobal('window', { crossOriginIsolated: true });
    const { mockWc } = createMockWebContainer();
    bootMock.mockResolvedValue(mockWc);

    const phases: string[] = [];
    const logs: string[] = [];

    const first = await bootWebContainerSingleton(
      (_level, msg) => logs.push(msg),
      (phase) => phases.push(phase)
    );
    const second = await bootWebContainerSingleton((_level, msg) => logs.push(msg));

    expect(first).toBe(mockWc);
    expect(second).toBe(mockWc);
    expect(bootMock).toHaveBeenCalledTimes(1);
    expect(phases).toContain('booting');
    expect(logs.some((l) => l.includes('WebContainer kernel booted'))).toBe(true);
  });

  it('stitches repos, writes App.tsx and stubs, and resolves server URL with mocked WebContainer', async () => {
    vi.stubGlobal('window', { crossOriginIsolated: true });
    // Prevent real GitHub raw fetches so adapters are used offline
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    const { mockWc, writtenFiles } = createMockWebContainer();
    bootMock.mockResolvedValue(mockWc);

    const phases: string[] = [];
    const logs: string[] = [];
    const readyUrls: string[] = [];

    const url = await stitchAndRunInWebContainer({
      projectTitle: 'Mocked Live App',
      repos: [PRESET_REPOS['shadcn/ui']],
      onLog: (_level, message) => logs.push(message),
      onPhase: (phase) => phases.push(phase),
      onServerReady: (readyUrl) => readyUrls.push(readyUrl),
    });

    expect(url).toBe('https://mock-wc.local:5173');
    expect(readyUrls).toContain('https://mock-wc.local:5173');
    expect(mockWc.mount).toHaveBeenCalledTimes(1);
    expect(writtenFiles.has('src/App.tsx')).toBe(true);
    expect(writtenFiles.get('src/App.tsx')).toContain('Mocked Live App');
    expect(phases).toContain('stitching');
    expect(phases).toContain('ready');
    expect(logs.some((l) => l.includes('Stitched 3-Surface App'))).toBe(true);
  });
});
