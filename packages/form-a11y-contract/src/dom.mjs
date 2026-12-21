/**
 * @superhypersource/form-a11y-contract/dom
 * Zero-dependency vanilla DOM helpers for wiring aria-describedby and aria-invalid.
 */

import { mergeDescribedBy } from './core.mjs';

export { mergeDescribedBy };

/**
 * Add an IDREF token to an element's aria-describedby without clobbering existing tokens.
 *
 * @param {Element | null | undefined} element
 * @param {string | undefined} token
 */
export function bindFieldDescription(element, token) {
  if (!element || !token) return;
  const merged = mergeDescribedBy(element.getAttribute('aria-describedby'), token);
  if (merged) {
    element.setAttribute('aria-describedby', merged);
  }
}

/**
 * Remove an IDREF token from an element's aria-describedby while preserving other tokens.
 *
 * @param {Element | null | undefined} element
 * @param {string | undefined} token
 */
export function unbindFieldDescription(element, token) {
  if (!element || !token) return;
  const current = element.getAttribute('aria-describedby') || '';
  const remaining = current
    .trim()
    .split(/\s+/)
    .filter((item) => item && item !== token);
  if (remaining.length > 0) {
    element.setAttribute('aria-describedby', remaining.join(' '));
  } else {
    element.removeAttribute('aria-describedby');
  }
}

/**
 * Mark a form control invalid and bind its error element ID into aria-describedby.
 *
 * @param {Element | null | undefined} control
 * @param {string | undefined} errorId
 * @param {string} [message]
 */
export function setFieldError(control, errorId, message) {
  if (errorId && typeof document !== 'undefined') {
    const errorEl = document.getElementById(errorId);
    if (errorEl) {
      if (typeof message === 'string') {
        errorEl.textContent = message;
      }
      errorEl.classList.remove('hidden', 'sr-only');
    }
  }
  if (!control) return;
  control.setAttribute('aria-invalid', 'true');
  if (errorId) {
    bindFieldDescription(control, errorId);
  }
}

/**
 * Clear a form control's invalid state and detach the error element ID from aria-describedby.
 *
 * @param {Element | null | undefined} control
 * @param {string | undefined} errorId
 */
export function clearFieldError(control, errorId) {
  if (control) {
    control.removeAttribute('aria-invalid');
    if (errorId) {
      unbindFieldDescription(control, errorId);
    }
  }
  if (errorId && typeof document !== 'undefined') {
    const errorEl = document.getElementById(errorId);
    if (errorEl) {
      errorEl.textContent = '';
      errorEl.classList.add('hidden');
    }
  }
}
