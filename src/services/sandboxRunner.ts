import type {
  ProductBlueprint,
  RepoItem,
  WebContainerPhase,
} from '../types/repostitch';

export type LogLevel = 'info' | 'success' | 'warning' | 'error';
export type LogCallback = (level: LogLevel, message: string) => void;
export type PhaseCallback = (phase: WebContainerPhase) => void;

export type SandboxRunnerKind = 'local-server' | 'webcontainer';

/**
 * Flat POSIX-relative path -> UTF-8 file content map representing a synthesized
 * Vite + React + Tailwind project that any SandboxRunner can mount.
 */
export type SandboxFileMap = Record<string, string>;

export interface SandboxRunParams {
  projectTitle: string;
  repos: RepoItem[];
  blueprint?: ProductBlueprint | null;
  token?: string | null;
  onLog: LogCallback;
  onPhase: PhaseCallback;
  onServerReady: (url: string) => void;
}

export interface SandboxBootResult {
  ready: boolean;
  runner: SandboxRunnerKind;
  previewUrl?: string | null;
}

export interface SandboxRunner {
  readonly kind: SandboxRunnerKind;
  readonly label: string;
  boot(onLog: LogCallback, onPhase?: PhaseCallback): Promise<SandboxBootResult>;
  mountAndRun(params: SandboxRunParams): Promise<string>;
  dispose?(): Promise<void>;
}

/**
 * Thrown by LocalServerRunner when RepoStitch is deployed as a static bundle
 * without `server/app.mjs` (no `/api/v1/sandbox/*` endpoints available).
 */
export class SandboxEndpointUnavailableError extends Error {
  readonly code = 'SANDBOX_ENDPOINT_UNAVAILABLE';

  constructor(
    message = 'Local sandbox server endpoint (/api/v1/sandbox/health) is unavailable in this static deployment. Switch to AI Stitch Design or enable the optional WebContainer runner.'
  ) {
    super(message);
    this.name = 'SandboxEndpointUnavailableError';
  }
}

export const SANDBOX_RUNNER_STORAGE_KEY = 'repostitch_sandbox_runner';

function readEnvFlag(name: string): boolean {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    return env?.[name] === 'true';
  } catch {
    return false;
  }
}

export function isWebContainerOptInEnabled(): boolean {
  if (readEnvFlag('VITE_ENABLE_WEBCONTAINER')) {
    return true;
  }
  if (typeof localStorage !== 'undefined') {
    try {
      return localStorage.getItem(SANDBOX_RUNNER_STORAGE_KEY) === 'webcontainer';
    } catch {
      return false;
    }
  }
  return false;
}

export function getPreferredSandboxRunnerKind(): SandboxRunnerKind {
  if (typeof localStorage !== 'undefined') {
    try {
      const stored = localStorage.getItem(SANDBOX_RUNNER_STORAGE_KEY);
      if (stored === 'webcontainer') return 'webcontainer';
      if (stored === 'local-server') return 'local-server';
    } catch {
      // ignore storage errors
    }
  }
  if (readEnvFlag('VITE_ENABLE_WEBCONTAINER')) {
    return 'webcontainer';
  }
  return 'local-server';
}

export function setPreferredSandboxRunnerKind(kind: SandboxRunnerKind): void {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(SANDBOX_RUNNER_STORAGE_KEY, kind);
    } catch {
      // ignore storage errors
    }
  }
}

let localRunnerPromise: Promise<SandboxRunner> | null = null;
let webContainerRunnerPromise: Promise<SandboxRunner> | null = null;

/**
 * Lazily loads the requested SandboxRunner implementation.
 * `@webcontainer/api` is ONLY dynamically imported when `kind === 'webcontainer'`,
 * keeping the default initial bundle and air-gapped deployments completely free
 * of proprietary StackBlitz runtime code.
 */
export async function loadSandboxRunner(
  kind: SandboxRunnerKind = getPreferredSandboxRunnerKind()
): Promise<SandboxRunner> {
  if (kind === 'webcontainer') {
    if (!webContainerRunnerPromise) {
      webContainerRunnerPromise = import('./webcontainer')
        .then((mod) => mod.webContainerRunner)
        .catch((err) => {
          webContainerRunnerPromise = null;
          throw err;
        });
    }
    return webContainerRunnerPromise;
  }

  if (!localRunnerPromise) {
    localRunnerPromise = import('./localServerRunner')
      .then((mod) => mod.localServerRunner)
      .catch((err) => {
        localRunnerPromise = null;
        throw err;
      });
  }
  return localRunnerPromise;
}

export function resetSandboxRunnerCacheForTests(): void {
  localRunnerPromise = null;
  webContainerRunnerPromise = null;
}
