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

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  if (typeof fetch !== 'function') return null;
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
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function checkBackendHealth(): Promise<BackendHealth | null> {
  return apiFetch<BackendHealth>('/health');
}

export async function loginWithBackend(input: { email: string; password: string }) {
  const res = await apiFetch<{ token: string; user: { id: string; name: string; email: string } }>(
    '/auth/login',
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  if (res?.token) setApiSessionToken(res.token);
  return res;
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
  if (res?.token) setApiSessionToken(res.token);
  return res;
}

export async function logoutBackend(): Promise<void> {
  await apiFetch('/auth/logout', { method: 'POST' });
  setApiSessionToken(null);
}

export async function fetchBackendProjects<T>(): Promise<T[] | null> {
  const res = await apiFetch<{ data: T[] }>('/projects');
  return res?.data ?? null;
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
  return res?.data ?? null;
}

export async function deleteBackendProject(id: string): Promise<boolean> {
  const res = await apiFetch<{ deleted: boolean }>(`/projects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return Boolean(res?.deleted);
}

export interface ContactSubmissionInput {
  name: string;
  email: string;
  company?: string;
  teamSize?: string;
  intent?: string;
  message: string;
}

export type ContactSubmissionErrorKind =
  | 'validation'
  | 'http_error'
  | 'network_error'
  | 'backend_unavailable';

export type ContactSubmissionResult =
  | {
      ok: true;
      reference: string;
      status: string;
    }
  | {
      ok: false;
      kind: ContactSubmissionErrorKind;
      message: string;
      httpStatus?: number;
    };

function extractServerErrorMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as { error?: unknown; message?: unknown };
  if (record.error && typeof record.error === 'object') {
    const nestedMessage = (record.error as { message?: unknown }).message;
    if (typeof nestedMessage === 'string' && nestedMessage.trim().length > 0) {
      return nestedMessage.trim();
    }
  }
  if (typeof record.message === 'string' && record.message.trim().length > 0) {
    return record.message.trim();
  }
  return null;
}

export async function submitContactToBackend(
  input: ContactSubmissionInput
): Promise<ContactSubmissionResult> {
  if (typeof fetch !== 'function') {
    return {
      ok: false,
      kind: 'backend_unavailable',
      message: 'The contact service is currently unavailable. Your message is still here.',
    };
  }

  const token = getApiSessionToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetchWithResilience('/api/v1/contact', {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
  } catch {
    return {
      ok: false,
      kind: 'network_error',
      message: 'The contact service is currently unreachable. Your message is still here.',
    };
  }

  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  const serverMessage = extractServerErrorMessage(payload);

  if (res.status === 404 || res.status === 405 || res.status === 501) {
    return {
      ok: false,
      kind: 'backend_unavailable',
      httpStatus: res.status,
      message:
        serverMessage ??
        'The contact service is not available on this host. Your message is still here.',
    };
  }

  if (res.status === 400 || res.status === 422) {
    return {
      ok: false,
      kind: 'validation',
      httpStatus: res.status,
      message: serverMessage ?? 'Please check the required fields and try again.',
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      kind: 'http_error',
      httpStatus: res.status,
      message:
        serverMessage ??
        'The contact service could not accept your message right now. Your message is still here.',
    };
  }

  if (payload && typeof payload === 'object') {
    const record = payload as { reference?: unknown; status?: unknown };
    if (typeof record.reference === 'string' && record.reference.trim().length > 0) {
      const status =
        typeof record.status === 'string' && record.status.trim().length > 0
          ? record.status.trim()
          : 'received';
      return {
        ok: true,
        reference: record.reference.trim(),
        status,
      };
    }
  }

  return {
    ok: false,
    kind: 'backend_unavailable',
    httpStatus: res.status,
    message: 'The contact service did not confirm delivery. Your message is still here.',
  };
}
