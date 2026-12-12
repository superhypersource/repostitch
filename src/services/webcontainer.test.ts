import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PRESET_REPOS } from './github';
import {
  ensureBaseAndServerWithInstance,
  generateStandaloneThreeSurfaceAppTsx,
  generateWebContainerAppTsx,
  getWebContainerMockSource,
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

  it('generates five-surface WebContainer and standalone App.tsx covering landing, dashboard, mobile, onboarding, and pricing', () => {
    const repos = [PRESET_REPOS['shadcn/ui'], PRESET_REPOS['vercel/ai-chatbot']];
    const wcApp = generateWebContainerAppTsx('MultiSurface Studio', repos);
    const standaloneApp = generateStandaloneThreeSurfaceAppTsx('MultiSurface Studio', repos);

    for (const code of [wcApp, standaloneApp]) {
      expect(code).toContain("'landing' | 'dashboard' | 'mobile' | 'onboarding' | 'pricing'");
      expect(code).toContain("surface === 'landing'");
      expect(code).toContain("surface === 'dashboard'");
      expect(code).toContain("surface === 'mobile'");
      expect(code).toContain("surface === 'onboarding'");
      expect(code).toContain("surface === 'pricing'");
      expect(code).toContain('repostitch:state-sync');
      expect(code).toContain('repostitch:state-update');
    }

    expect(wcApp).toContain("import Link from './mocks/next-link'");
    expect(wcApp).toContain('repostitch:wc-navigate');
    expect(standaloneApp).not.toContain('./mocks/next-link');
  });

  it('wires WebContainer next/link and next/navigation shims to switch routes instead of no-op logging', () => {
    const linkSource = getWebContainerMockSource('next-link.tsx');
    const navSource = getWebContainerMockSource('next-navigation.ts');

    expect(linkSource).toContain('navigateToRoute(href)');
    expect(linkSource).not.toContain('[mock next/link] navigate:');
    expect(navSource).toContain('resolveSurfaceFromHref');
    expect(navSource).toContain('repostitch:wc-navigate');
    expect(navSource).toContain('repostitch:navigate');
    expect(navSource).toContain("onboarding: 'onboarding'");
    expect(navSource).toContain("pricing: 'pricing'");
  });
});
