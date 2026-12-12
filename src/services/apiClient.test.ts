import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkBackendHealth,
  createBackendCheckoutSession,
  createBackendProject,
  fetchBackendInvoices,
  fetchBackendUsage,
  submitContactToBackend,
} from './apiClient';
import { buildReceiptPdfBytes } from './receiptPdf';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiClient graceful fallback and requests', () => {
  it('returns null when the backend is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));
    expect(await checkBackendHealth()).toBeNull();
    expect(await createBackendProject({ name: 'Test', description: '' })).toBeNull();
    expect(await fetchBackendUsage()).toBeNull();
    expect(await fetchBackendInvoices()).toBeNull();

    const checkout = await createBackendCheckoutSession({
      plan: 'pro',
      billingCycle: 'monthly',
      spendLimitDollars: 50,
    });
    expect(checkout.ok).toBe(false);
    if (!checkout.ok) {
      expect(checkout.offline).toBe(true);
    }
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

  it('surfaces structured HTTP 4xx errors from billing checkout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 422,
        json: async () => ({
          error: {
            code: 'validation_error',
            message: 'A monthly spending limit of at least $19 is required before checkout.',
          },
        }),
      })
    );
    const checkout = await createBackendCheckoutSession({
      plan: 'pro',
      billingCycle: 'monthly',
      spendLimitDollars: 5,
    });
    expect(checkout.ok).toBe(false);
    if (!checkout.ok) {
      expect(checkout.offline).toBe(false);
      expect(checkout.status).toBe(422);
      expect(checkout.code).toBe('validation_error');
    }
  });

  it('generates a valid PDF-1.4 receipt document client-side for offline fallback', () => {
    const bytes = buildReceiptPdfBytes({
      id: 'INV-2026-099',
      date: '2026-12-11',
      amountCents: 1900,
      currency: 'usd',
      status: 'paid',
      plan: 'pro',
      billingCycle: 'monthly',
      spendLimitCents: 5000,
      orgName: 'Acme Labs',
    });
    const text = new TextDecoder().decode(bytes);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('INV-2026-099');
    expect(text).toContain('$19.00');
    expect(text).toContain('$50.00/month');
    expect(text.trim().endsWith('%%EOF')).toBe(true);
  });
});
