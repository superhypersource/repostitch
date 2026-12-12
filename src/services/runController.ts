import { nowTime } from '../lib/format';
import type {
  ActiveRunState,
  AutonomousRunKind,
  RunStopReason,
  RunSummary,
} from '../types/repostitch';

export interface AcquireRunOptions {
  totalSteps?: number;
  maxSteps?: number;
  label?: string;
}

export interface RunLease {
  readonly runId: string;
  readonly kind: AutonomousRunKind;
  readonly signal: AbortSignal;
  readonly abortController: AbortController;
  readonly startedAt: string;
  readonly maxSteps: number;
  readonly totalSteps: number;
  isActive: () => boolean;
  isAborted: () => boolean;
  setStepLabel: (label: string) => void;
  recordStep: (label?: string) => void;
  markFallback: (reason?: string) => void;
  getSnapshot: () => ActiveRunState;
  finish: (stopReason: RunStopReason, errorMessage?: string) => RunSummary;
}

export interface RunController {
  acquire: (kind: AutonomousRunKind, options?: AcquireRunOptions) => RunLease | null;
  getActiveRun: () => ActiveRunState | null;
  getLastSummary: () => RunSummary | null;
  isCurrentLease: (lease: RunLease) => boolean;
  cancel: (reason?: string) => RunSummary | null;
  reset: () => void;
}

export const DEFAULT_MAX_SCREEN_ITERATIONS = 5;

export function createRunController(): RunController {
  let seq = 0;
  let activeLease: RunLease | null = null;
  let lastSummary: RunSummary | null = null;

  return {
    acquire(kind, options = {}) {
      if (activeLease) {
        return null;
      }

      seq += 1;
      const runId = `run-${Date.now()}-${seq}`;
      const startedAt = nowTime();
      const abortController = new AbortController();
      const totalSteps = Math.max(1, options.totalSteps ?? 1);
      const maxSteps = Math.max(1, options.maxSteps ?? totalSteps);

      let completedSteps = 0;
      let currentStepLabel = options.label ?? `Starting ${kind}...`;
      let usedFallback = false;
      let fallbackReason: string | undefined;
      let finishedSummary: RunSummary | null = null;

      const lease: RunLease = {
        runId,
        kind,
        signal: abortController.signal,
        abortController,
        startedAt,
        maxSteps,
        totalSteps,
        isActive: () => activeLease === lease && finishedSummary === null,
        isAborted: () => abortController.signal.aborted,
        setStepLabel: (label: string) => {
          currentStepLabel = label;
        },
        recordStep: (label?: string) => {
          completedSteps += 1;
          if (label) {
            currentStepLabel = label;
          }
        },
        markFallback: (reason?: string) => {
          usedFallback = true;
          if (reason) {
            fallbackReason = reason;
          }
        },
        getSnapshot: () => ({
          runId,
          kind,
          startedAt,
          completedSteps,
          totalSteps,
          maxSteps,
          currentStepLabel,
          usedFallback,
        }),
        finish: (stopReason, errorMessage) => {
          if (finishedSummary) {
            return finishedSummary;
          }
          const effectiveStopReason: RunStopReason = abortController.signal.aborted
            ? 'cancelled'
            : stopReason;
          const summary: RunSummary = {
            runId,
            kind,
            stopReason: effectiveStopReason,
            completedSteps,
            totalSteps,
            usedFallback,
            errorMessage: errorMessage ?? fallbackReason,
            finishedAt: nowTime(),
          };
          finishedSummary = summary;
          lastSummary = summary;
          if (activeLease === lease) {
            activeLease = null;
          }
          return summary;
        },
      };

      activeLease = lease;
      return lease;
    },

    getActiveRun() {
      return activeLease ? activeLease.getSnapshot() : null;
    },

    getLastSummary() {
      return lastSummary;
    },

    isCurrentLease(lease) {
      return activeLease === lease;
    },

    cancel(reason = 'Cancelled by user') {
      if (!activeLease) {
        return null;
      }
      const current = activeLease;
      if (!current.abortController.signal.aborted) {
        current.abortController.abort(new DOMException(reason, 'AbortError'));
      }
      const snapshot = current.getSnapshot();
      const summary: RunSummary = {
        runId: snapshot.runId,
        kind: snapshot.kind,
        stopReason: 'cancelled',
        completedSteps: snapshot.completedSteps,
        totalSteps: snapshot.totalSteps,
        usedFallback: snapshot.usedFallback,
        errorMessage: reason,
        finishedAt: nowTime(),
      };
      lastSummary = summary;
      return summary;
    },

    reset() {
      if (activeLease && !activeLease.abortController.signal.aborted) {
        activeLease.abortController.abort(new DOMException('Reset', 'AbortError'));
      }
      activeLease = null;
      lastSummary = null;
    },
  };
}

export const sharedRunController = createRunController();

export function formatRunStopReason(reason: RunStopReason): string {
  switch (reason) {
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
    case 'iteration_cap':
      return 'Iteration Cap';
    case 'fallback_halted':
      return 'Fallback Halted';
    case 'error':
      return 'Error';
  }
}
