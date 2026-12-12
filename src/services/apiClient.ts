/**
 * Full-stack HTTP API client for RepoStitch (/api/v1/*).
 * Returns structured status and error codes on non-OK HTTP responses,
 * and distinguishes network-unreachable failures for static-only fallback.
 */

import type { PlanId } from '../business/plans';
import { fetchWithResilience } from './httpResilience';

export const SESSION_TOKEN_KEY = 'repostitch_api_token_v1';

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

export interface BackendUser {
  id: string;
  orgId?: string;
  name: string;
  email: string;
  provider?: 'email' | 'github' | 'google';
  plan?: PlanId;
  createdAt?: string;
}

export interface BackendOrgPayload {
  id: string;
  name: string;
  slug: string;
  plan: PlanId;
  billingCycle: 'monthly' | 'annual';
  seats: number;
  aiCreditsUsed?: number;
  region: string;
  createdAt: string;
  sso: {
    enabled: boolean;
    enforced: boolean;
    provider: 'saml' | 'oidc';
    domain: string;
    metadataUrl: string;
  };
  scim: {
    enabled: boolean;
    endpoint: string;
    token?: string;
  };
}

export interface BackendAuthResponse {
  token: string;
  user: BackendUser;
  org?: BackendOrgPayload;
}

export type ApiResult<T> =
  | {
      ok: true;
      status: number;
      data: T;
    }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
      networkError: boolean;
    };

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

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  if (typeof fetch !== 'function') {
    return {
      ok: false,
      status: 0,
      code: 'network_error',
      message: 'Backend API is unavailable in this environment.',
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
    const status = typeof res.status === 'number' ? res.status : res.ok ? 200 : 500;
    if (!res.ok) {
      let code = 'http_error';
      let message = `Request failed with status ${status}.`;
      try {
        const parsed = (await res.json()) as {
          error?: { code?: string; message?: string };
        };
        if (parsed?.error?.code) code = parsed.error.code;
        if (parsed?.error?.message) message = parsed.error.message;
      } catch {
        // non-JSON error body
      }
      return {
        ok: false,
        status,
        code,
        message,
        networkError: false,
      };
    }
    const data = (await res.json()) as T;
    return { ok: true, status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      code: 'network_error',
      message: err instanceof Error ? err.message : 'Unable to reach the backend server.',
      networkError: true,
    };
  }
}

export async function checkBackendHealth(): Promise<BackendHealth | null> {
  const res = await apiFetch<BackendHealth>('/health');
  return res.ok ? res.data : null;
}

export async function loginWithBackend(input: {
  email: string;
  password: string;
}): Promise<ApiResult<BackendAuthResponse>> {
  const res = await apiFetch<BackendAuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (res.ok && res.data.token) {
    setApiSessionToken(res.data.token);
  }
  return res;
}

export async function signupWithBackend(input: {
  name: string;
  email: string;
  password: string;
  plan?: string;
}): Promise<ApiResult<BackendAuthResponse>> {
  const res = await apiFetch<BackendAuthResponse>('/auth/signup', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (res.ok && res.data.token) {
    setApiSessionToken(res.data.token);
  }
  return res;
}

export async function logoutBackend(): Promise<void> {
  await apiFetch('/auth/logout', { method: 'POST' });
  setApiSessionToken(null);
}

export async function fetchBackendProjectsResult<T>(): Promise<ApiResult<T[]>> {
  const res = await apiFetch<{ data: T[] }>('/projects');
  if (!res.ok) return res;
  return { ok: true, status: res.status, data: res.data.data };
}

export async function fetchBackendProjects<T>(): Promise<T[] | null> {
  const res = await fetchBackendProjectsResult<T>();
  return res.ok ? res.data : null;
}

export async function fetchBackendOrg(): Promise<ApiResult<BackendOrgPayload>> {
  const res = await apiFetch<{ data: BackendOrgPayload }>('/org');
  if (!res.ok) return res;
  return { ok: true, status: res.status, data: res.data.data };
}

export async function updateBackendOrg(updates: {
  name?: string;
  slug?: string;
  region?: string;
  plan?: PlanId;
  billingCycle?: 'monthly' | 'annual';
}): Promise<ApiResult<BackendOrgPayload>> {
  const res = await apiFetch<{ data: BackendOrgPayload }>('/org', {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
  if (!res.ok) return res;
  return { ok: true, status: res.status, data: res.data.data };
}

export async function fetchBackendMembers<T>(): Promise<ApiResult<T[]>> {
  const res = await apiFetch<{ data: T[] }>('/org/members');
  if (!res.ok) return res;
  return { ok: true, status: res.status, data: res.data.data };
}

export async function fetchBackendApiKeys<T>(): Promise<ApiResult<T[]>> {
  const res = await apiFetch<{ data: T[] }>('/api-keys');
  if (!res.ok) return res;
  return { ok: true, status: res.status, data: res.data.data };
}

export async function fetchBackendAudit<T>(): Promise<ApiResult<T[]>> {
  const res = await apiFetch<{ data: T[] }>('/audit');
  if (!res.ok) return res;
  return { ok: true, status: res.status, data: res.data.data };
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
}): Promise<{ reference: string; status: string } | null> {
  const res = await apiFetch<{ reference: string; status: string }>('/contact', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.ok ? res.data : null;
}
