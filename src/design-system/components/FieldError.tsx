/**
 * FieldError Component
 * Renders a stable role="alert" live-region container so assistive technologies
 * reliably announce dynamically appearing validation messages (WCAG 2.2 SC 3.3.1, ARIA19).
 */

import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export interface FieldErrorProps {
  /** ID linked from the associated form control's aria-describedby */
  id?: string;
  /** Validation error message; when omitted, keeps a visually hidden live region mounted */
  message?: ReactNode;
  /** Optional extra classes when visible */
  className?: string;
}

export function FieldError({ id, message, className = '' }: FieldErrorProps) {
  const hasMessage = Boolean(message);

  return (
    <p
      id={hasMessage ? id : undefined}
      role="alert"
      aria-atomic="true"
      className={
        hasMessage
          ? cn('flex items-start gap-1.5 font-label text-label-md text-error', className)
          : 'sr-only'
      }
    >
      {hasMessage ? (
        <>
          <svg
            className="w-3.5 h-3.5 shrink-0 mt-0.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>{message}</span>
        </>
      ) : null}
    </p>
  );
}
