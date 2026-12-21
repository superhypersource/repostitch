/**
 * Full-stack HTTP API client for RepoStitch (/api/v1/*).
 * Gracefully falls back when running as a static-only deployment without a backend.
 */

import type { BillingCycle, PlanId } from '../business/plans';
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

export interface BackendUsageMetric {
  used: number;
  limit: number | null;
}

export interface BackendUsageSnapshot {
  period: string;
  plan: PlanId;
  billingCycle: BillingCycle;
  spendLimitCents: number | null;
  projects: BackendUsageMetric;
  seats: BackendUsageMetric;
  aiGenerations: BackendUsageMetric;
  reposPerProject: BackendUsageMetric;
}

export interface BackendInvoice {
  id: string;
  number: string;
  date: string;
  amountCents: number;
  currency: string;
  status: 'paid' | 'open' | 'void';
  plan: PlanId;
  billingCycle: BillingCycle;
  spendLimitCents?: number | null;
  orgName?: string;
  customerEmail?: string;
  sessionId?: string;
}

export interface CheckoutSessionResponse {
  id: string;
  sessionId: string;
  provider: string;
  plan: 'pro' | 'team';
  billingCycle: BillingCycle;
  spendLimitCents: number;
  baseCents: number;
  proratedCreditCents: number;
  amountCents: number;
  currency: string;
  status: 'open' | 'completed';
  checkoutUrl: string;
  cancelUrl: string;
  createdAt: string;
}

export type ApiCallResult<T> =
  | { ok: true; data: T }
  | { ok: false; offline: boolean; status?: number; code?: string; error: string };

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

function buildApiHeaders(init: RequestInit): Record<string, string> {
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
  return headers;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  if (typeof fetch !== 'function') return null;
  try {
    const res = await fetchWithResilience(`/api/v1${path}`, { ...init, headers: buildApiHeaders(init) });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function apiFetchResult<T>(
  path: string,
  init: RequestInit = {}
): Promise<ApiCallResult<T>> {
  if (typeof fetch !== 'function') {
    return { ok: false, offline: true, error: 'Fetch API unavailable.' };
  }
  try {
    const res = await fetch(`/api/v1${path}`, { ...init, headers: buildApiHeaders(init) });
    const parsed = (await res.json().catch(() => null)) as
      | { data?: T; error?: { code?: string; message?: string } }
      | null;
    if (!res.ok) {
      return {
        ok: false,
        offline: false,
        status: res.status,
        code: parsed?.error?.code,
        error: parsed?.error?.message || `Request failed with HTTP ${res.status}.`,
      };
    }
    const payload = (parsed && 'data' in parsed ? parsed.data : parsed) as T;
    return { ok: true, data: payload };
  } catch {
    return { ok: false, offline: true, error: 'Backend API is unreachable.' };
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

export async function fetchBackendOrg<T>(): Promise<T | null> {
  const res = await apiFetch<{ data: T }>('/org');
  return res?.data ?? null;
}

export async function fetchBackendUsage(): Promise<BackendUsageSnapshot | null> {
  const res = await apiFetch<{ data: BackendUsageSnapshot }>('/billing/usage');
  return res?.data ?? null;
}

export async function fetchBackendInvoices(): Promise<BackendInvoice[] | null> {
  const res = await apiFetch<{ data: BackendInvoice[] }>('/billing/invoices');
  return res?.data ?? null;
}

export async function downloadBackendInvoiceReceipt(invoiceId: string): Promise<Blob | null> {
  if (typeof fetch !== 'function') return null;
  try {
    const res = await fetch(
      `/api/v1/billing/invoices/${encodeURIComponent(invoiceId)}/receipt`,
      {
        method: 'GET',
        headers: buildApiHeaders({}),
      }
    );
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

export async function createBackendCheckoutSession(input: {
  plan: 'pro' | 'team';
  billingCycle: BillingCycle;
  spendLimitDollars: number;
  idempotencyKey?: string;
  origin?: string;
}): Promise<ApiCallResult<CheckoutSessionResponse>> {
  return apiFetchResult<CheckoutSessionResponse>('/billing/checkout', {
    method: 'POST',
    headers: input.idempotencyKey ? { 'Idempotency-Key': input.idempotencyKey } : undefined,
    body: JSON.stringify(input),
  });
}

export async function downgradeBackendPlan<T>(plan: PlanId): Promise<ApiCallResult<T>> {
  return apiFetchResult<T>('/billing/downgrade', {
    method: 'POST',
    body: JSON.stringify({ plan }),
  });
}

export async function updateBackendOrg<T>(updates: {
  name?: string;
  slug?: string;
  region?: string;
  billingCycle?: BillingCycle;
  spendLimitCents?: number | null;
}): Promise<ApiCallResult<T>> {
  return apiFetchResult<T>('/org', {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
}

export async function createBackendProjectChecked<T>(input: {
  name: string;
  description: string;
  repoSlugs?: string[];
  presetId?: string;
  status?: string;
}): Promise<ApiCallResult<T>> {
  return apiFetchResult<T>('/projects', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function createBackendMember<T>(input: {
  name: string;
  email: string;
  role: string;
}): Promise<ApiCallResult<T>> {
  return apiFetchResult<T>('/org/members', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
