/**
 * Full-stack HTTP API client for RepoStitch (/api/v1/*).
 * Gracefully falls back when running as a static-only deployment without a backend.
 */

import { fetchWithResilience } from './httpResilience';

const SESSION_TOKEN_KEY = 'repostitch_api_token_v1';

export interface BackendHealth {
  status: string;
  service: string;
  version: string;
  storage: 'file' | 'memory';
  uptime_s: number;
  counts: {
    projects: number;
    builds: number;
    members: number;
    audit: number;
  };
}

export function getApiSessionToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(SESSION_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setApiSessionToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) window.localStorage.setItem(SESSION_TOKEN_KEY, token);
    else window.localStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: string; networkError?: boolean };

export class ApiClientError extends Error {
  status: number;
  networkError: boolean;

  constructor(message: string, status: number, networkError = false) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.networkError = networkError;
  }
}

function toUserFriendlyApiError(status: number, serverMessage?: string): string {
  const cleaned = serverMessage?.trim();
  if (cleaned && status >= 400 && status < 500 && cleaned.length <= 200 && !/\bstack\b|Error:/i.test(cleaned)) {
    return cleaned;
  }
  if (status === 401 || status === 403) {
    return 'Your session could not be verified. Please sign in again and retry.';
  }
  if (status === 429) {
    return 'Too many requests right now. Please wait a moment and try again.';
  }
  if (status >= 500) {
    return 'The service is temporarily unavailable. Please try again in a moment.';
  }
  return 'We could not complete your request right now. Please try again.';
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  if (typeof fetch !== 'function') {
    return {
      ok: false,
      status: 0,
      error: 'Network requests are unavailable in this environment.',
      networkError: true,
    };
  }
  try {
    const token = getApiSessionToken();
    const headers: Record<string, string> = {
      ...((init.headers as Record<string, string>) ?? {}),
    };
    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (init.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetchWithResilience(`/api/v1${path}`, { ...init, headers });
    if (!res.ok) {
      let serverMessage: string | undefined;
      try {
        const body = (await res.json()) as { error?: unknown; message?: unknown };
        if (typeof body?.error === 'string') serverMessage = body.error;
        else if (typeof body?.message === 'string') serverMessage = body.message;
      } catch {
        // Non-JSON error body; fall back to plain-language message
      }
      return {
        ok: false,
        status: res.status,
        error: toUserFriendlyApiError(res.status, serverMessage),
      };
    }
    const data = (await res.json()) as T;
    return { ok: true, status: res.status, data };
  } catch {
    return {
      ok: false,
      status: 0,
      error: 'Unable to reach the server. Check your connection and try again.',
      networkError: true,
    };
  }
}

export async function checkBackendHealth(): Promise<BackendHealth | null> {
  const res = await apiFetch<BackendHealth>('/health');
  return res.ok ? res.data : null;
}

export async function loginWithBackend(input: { email: string; password: string }) {
  const res = await apiFetch<{ token: string; user: { id: string; name: string; email: string } }>(
    '/auth/login',
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  if (res.ok && res.data.token) setApiSessionToken(res.data.token);
  return res.ok ? res.data : null;
}

export async function signupWithBackend(input: {
  name: string;
  email: string;
  password: string;
  plan?: string;
}) {
  const res = await apiFetch<{ token: string; user: { id: string; name: string; email: string } }>(
    '/auth/signup',
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  if (res.ok && res.data.token) setApiSessionToken(res.data.token);
  return res.ok ? res.data : null;
}

export async function logoutBackend(): Promise<void> {
  await apiFetch('/auth/logout', { method: 'POST' });
  setApiSessionToken(null);
}

export async function fetchBackendProjects<T>(): Promise<T[] | null> {
  const res = await apiFetch<{ data: T[] }>('/projects');
  return res.ok ? res.data.data : null;
}

export async function createBackendProject<T>(input: {
  name: string;
  description: string;
  repoSlugs?: string[];
  presetId?: string;
  status?: string;
}): Promise<T | null> {
  const res = await apiFetch<{ data: T }>('/projects', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.ok ? res.data.data : null;
}

export async function deleteBackendProject(id: string): Promise<boolean> {
  const res = await apiFetch<{ deleted: boolean }>(`/projects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return res.ok && Boolean(res.data.deleted);
}

export async function submitContactToBackend(input: {
  name: string;
  email: string;
  company?: string;
  teamSize?: string;
  intent?: string;
  message: string;
}): Promise<{ reference: string; status: string }> {
  const res = await apiFetch<{ reference: string; status: string }>('/contact', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new ApiClientError(res.error, res.status, Boolean(res.networkError));
  }
  return res.data;
}
