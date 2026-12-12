import {
  SandboxEndpointUnavailableError,
  type LogCallback,
  type LogLevel,
  type PhaseCallback,
  type SandboxBootResult,
  type SandboxRunParams,
  type SandboxRunner,
} from './sandboxRunner';
import { synthesizeStitchedProject } from './projectSynthesizer';
import type { WebContainerPhase } from '../types/repostitch';

function getApiBase(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    return (env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');
  } catch {
    return '';
  }
}

interface SandboxHealthResponse {
  ok: boolean;
  runner: string;
  offlineCacheReady?: boolean;
  activeSessions?: number;
  maxSessions?: number;
}

interface SandboxSessionResponse {
  id: string;
  status: WebContainerPhase;
  previewUrl: string;
  logsUrl: string;
  error?: string | null;
}

export class LocalServerRunner implements SandboxRunner {
  readonly kind = 'local-server' as const;
  readonly label = 'Local Sandbox';

  private activeSessionId: string | null = null;
  private eventSource: EventSource | null = null;

  private closeStream(): void {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
  }

  async boot(onLog: LogCallback, onPhase?: PhaseCallback): Promise<SandboxBootResult> {
    const base = getApiBase();
    const healthUrl = `${base}/api/v1/sandbox/health`;

    let response: Response;
    try {
      response = await fetch(healthUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
    } catch {
      throw new SandboxEndpointUnavailableError();
    }

    if (!response.ok) {
      throw new SandboxEndpointUnavailableError();
    }

    let payload: SandboxHealthResponse;
    try {
      payload = (await response.json()) as SandboxHealthResponse;
    } catch {
      throw new SandboxEndpointUnavailableError();
    }

    if (!payload?.ok || payload.runner !== 'local-server') {
      throw new SandboxEndpointUnavailableError();
    }

    onPhase?.('idle');
    onLog(
      'info',
      `[sandbox] Local open-source Vite runner ready (offline cache: ${payload.offlineCacheReady ? 'warm' : 'checking'})`
    );
    return {
      ready: true,
      runner: 'local-server',
    };
  }

  async mountAndRun(params: SandboxRunParams): Promise<string> {
    const { projectTitle, repos, blueprint, token, onLog, onPhase, onServerReady } = params;
    const base = getApiBase();

    onPhase('booting');
    await this.boot(onLog);

    onPhase('stitching');
    const synthesized = await synthesizeStitchedProject({
      projectTitle,
      repos,
      blueprint,
      token,
      onLog,
    });

    onLog(
      'info',
      `[sandbox] Materializing ${Object.keys(synthesized.files).length} files in isolated local session...`
    );

    let createRes: Response;
    try {
      createRes = await fetch(`${base}/api/v1/sandbox/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: this.activeSessionId ?? undefined,
          projectTitle,
          files: synthesized.files,
        }),
      });
    } catch {
      throw new SandboxEndpointUnavailableError();
    }

    if (createRes.status === 404 || createRes.status === 405) {
      throw new SandboxEndpointUnavailableError();
    }

    if (!createRes.ok) {
      let errMsg = `Local sandbox server error (${createRes.status})`;
      try {
        const errBody = (await createRes.json()) as { error?: { message?: string } };
        if (errBody?.error?.message) errMsg = errBody.error.message;
      } catch {
        // ignore
      }
      throw new Error(errMsg);
    }

    const session = (await createRes.json()) as SandboxSessionResponse;
    this.activeSessionId = session.id;
    const previewUrl = `${base}${session.previewUrl}`;
    const logsUrl = `${base}${session.logsUrl}`;

    onLog(
      'success',
      `✓ Stitched 3-Surface App (${synthesized.blueprint.productName} · ${synthesized.liveCount} live, ${synthesized.adapterCount} adapters)`
    );

    // Subscribe to SSE build logs and wait for Vite dev server readiness
    return await this.subscribeAndWaitForReady(logsUrl, previewUrl, session.status, onLog, onPhase, onServerReady);
  }

  private subscribeAndWaitForReady(
    logsUrl: string,
    previewUrl: string,
    initialStatus: WebContainerPhase,
    onLog: LogCallback,
    onPhase: PhaseCallback,
    onServerReady: (url: string) => void
  ): Promise<string> {
    this.closeStream();

    if (initialStatus === 'ready') {
      onPhase('ready');
      onServerReady(previewUrl);
      return Promise.resolve(previewUrl);
    }

    if (typeof EventSource === 'undefined') {
      // Non-browser test environments without EventSource fall back to direct ready state
      onPhase('ready');
      onServerReady(previewUrl);
      return Promise.resolve(previewUrl);
    }

    return new Promise<string>((resolve, reject) => {
      let settled = false;
      const es = new EventSource(logsUrl);
      this.eventSource = es;

      const finishReady = (url: string) => {
        onPhase('ready');
        onServerReady(url);
        if (!settled) {
          settled = true;
          resolve(url);
        }
      };

      const fail = (message: string) => {
        onPhase('error');
        if (!settled) {
          settled = true;
          this.closeStream();
          reject(new Error(message));
        }
      };

      es.addEventListener('log', (evt) => {
        try {
          const data = JSON.parse((evt as MessageEvent<string>).data) as {
            level?: LogLevel;
            message?: string;
          };
          if (data.message) {
            onLog(data.level ?? 'info', data.message);
          }
        } catch {
          // ignore malformed SSE log line
        }
      });

      es.addEventListener('phase', (evt) => {
        try {
          const data = JSON.parse((evt as MessageEvent<string>).data) as {
            phase?: WebContainerPhase;
          };
          if (data.phase) {
            onPhase(data.phase);
          }
        } catch {
          // ignore
        }
      });

      es.addEventListener('ready', (evt) => {
        try {
          const data = JSON.parse((evt as MessageEvent<string>).data) as {
            previewUrl?: string;
          };
          const base = getApiBase();
          finishReady(data.previewUrl ? `${base}${data.previewUrl}` : previewUrl);
        } catch {
          finishReady(previewUrl);
        }
      });

      es.addEventListener('sandbox-error', (evt) => {
        try {
          const data = JSON.parse((evt as MessageEvent<string>).data) as { message?: string };
          fail(data.message || 'Local Vite dev server failed to start');
        } catch {
          fail('Local Vite dev server failed to start');
        }
      });

      es.onerror = () => {
        if (!settled) {
          fail('Lost connection to local sandbox log stream');
        }
      };
    });
  }

  async dispose(): Promise<void> {
    this.closeStream();
    if (!this.activeSessionId) return;
    const id = this.activeSessionId;
    this.activeSessionId = null;
    const base = getApiBase();
    try {
      await fetch(`${base}/api/v1/sandbox/sessions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
    } catch {
      // ignore cleanup failures
    }
  }
}

export const localServerRunner = new LocalServerRunner();
