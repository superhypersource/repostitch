/**
 * @superhypersource/form-a11y-contract/react
 * Zero-dependency React form primitives consuming semantic CSS custom properties
 * (--form-bg, --form-border, --form-border-focus, --form-border-error, --form-text,
 * --form-muted, --form-error, --form-radius) with zero hardcoded hex colors.
 */

import { createElement, forwardRef, useId } from 'react';
import { getFieldA11yProps, mergeDescribedBy, resolveFieldIds } from './core.mjs';

export { getFieldA11yProps, mergeDescribedBy, resolveFieldIds };

const SR_ONLY_STYLE = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  padding: 0,
  margin: '-1px',
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
};

/**
 * Stable role="alert" error container so assistive technologies announce
 * dynamically appearing validation messages reliably.
 */
export function FieldError({ id, message, className = '', style }) {
  const hasMessage = Boolean(message);
  return createElement(
    'div',
    {
      id: hasMessage ? id : undefined,
      role: 'alert',
      'aria-atomic': 'true',
      className: className || undefined,
      style: hasMessage
        ? {
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            color: 'var(--form-error)',
            fontSize: '0.75rem',
            lineHeight: 1.4,
            ...style,
          }
        : SR_ONLY_STYLE,
    },
    hasMessage ? message : null
  );
}

/**
 * Accessible form field wrapper linking label, hint, and FieldError.
 */
export function FormField({
  id,
  label,
  hint,
  error,
  hintId,
  errorId,
  className = '',
  children,
}) {
  return createElement(
    'div',
    {
      className: className || undefined,
      style: { display: 'flex', flexDirection: 'column', gap: '6px' },
    },
    label
      ? createElement(
          'label',
          {
            htmlFor: id,
            style: {
              fontSize: '0.75rem',
              fontWeight: 500,
              color: 'var(--form-muted)',
            },
          },
          label
        )
      : null,
    children,
    hint
      ? createElement(
          'p',
          {
            id: hintId,
            style: {
              margin: 0,
              fontSize: '0.75rem',
              color: 'var(--form-muted)',
            },
          },
          hint
        )
      : null,
    createElement(FieldError, { id: errorId, message: error })
  );
}

/**
 * Accessible token-styled Select primitive.
 */
export const Select = forwardRef(function Select(
  { label, hint, error, id, className = '', style, 'aria-describedby': ariaDescribedBy, children, ...props },
  ref
) {
  const generatedId = useId();
  const { controlId, hintId, errorId } = resolveFieldIds(id ?? generatedId);
  const a11yProps = getFieldA11yProps({
    describedBy: ariaDescribedBy,
    hint,
    error,
    hintId,
    errorId,
  });

  return createElement(
    FormField,
    { id: controlId, label, hint, error, hintId, errorId },
    createElement(
      'select',
      {
        ref,
        id: controlId,
        className: className || undefined,
        style: {
          width: '100%',
          background: 'var(--form-bg)',
          color: 'var(--form-text)',
          border: `1px solid ${error ? 'var(--form-border-error)' : 'var(--form-border)'}`,
          borderRadius: 'var(--form-radius)',
          padding: '8px 12px',
          ...style,
        },
        ...a11yProps,
        ...props,
      },
      children
    )
  );
});

/**
 * Accessible token-styled Textarea primitive.
 */
export const Textarea = forwardRef(function Textarea(
  { label, hint, error, id, className = '', style, 'aria-describedby': ariaDescribedBy, ...props },
  ref
) {
  const generatedId = useId();
  const { controlId, hintId, errorId } = resolveFieldIds(id ?? generatedId);
  const a11yProps = getFieldA11yProps({
    describedBy: ariaDescribedBy,
    hint,
    error,
    hintId,
    errorId,
  });

  return createElement(
    FormField,
    { id: controlId, label, hint, error, hintId, errorId },
    createElement('textarea', {
      ref,
      id: controlId,
      className: className || undefined,
      style: {
        width: '100%',
        background: 'var(--form-bg)',
        color: 'var(--form-text)',
        border: `1px solid ${error ? 'var(--form-border-error)' : 'var(--form-border)'}`,
        borderRadius: 'var(--form-radius)',
        padding: '8px 12px',
        ...style,
      },
      ...a11yProps,
      ...props,
    })
  );
});

/**
 * Accessible token-styled Checkbox primitive.
 */
export const Checkbox = forwardRef(function Checkbox(
  { label, hint, error, id, className = '', style, 'aria-describedby': ariaDescribedBy, ...props },
  ref
) {
  const generatedId = useId();
  const { controlId, hintId, errorId } = resolveFieldIds(id ?? generatedId);
  const a11yProps = getFieldA11yProps({
    describedBy: ariaDescribedBy,
    hint,
    error,
    hintId,
    errorId,
  });

  return createElement(
    'div',
    { style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
    createElement(
      'label',
      {
        htmlFor: controlId,
        style: {
          display: 'flex',
          alignItems: 'flex-start',
          gap: '8px',
          cursor: 'pointer',
          color: 'var(--form-text)',
        },
      },
      createElement('input', {
        ref,
        id: controlId,
        type: 'checkbox',
        className: className || undefined,
        style: {
          accentColor: 'var(--form-border-focus)',
          ...style,
        },
        ...a11yProps,
        ...props,
      }),
      createElement('span', null, label)
    ),
    hint
      ? createElement(
          'p',
          {
            id: hintId,
            style: { margin: 0, fontSize: '0.75rem', color: 'var(--form-muted)', paddingLeft: '24px' },
          },
          hint
        )
      : null,
    createElement(FieldError, {
      id: errorId,
      message: error,
      style: { paddingLeft: '24px' },
    })
  );
});
