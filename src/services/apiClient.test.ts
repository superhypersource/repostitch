import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkBackendHealth,
  createBackendProject,
  fetchBackendOrg,
  submitContactToBackend,
  updateBackendOrg,
} from './apiClient';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiClient graceful fallback and requests', () => {
  it('returns null when the backend is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));
    expect(await checkBackendHealth()).toBeNull();
    expect(await createBackendProject({ name: 'Test', description: '' })).toBeNull();
    expect(await fetchBackendOrg()).toBeNull();
  });

  it('returns parsed response when the backend responds 200/201', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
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

  it('fetches and updates org billing state and surfaces HTTP errors on PATCH /v1/org', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: {
            id: 'org_acme',
            name: 'Acme Labs',
            slug: 'acme-labs',
            plan: 'pro',
            billingCycle: 'monthly',
            seats: 5,
            region: 'us-east-1',
            createdAt: '2026-01-01T00:00:00.000Z',
          },
          invoices: [],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            id: 'org_acme',
            name: 'Acme Labs',
            slug: 'acme-labs',
            plan: 'team',
            billingCycle: 'annual',
            seats: 25,
            region: 'us-east-1',
            createdAt: '2026-01-01T00:00:00.000Z',
          },
          invoices: [
            {
              id: 'INV-2026-0001-AB12',
              date: '2026-12-11',
              amount: '$390.00',
              status: 'Paid',
              plan: 'team',
              billingCycle: 'annual',
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: async () => ({
          error: {
            code: 'enterprise_contact_required',
            message: 'Enterprise plans require sales approval.',
          },
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const fetched = await fetchBackendOrg();
    expect(fetched?.data.plan).toBe('pro');
    expect(fetched?.invoices).toEqual([]);

    const upgraded = await updateBackendOrg({ plan: 'team', billingCycle: 'annual' });
    expect(upgraded.ok).toBe(true);
    if (upgraded.ok) {
      expect(upgraded.data.data.plan).toBe('team');
      expect(upgraded.data.invoices).toHaveLength(1);
    }

    const forbidden = await updateBackendOrg({ plan: 'enterprise', billingCycle: 'annual' });
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) {
      expect(forbidden.status).toBe(403);
      expect(forbidden.error).toContain('sales approval');
    }
  });
});
