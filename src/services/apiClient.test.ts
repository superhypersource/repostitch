import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  apiFetch,
  checkBackendHealth,
  createBackendProject,
  signupWithBackend,
  submitContactToBackend,
} from './apiClient';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiClient structured errors, graceful fallback, and requests', () => {
  it('returns null from convenience wrappers and networkError from apiFetch when backend is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));
    expect(await checkBackendHealth()).toBeNull();
    expect(await createBackendProject({ name: 'Test', description: '' })).toBeNull();

    const structured = await apiFetch('/projects');
    expect(structured.ok).toBe(false);
    if (!structured.ok) {
      expect(structured.networkError).toBe(true);
      expect(structured.status).toBe(0);
      expect(structured.code).toBe('network_error');
    }
  });

  it('returns structured HTTP status and error code on 4xx/5xx responses instead of null', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: async () => ({
          error: {
            code: 'conflict',
            message: 'An account with this email already exists.',
          },
        }),
      })
    );

    const res = await signupWithBackend({
      name: 'Ada',
      email: 'ada@acme.dev',
      password: 'password123',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.networkError).toBe(false);
      expect(res.status).toBe(409);
      expect(res.code).toBe('conflict');
      expect(res.message).toBe('An account with this email already exists.');
    }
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
});
