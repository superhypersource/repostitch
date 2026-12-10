/**
 * Keyboard-first skip link. Hidden until focused, then jumps past the header
 * and navigation straight to the page's <main> landmark.
 */
export function SkipLink() {
  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:inline-flex focus:items-center focus:px-4 focus:py-2 focus:rounded focus:bg-surface focus:text-on-surface focus:border focus:border-primary focus:shadow-lg focus:font-label focus:text-label-lg focus:outline-none focus:ring-2 focus:ring-primary"
    >
      Skip to content
    </a>
  );
}
