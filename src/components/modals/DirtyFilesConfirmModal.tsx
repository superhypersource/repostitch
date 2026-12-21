import { useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../../store/useStitchStore';

export function DirtyFilesConfirmModal() {
  const {
    isDirtyStitchConfirmOpen,
    manualFileEdits,
    closeDirtyStitchConfirm,
    confirmRunStitchOverwrite,
    resetManualFileEdit,
  } = useStitchStore(
    useShallow((s) => ({
      isDirtyStitchConfirmOpen: s.isDirtyStitchConfirmOpen,
      manualFileEdits: s.manualFileEdits,
      closeDirtyStitchConfirm: s.closeDirtyStitchConfirm,
      confirmRunStitchOverwrite: s.confirmRunStitchOverwrite,
      resetManualFileEdit: s.resetManualFileEdit,
    }))
  );

  useEffect(() => {
    if (!isDirtyStitchConfirmOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDirtyStitchConfirm();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDirtyStitchConfirmOpen, closeDirtyStitchConfirm]);

  if (!isDirtyStitchConfirmOpen) return null;

  const dirtyPaths = Object.keys(manualFileEdits).sort();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dirty-stitch-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-lg bg-surface border border-outline-strong shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-outline flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-warning" aria-hidden="true">
              warning
            </span>
            <h2 id="dirty-stitch-title" className="font-label text-label-lg text-on-background">
              Manual code edits will be overwritten
            </h2>
          </div>
          <button
            type="button"
            onClick={closeDirtyStitchConfirm}
            aria-label="Close warning"
            className="p-1 rounded text-on-surface-muted hover:text-on-surface"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <div className="p-4 space-y-3">
          <p className="text-body-md text-on-surface-muted">
            Running Stitch regenerates WebContainer files. Review or reset your manually edited
            files below, or continue to overwrite them.
          </p>

          <div className="max-h-52 overflow-y-auto rounded border border-outline bg-background divide-y divide-outline">
            {dirtyPaths.map((filePath) => (
              <div
                key={filePath}
                className="px-3 py-2 flex items-center justify-between gap-2 font-mono text-[11px]"
              >
                <span className="text-on-surface truncate">{filePath}</span>
                <button
                  type="button"
                  onClick={() => void resetManualFileEdit(filePath)}
                  className="px-2 py-0.5 rounded bg-surface-elevated border border-outline text-warning hover:border-warning shrink-0"
                >
                  Reset
                </button>
              </div>
            ))}
            {dirtyPaths.length === 0 && (
              <div className="px-3 py-3 font-mono text-[11px] text-success">
                All files reset — safe to run stitch.
              </div>
            )}
          </div>
        </div>

        <div className="px-4 py-3 border-t border-outline bg-surface-muted/50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={closeDirtyStitchConfirm}
            className="px-3 py-1.5 rounded bg-surface border border-outline font-label text-label-md text-on-surface hover:border-outline-strong"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirmRunStitchOverwrite}
            className="px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-soft"
          >
            {dirtyPaths.length > 0 ? 'Overwrite & Run Stitch' : 'Run Stitch'}
          </button>
        </div>
      </div>
    </div>
  );
}
