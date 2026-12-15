/**
 * Returns `'auto'` when the user has enabled `prefers-reduced-motion: reduce`
 * in their OS/browser settings, and `'smooth'` otherwise.
 */
export function getScrollBehavior(): ScrollBehavior {
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return 'auto';
  }
  return 'smooth';
}
