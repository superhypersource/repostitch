/**
 * ConfirmDialog Component
 * Reusable confirmation modal built on Dialog for destructive or irreversible actions.
 * Focuses the safe Cancel button by default and supports Escape to close without mutating state.
 */

import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';

export interface ConfirmDialogProps {
  /** Whether the confirmation dialog is open */
  open: boolean;
  /** Called when the user cancels, presses Escape, or clicks the backdrop */
  onClose: () => void;
  /** Called when the user confirms the destructive action */
  onConfirm: () => void;
  /** Dialog heading naming the affected item or action */
  title: string;
  /** Consequence message explaining what will happen */
  description: ReactNode;
  /** Label for the destructive confirm button */
  confirmLabel?: string;
  /** Label for the safe cancel button */
  cancelLabel?: string;
  /** Visual emphasis tone */
  tone?: 'danger' | 'warning';
  /** Whether the confirm action is currently running */
  loading?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  loading = false,
}: ConfirmDialogProps) {
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  // Ensure the safe Cancel button receives focus whenever the dialog opens.
  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      cancelButtonRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  const iconToneClass =
    tone === 'warning'
      ? 'bg-warning/15 text-warning'
      : 'bg-error/15 text-error';

  const confirmToneClass =
    tone === 'warning'
      ? '!bg-warning !text-background !border-warning hover:opacity-90 focus-visible:ring-warning'
      : '!bg-error !text-white !border-error hover:!bg-error/90 hover:!border-error focus-visible:ring-error';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      className="!max-w-md rounded-xl border-outline-strong shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
      title={
        <span className="inline-flex items-center gap-2.5">
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${iconToneClass}`}
            aria-hidden="true"
          >
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 9v4m0 4h.01" />
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            </svg>
          </span>
          <span className="truncate">{title}</span>
        </span>
      }
      footer={
        <>
          <Button
            ref={cancelButtonRef}
            type="button"
            variant="outline"
            size="sm"
            autoFocus
            disabled={loading}
            onClick={onClose}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant="danger"
            size="sm"
            loading={loading}
            onClick={onConfirm}
            className={confirmToneClass}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-body-md leading-relaxed text-on-surface-muted">
        {description}
      </p>
    </Dialog>
  );
}
