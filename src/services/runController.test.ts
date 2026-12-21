import { describe, expect, it } from 'vitest';
import { createRunController, formatRunStopReason } from './runController';

describe('runController single-lease lifecycle and cancellation', () => {
  it('enforces a single active lease with unique IDs and releases cleanly on finish', () => {
    const controller = createRunController();

    const first = controller.acquire('generateAllSelectedScreens', {
      totalSteps: 4,
      maxSteps: 6,
      label: 'Building screens...',
    });
    expect(first).not.toBeNull();
    expect(first!.isActive()).toBe(true);
    expect(controller.getActiveRun()?.runId).toBe(first!.runId);

    // Second acquire while active is rejected
    const overlapping = controller.acquire('autoStitch', { totalSteps: 2 });
    expect(overlapping).toBeNull();

    first!.recordStep('Built landing');
    first!.markFallback('Provider timeout');
    const summary = first!.finish('fallback_halted', 'Provider timeout');
    expect(summary.stopReason).toBe('fallback_halted');
    expect(summary.completedSteps).toBe(1);
    expect(summary.usedFallback).toBe(true);
    expect(summary.errorMessage).toBe('Provider timeout');
    expect(first!.isActive()).toBe(false);
    expect(controller.getActiveRun()).toBeNull();

    // New lease after finish has a distinct runId
    const second = controller.acquire('autoStitch', { totalSteps: 2 });
    expect(second).not.toBeNull();
    expect(second!.runId).not.toBe(first!.runId);
    const secondSummary = second!.finish('completed');
    expect(secondSummary.stopReason).toBe('completed');
  });

  it('aborts the active lease AbortSignal on cancel and preserves cancelled stopReason', () => {
    const controller = createRunController();
    const lease = controller.acquire('autoStitch', { totalSteps: 2 });
    expect(lease).not.toBeNull();
    expect(lease!.signal.aborted).toBe(false);

    const cancelSummary = controller.cancel('User clicked Cancel');
    expect(cancelSummary?.stopReason).toBe('cancelled');
    expect(lease!.signal.aborted).toBe(true);
    expect(lease!.isAborted()).toBe(true);

    // Even if unwinding code passes 'completed', finish preserves 'cancelled'
    const finalSummary = lease!.finish('completed');
    expect(finalSummary.stopReason).toBe('cancelled');
    expect(controller.getActiveRun()).toBeNull();
    expect(controller.getLastSummary()?.stopReason).toBe('cancelled');
  });

  it('formats all stop reasons cleanly for UI display', () => {
    expect(formatRunStopReason('completed')).toBe('Completed');
    expect(formatRunStopReason('cancelled')).toBe('Cancelled');
    expect(formatRunStopReason('iteration_cap')).toBe('Iteration Cap');
    expect(formatRunStopReason('fallback_halted')).toBe('Fallback Halted');
    expect(formatRunStopReason('error')).toBe('Error');
  });
});
