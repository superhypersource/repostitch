/**
 * Shared Form Accessibility Contract (WCAG 2.2 Level A)
 * Mirrors @superhypersource/form-a11y-contract core helpers with strict TypeScript types.
 */

export function mergeDescribedBy(
  ...values: Array<string | false | null | undefined>
): string | undefined {
  const seen = new Set<string>();
  const ordered: string[] = [];

  for (const value of values) {
    if (!value) continue;
    for (const token of value.trim().split(/\s+/)) {
      if (!token || seen.has(token)) continue;
      seen.add(token);
      ordered.push(token);
    }
  }

  return ordered.length > 0 ? ordered.join(' ') : undefined;
}

export interface FieldIds {
  controlId: string;
  hintId: string;
  errorId: string;
}

export function resolveFieldIds(controlId: string): FieldIds {
  return {
    controlId,
    hintId: `${controlId}-hint`,
    errorId: `${controlId}-error`,
  };
}
