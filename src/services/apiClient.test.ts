import { afterEach, describe, expect, it, vi } from 'vitest';
import {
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

  it('returns confirmed result when the backend responds 201 with reference', async () => {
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
    expect(res).toEqual({ ok: true, reference: 'RS-TEST01', status: 'received' });
  });

  it('classifies HTTP 422 validation errors and preserves server message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 422,
        json: async () => ({
          error: {
            code: 'validation_error',
            message: 'Name, valid email, and message are required.',
          },
        }),
      })
    );
    const res = await submitContactToBackend({
      name: 'Ada',
      email: 'ada@acme.dev',
      message: 'Hello',
    });
    expect(res).toEqual({
      ok: false,
      kind: 'validation',
      httpStatus: 422,
      message: 'Name, valid email, and message are required.',
    });
  });

  it('classifies HTTP 500 responses as http_error and preserves server message when present', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({
          error: {
            code: 'internal_error',
            message: 'Contact store is temporarily unavailable.',
          },
        }),
      })
    );
    const res = await submitContactToBackend({
      name: 'Ada',
      email: 'ada@acme.dev',
      message: 'Hello',
    });
    expect(res).toEqual({
      ok: false,
      kind: 'http_error',
      httpStatus: 500,
      message: 'Contact store is temporarily unavailable.',
    });
  });

  it('classifies aborted or rejected fetch calls as network_error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const res = await submitContactToBackend({
      name: 'Ada',
      email: 'ada@acme.dev',
      message: 'Hello',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.kind).toBe('network_error');
      expect(res.message).toMatch(/unreachable/i);
    }
  });

  it('classifies 404/405 and non-JSON static host 200 responses as backend_unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 405,
        json: async () => {
          throw new SyntaxError('Unexpected token <');
        },
      })
    );
    const res405 = await submitContactToBackend({
      name: 'Ada',
      email: 'ada@acme.dev',
      message: 'Hello',
    });
    expect(res405.ok).toBe(false);
    if (!res405.ok) {
      expect(res405.kind).toBe('backend_unavailable');
      expect(res405.httpStatus).toBe(405);
    }

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError('Unexpected token < in JSON');
        },
      })
    );
    const resStaticHtml = await submitContactToBackend({
      name: 'Ada',
      email: 'ada@acme.dev',
      message: 'Hello',
    });
    expect(resStaticHtml.ok).toBe(false);
    if (!resStaticHtml.ok) {
      expect(resStaticHtml.kind).toBe('backend_unavailable');
      expect(resStaticHtml.httpStatus).toBe(200);
    }
  });

  it('rejects 201 responses missing a non-empty reference as backend_unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({ reference: '   ', status: 'received' }),
      })
    );
    const res = await submitContactToBackend({
      name: 'Ada',
      email: 'ada@acme.dev',
      message: 'Hello',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.kind).toBe('backend_unavailable');
    }
  });
});
