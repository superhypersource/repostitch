import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../../store/useStitchStore';
import type { RefinementTurn, StitchHtmlVersion } from '../../types/repostitch';

export interface RefinementHistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onReusePrompt: (prompt: string) => void;
  toggleButtonRef?: RefObject<HTMLButtonElement | null>;
}

export function findVersionIndexForTurn(
  versions: readonly StitchHtmlVersion[],
  turn: RefinementTurn
): number {
  if (!turn.versionLabel) return -1;
  for (let i = versions.length - 1; i >= 0; i -= 1) {
    if (versions[i].versionLabel === turn.versionLabel) {
      return i;
    }
  }
  return -1;
}

export function RefinementHistoryDrawer({
  isOpen,
  onClose,
  onReusePrompt,
  toggleButtonRef,
}: RefinementHistoryDrawerProps) {
  const {
    surfaceMode,
    refinementHistory,
    htmlVersions,
    activeHtmlVersionIndex,
    selectHtmlVersion,
    clearRefinementHistory,
  } = useStitchStore(
    useShallow((s) => ({
      surfaceMode: s.surfaceMode,
      refinementHistory: s.refinementHistory,
      htmlVersions: s.htmlVersions,
      activeHtmlVersionIndex: s.activeHtmlVersionIndex,
      selectHtmlVersion: s.selectHtmlVersion,
      clearRefinementHistory: s.clearRefinementHistory,
    }))
  );

  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listEndRef = useRef<HTMLDivElement>(null);

  const turns = refinementHistory[surfaceMode] ?? [];
  const versions = htmlVersions[surfaceMode] ?? [];
  const activeIdx = Math.min(
    activeHtmlVersionIndex[surfaceMode] ?? 0,
    Math.max(0, versions.length - 1)
  );

  useEffect(() => {
    if (isOpen && turns.length > 0) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isOpen, turns.length]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (!isOpen) return null;

  const handleCopyPrompt = async (turn: RefinementTurn) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(turn.instruction);
      }
    } catch {
      // Ignore clipboard permission errors in restricted environments
    }
    setCopiedTurnId(turn.id);
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopiedTurnId(null);
    }, 1600);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      toggleButtonRef?.current?.focus();
    }
  };

  return (
    <div
      id="refinement-history-drawer"
      role="region"
      aria-label={`Refinement history for ${surfaceMode}`}
      onKeyDown={handleKeyDown}
      className="rounded-md bg-surface/95 border border-outline-strong shadow-[0_8px_24px_rgba(0,0,0,0.45)] flex flex-col overflow-hidden"
    >
      {/* Drawer Header */}
      <div className="px-3 py-2 border-b border-outline flex items-center justify-between gap-2 bg-surface-elevated/70">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="material-symbols-outlined text-[15px] text-primary shrink-0"
            aria-hidden="true"
          >
            history
          </span>
          <span className="font-mono text-mono-sm text-on-surface font-semibold truncate">
            Refinement History
          </span>
          <span className="px-1.5 py-0.5 rounded-sm bg-surface-muted border border-outline font-mono text-[10px] text-on-surface-muted uppercase shrink-0">
            {surfaceMode}
          </span>
          <span className="font-mono text-[10px] text-on-surface-muted shrink-0">
            {turns.length} {turns.length === 1 ? 'turn' : 'turns'} · {versions.length}{' '}
            {versions.length === 1 ? 'version' : 'versions'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={turns.length === 0}
            onClick={() => clearRefinementHistory(surfaceMode)}
            aria-label={`Clear refinement history for ${surfaceMode}`}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-outline bg-surface font-mono text-[10px] text-on-surface-muted hover:text-error hover:border-error/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors disabled:opacity-40"
          >
            <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
              delete_sweep
            </span>
            <span>Clear history</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              toggleButtonRef?.current?.focus();
            }}
            aria-label="Close refinement history drawer"
            className="p-0.5 rounded text-on-surface-muted hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>
      </div>

      {/* All Versions Jump Bar (accessible beyond the last 4 header pills) */}
      {versions.length > 0 && (
        <div
          role="group"
          aria-label={`All versions for ${surfaceMode}`}
          className="px-3 py-1.5 border-b border-outline/80 bg-surface-muted/70 flex items-center gap-1.5 flex-wrap"
        >
          <span className="font-mono text-[10px] uppercase tracking-wider text-on-surface-muted shrink-0">
            Versions
          </span>
          {versions.map((ver, idx) => {
            const isActive = idx === activeIdx;
            return (
              <button
                key={ver.id}
                type="button"
                onClick={() => selectHtmlVersion(idx)}
                aria-pressed={isActive}
                aria-label={`Jump to ${ver.versionLabel}: ${ver.prompt}`}
                className={`px-1.5 py-0.5 rounded-sm font-mono text-[10px] border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${
                  isActive
                    ? 'bg-primary text-on-primary border-primary font-semibold'
                    : 'bg-surface border-outline text-on-surface-muted hover:text-on-surface hover:border-outline-strong'
                }`}
              >
                {ver.versionLabel}
              </button>
            );
          })}
        </div>
      )}

      {/* Chronological Refinement Transcript */}
      <div className="max-h-56 overflow-y-auto px-3 py-2 bg-surface-muted/40">
        {turns.length === 0 ? (
          <p className="font-mono text-[11px] text-on-surface-muted py-2">
            No refinement prompts yet for {surfaceMode}. Submit a prompt below or click a quick-add
            chip to start iterating.
          </p>
        ) : (
          <ol aria-label="Refinement turns" className="flex flex-col gap-2">
            {turns.map((turn) => {
              const linkedIdx = findVersionIndexForTurn(versions, turn);
              const isActiveTurn = linkedIdx >= 0 && linkedIdx === activeIdx;
              const isCopied = copiedTurnId === turn.id;
              return (
                <li
                  key={turn.id}
                  data-active={isActiveTurn ? 'true' : 'false'}
                  className={`rounded border px-2.5 py-2 transition-colors ${
                    isActiveTurn
                      ? 'border-primary bg-primary/10'
                      : 'border-outline bg-surface hover:border-outline-strong'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      {turn.versionLabel && (
                        <span
                          className={`px-1.5 py-0.5 rounded-sm font-mono text-[10px] font-semibold ${
                            isActiveTurn
                              ? 'bg-primary text-on-primary'
                              : 'bg-surface-elevated border border-outline text-on-surface'
                          }`}
                        >
                          {turn.versionLabel}
                        </span>
                      )}
                      {isActiveTurn && (
                        <span className="px-1.5 py-0.5 rounded-sm bg-primary/20 border border-primary/50 font-mono text-[10px] text-primary font-semibold">
                          Active
                        </span>
                      )}
                      <span className="font-mono text-[10px] text-on-surface-muted">
                        {turn.timestamp}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {linkedIdx >= 0 && (
                        <button
                          type="button"
                          onClick={() => selectHtmlVersion(linkedIdx)}
                          aria-current={isActiveTurn ? 'true' : undefined}
                          aria-label={
                            isActiveTurn
                              ? `Currently viewing ${turn.versionLabel ?? `version ${linkedIdx + 1}`}`
                              : `Jump to ${turn.versionLabel ?? `version ${linkedIdx + 1}`}`
                          }
                          className={`px-1.5 py-0.5 rounded font-mono text-[10px] border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${
                            isActiveTurn
                              ? 'bg-primary text-on-primary border-primary font-semibold'
                              : 'bg-surface-elevated border-outline text-on-surface hover:border-primary'
                          }`}
                        >
                          {isActiveTurn ? 'Viewing' : `View ${turn.versionLabel ?? `v${linkedIdx + 1}`}`}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCopyPrompt(turn)}
                        aria-label={`Copy prompt: ${turn.instruction}`}
                        className="px-1.5 py-0.5 rounded bg-surface-elevated border border-outline font-mono text-[10px] text-on-surface-muted hover:text-on-surface hover:border-outline-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors"
                      >
                        {isCopied ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onReusePrompt(turn.instruction)}
                        aria-label={`Reuse prompt in refine bar: ${turn.instruction}`}
                        className="px-1.5 py-0.5 rounded bg-surface-elevated border border-outline font-mono text-[10px] text-on-surface-muted hover:text-primary hover:border-primary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors"
                      >
                        Reuse
                      </button>
                    </div>
                  </div>

                  <p className="mt-1.5 text-xs text-on-surface break-words leading-snug">
                    {turn.instruction}
                  </p>
                  <p className="mt-1 font-mono text-[10px] text-on-surface-muted break-words">
                    {turn.summary}
                  </p>
                </li>
              );
            })}
          </ol>
        )}
        <div ref={listEndRef} />
      </div>
    </div>
  );
}
