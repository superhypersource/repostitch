/**
 * @superhypersource/form-a11y-contract — Core WCAG 2.2 Level A form contract helpers.
 * Zero runtime dependencies.
 */

/**
 * Merge and deduplicate space-separated ARIA IDREF tokens (e.g. aria-describedby).
 * Preserves order and returns undefined when no valid tokens remain.
 *
 * @param {...(string | false | null | undefined)} values
 * @returns {string | undefined}
 */
export function mergeDescribedBy(...values) {
  const seen = new Set();
  const ordered = [];

  for (const value of values) {
    if (!value || typeof value !== 'string') continue;
    for (const token of value.trim().split(/\s+/)) {
      if (!token || seen.has(token)) continue;
      seen.add(token);
      ordered.push(token);
    }
  }

  return ordered.length > 0 ? ordered.join(' ') : undefined;
}

/**
 * Compute deterministic hint and error IDs for a form control.
 *
 * @param {string} controlId
 * @returns {{ controlId: string; hintId: string; errorId: string }}
 */
export function resolveFieldIds(controlId) {
  return {
    controlId,
    hintId: `${controlId}-hint`,
    errorId: `${controlId}-error`,
  };
}

/**
 * Build WCAG 2.2 Level A ARIA attributes for a form control.
 *
 * @param {{
 *   describedBy?: string;
 *   hint?: string;
 *   error?: string;
 *   hintId?: string;
 *   errorId?: string;
 *   invalid?: boolean;
 * }} options
 * @returns {{ 'aria-invalid'?: true; 'aria-describedby'?: string }}
 */
export function getFieldA11yProps(options) {
  const hasError = Boolean(options.error) || Boolean(options.invalid);
  const describedBy = mergeDescribedBy(
    options.describedBy,
    options.error ? options.errorId : undefined,
    options.hint ? options.hintId : undefined
  );

  /** @type {{ 'aria-invalid'?: true; 'aria-describedby'?: string }} */
  const attrs = {};
  if (hasError) attrs['aria-invalid'] = true;
  if (describedBy) attrs['aria-describedby'] = describedBy;
  return attrs;
}
