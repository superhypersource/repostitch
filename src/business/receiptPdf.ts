/**
 * Client-side PDF receipt generator for local-first billing invoices.
 * Produces a valid single-page PDF 1.4 document with built-in Type1 Helvetica fonts
 * and zero external dependencies.
 */

import type { Invoice, Organization } from '../org/orgStore';
import { PLANS } from './plans';

function sanitizePdfText(value: string): string {
  return value
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export function buildReceiptFilename(invoice: Pick<Invoice, 'id'>): string {
  const safeId = invoice.id.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  return `${safeId}-receipt.pdf`;
}

export function buildReceiptPdfString(
  invoice: Invoice,
  org: Pick<Organization, 'name' | 'slug'>,
): string {
  const planName = PLANS[invoice.plan]?.name ?? invoice.plan;
  const cycleLabel = invoice.billingCycle === 'annual' ? 'Annual' : 'Monthly';

  const lines: Array<{ text: string; font: 'F2' | 'F1'; size: number; y: number }> = [
    { text: 'RepoStitch Billing Receipt', font: 'F2', size: 20, y: 740 },
    {
      text: 'Official payment confirmation for your organization records',
      font: 'F1',
      size: 10,
      y: 720,
    },
    { text: `Invoice ID: ${invoice.id}`, font: 'F2', size: 12, y: 676 },
    { text: `Date: ${invoice.date}`, font: 'F1', size: 11, y: 654 },
    { text: `Status: ${invoice.status}`, font: 'F1', size: 11, y: 634 },
    { text: `Organization: ${org.name} (${org.slug})`, font: 'F1', size: 11, y: 598 },
    { text: `Plan: ${planName}`, font: 'F1', size: 11, y: 578 },
    { text: `Billing Cycle: ${cycleLabel}`, font: 'F1', size: 11, y: 558 },
    { text: `Amount Paid: ${invoice.amount}`, font: 'F2', size: 14, y: 516 },
    { text: 'Thank you for building with RepoStitch.', font: 'F1', size: 10, y: 468 },
  ];

  const streamCommands = [
    '0.12 0.12 0.16 rg',
    ...lines.map(
      (line) =>
        `BT /${line.font} ${line.size} Tf 56 ${line.y} Td (${sanitizePdfText(line.text)}) Tj ET`,
    ),
    '0.82 0.84 0.88 RG 0.75 w 56 704 m 556 704 l S',
    '0.82 0.84 0.88 RG 0.75 w 56 540 m 556 540 l S',
  ].join('\n');

  const encoder = new TextEncoder();
  const streamLength = encoder.encode(streamCommands).length;

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamLength} >>\nstream\n${streamCommands}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];

  for (const obj of objects) {
    offsets.push(encoder.encode(pdf).length);
    pdf += obj;
  }

  const xrefOffset = encoder.encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return pdf;
}

export function buildReceiptPdfBytes(
  invoice: Invoice,
  org: Pick<Organization, 'name' | 'slug'>,
): Uint8Array {
  return new TextEncoder().encode(buildReceiptPdfString(invoice, org));
}

export function downloadInvoiceReceipt(
  invoice: Invoice,
  org: Pick<Organization, 'name' | 'slug'>,
): string {
  const filename = buildReceiptFilename(invoice);
  const bytes = buildReceiptPdfBytes(invoice, org);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);

  return filename;
}
