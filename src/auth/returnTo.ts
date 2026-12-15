export type AuthIntent = 'save';

const FALLBACK_ORIGIN = 'https://repostitch.local';
const DEFAULT_RETURN_TO = '/dashboard';

/**
 * Validates a `returnTo` redirect target so only same-origin relative paths
 * starting with a single `/` are permitted. Rejects external URLs, protocol-relative
 * URLs (`//evil.com`), backslash tricks (`/\evil.com`), and control characters.
 */
export function validateReturnTo(
  raw: string | null | undefined,
  fallback: string = DEFAULT_RETURN_TO
): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return fallback;
  if (trimmed.includes('\\') || /[\x00-\x1f\x7f]/.test(trimmed)) return fallback;

  try {
    const parsed = new URL(trimmed, FALLBACK_ORIGIN);
    if (parsed.origin !== FALLBACK_ORIGIN) return fallback;
    if (!parsed.pathname.startsWith('/') || parsed.pathname.startsWith('//')) return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

export function normalizeAuthIntent(raw: string | null | undefined): AuthIntent | null {
  return raw === 'save' ? 'save' : null;
}

/**
 * Builds the post-authentication redirect URL from optional `returnTo` and `intent`
 * parameters. If `returnTo` is missing or invalid, falls back safely to `/dashboard`
 * without attaching `intent`.
 */
export function buildPostAuthRedirect(
  returnTo: string | null | undefined,
  intent: string | null | undefined,
  fallback: string = DEFAULT_RETURN_TO
): string {
  const validated = validateReturnTo(returnTo, '');
  if (!validated) {
    return validateReturnTo(fallback, DEFAULT_RETURN_TO);
  }

  const validIntent = normalizeAuthIntent(intent);
  if (!validIntent) {
    return validated;
  }

  const parsed = new URL(validated, FALLBACK_ORIGIN);
  parsed.searchParams.set('intent', validIntent);
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

/**
 * Preserves safe `returnTo`, `intent`, and `plan` query parameters when switching
 * between `/signup` and `/login`.
 */
export function buildAuthSwitchUrl(
  targetPath: '/login' | '/signup',
  currentParams: URLSearchParams
): string {
  const next = new URLSearchParams();
  const safeReturnTo = validateReturnTo(currentParams.get('returnTo'), '');
  if (safeReturnTo) {
    next.set('returnTo', safeReturnTo);
  }
  const intent = normalizeAuthIntent(currentParams.get('intent'));
  if (intent) {
    next.set('intent', intent);
  }
  const plan = currentParams.get('plan');
  if (plan === 'free' || plan === 'pro' || plan === 'team') {
    next.set('plan', plan);
  }
  const qs = next.toString();
  return qs ? `${targetPath}?${qs}` : targetPath;
}

/**
 * Computes 1–2 uppercase initials from a user's display name.
 */
export function getUserInitials(name: string | null | undefined): string {
  if (!name) return 'U';
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
