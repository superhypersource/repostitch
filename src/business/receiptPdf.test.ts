import { describe, expect, it } from 'vitest';
import type { Invoice } from '../org/orgStore';
import { buildReceiptFilename, buildReceiptPdfBytes, buildReceiptPdfString } from './receiptPdf';

describe('receiptPdf', () => {
  const sampleInvoice: Invoice = {
    id: 'INV-2026-012',
    date: '2026-12-01',
    amount: '$390.00',
    status: 'Paid',
    plan: 'team',
    billingCycle: 'annual',
  };

  it('builds a clean lowercase pdf filename', () => {
    expect(buildReceiptFilename(sampleInvoice)).toBe('inv-2026-012-receipt.pdf');
  });

  it('generates a valid PDF 1.4 document containing all required receipt fields', () => {
    const pdf = buildReceiptPdfString(sampleInvoice, {
      name: 'Acme Labs',
      slug: 'acme-labs',
    });

    expect(pdf.startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(pdf).toContain('xref\n0 7\n');
    expect(pdf).toContain('Invoice ID: INV-2026-012');
    expect(pdf).toContain('Organization: Acme Labs \\(acme-labs\\)');
    expect(pdf).toContain('Plan: Team');
    expect(pdf).toContain('Billing Cycle: Annual');
    expect(pdf).toContain('Date: 2026-12-01');
    expect(pdf).toContain('Amount Paid: $390.00');
  });

  it('escapes parentheses and backslashes in organization names', () => {
    const pdf = buildReceiptPdfString(
      { ...sampleInvoice, plan: 'pro', billingCycle: 'monthly', amount: '$19.00' },
      { name: 'Acme (US\\West)', slug: 'acme-us' },
    );

    expect(pdf).toContain('Organization: Acme \\(US\\\\West\\) \\(acme-us\\)');
    expect(pdf).toContain('Plan: Pro');
    expect(pdf).toContain('Billing Cycle: Monthly');
    expect(pdf).toContain('Amount Paid: $19.00');
  });

  it('encodes receipt PDF to Uint8Array bytes', () => {
    const bytes = buildReceiptPdfBytes(sampleInvoice, { name: 'Acme Labs', slug: 'acme-labs' });
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.byteLength).toBeGreaterThan(400);
    const decoded = new TextDecoder().decode(bytes);
    expect(decoded.startsWith('%PDF-1.4\n')).toBe(true);
  });
});
