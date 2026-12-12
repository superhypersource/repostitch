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

export async function fetchBackendProject<T>(id: string): Promise<T | null> {
  const res = await apiFetch<{ data: T }>(`/projects/${encodeURIComponent(id)}`);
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

export async function updateBackendProject<T>(
  id: string,
  updates: {
    name?: string;
    description?: string;
    repoSlugs?: string[];
    presetId?: string;
    status?: string;
  }
): Promise<T | null> {
  const res = await apiFetch<{ data: T }>(`/projects/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
  return res?.data ?? null;
}

export async function deleteBackendProject(id: string): Promise<boolean> {
  const res = await apiFetch<{ deleted: boolean }>(`/projects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return Boolean(res?.deleted);
}

export async function submitContactToBackend(input: {
  name: string;
  email: string;
  company?: string;
  teamSize?: string;
  intent?: string;
  message: string;
}): Promise<{ reference: string; status: string } | null> {
  return apiFetch<{ reference: string; status: string }>('/contact', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
