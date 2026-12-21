import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiClientError,
  apiFetch,
  checkBackendHealth,
  createBackendProject,
  submitContactToBackend,
} from './apiClient';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiClient graceful fallback and requests', () => {
  it('returns null when the backend is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));
    expect(await checkBackendHealth()).toBeNull();
    expect(await createBackendProject({ name: 'Test', description: '' })).toBeNull();
  });

  it('returns parsed response when the backend responds 200/201', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({ reference: 'RS-TEST01', status: 'received' }),
      })
    );
    const res = await submitContactToBackend({
      name: 'Ada',
      email: 'ada@acme.dev',
      message: 'Hello',
    });
    expect(res).toEqual({ reference: 'RS-TEST01', status: 'received' });
  });

  it('returns structured error result from apiFetch on 500 responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({ error: 'Internal database stack trace' }),
      })
    );

    const res = await apiFetch('/contact', { method: 'POST' });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(500);
      expect(res.error).not.toMatch(/stack|500|Internal/i);
    }
  });

  it('returns structured network error result from apiFetch on network failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const res = await apiFetch('/contact', { method: 'POST' });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(0);
      expect(res.networkError).toBe(true);
      expect(res.error).toMatch(/connection|server/i);
    }
  });

  it('throws ApiClientError from submitContactToBackend on 500 or network error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({ error: 'Server failure' }),
      })
    );

    await expect(
      submitContactToBackend({
        name: 'Ada',
        email: 'ada@acme.dev',
        message: 'Hello',
      })
    ).rejects.toBeInstanceOf(ApiClientError);
  });
});
