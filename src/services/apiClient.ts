/**
 * Full-stack HTTP API client for RepoStitch (/api/v1/*).
 * Gracefully falls back when running as a static-only deployment without a backend.
 */

import type { BillingCycle, PlanId } from '../business/plans';
import { fetchWithResilience } from './httpResilience';

const SESSION_TOKEN_KEY = 'repostitch_api_token_v1';

export interface BackendOrg {
  id: string;
  name: string;
  slug: string;
  plan: PlanId;
  billingCycle: BillingCycle;
  currentPeriodEnd?: string;
  pendingPlan?: PlanId | null;
  pendingBillingCycle?: BillingCycle | null;
  seats: number;
  region: string;
  createdAt: string;
}

export interface BackendInvoice {
  id: string;
  date: string;
  amount: string;
  status: 'Paid';
  plan: PlanId;
  billingCycle: BillingCycle;
  couponCode?: string;
  paymentMethodLast4?: string;
}

export interface BackendOrgResponse {
  data: BackendOrg;
  invoices?: BackendInvoice[];
  invoice?: BackendInvoice;
}

export interface UpdateBackendOrgInput {
  name?: string;
  slug?: string;
  region?: string;
  plan?: PlanId;
  billingCycle?: BillingCycle;
  couponCode?: string;
  paymentMethodLast4?: string;
  cancelPendingDowngrade?: boolean;
}

export type ApiMutationResult<T> =
  | { ok: true; data: T }
  | { ok: false; status?: number; code?: string; error: string; networkError?: boolean };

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

export async function fetchBackendOrg(): Promise<BackendOrgResponse | null> {
  return apiFetch<BackendOrgResponse>('/org');
}

export async function updateBackendOrg(
  input: UpdateBackendOrgInput
): Promise<ApiMutationResult<BackendOrgResponse>> {
  if (typeof fetch !== 'function') {
    return { ok: false, networkError: true, error: 'Network fetch is unavailable.' };
  }
  try {
    const token = getApiSessionToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetchWithResilience('/api/v1/org', {
      method: 'PATCH',
      headers,
      body: JSON.stringify(input),
    });
    const body = (await res.json().catch(() => null)) as
      | (BackendOrgResponse & { error?: { code?: string; message?: string }; message?: string })
      | null;
    if (!res.ok) {
      const message =
        body?.error?.message ||
        body?.message ||
        `Unable to update billing settings (HTTP ${res.status}).`;
      return {
        ok: false,
        status: res.status,
        code: body?.error?.code,
        error: message,
      };
    }
    if (!body?.data) {
      return {
        ok: false,
        status: res.status,
        error: 'Unexpected response from billing server.',
      };
    }
    return { ok: true, data: body };
  } catch {
    return {
      ok: false,
      networkError: true,
      error: 'Unable to reach the billing server. Please try again.',
    };
  }
}
