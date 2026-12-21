/**
 * Zero-dependency PDF-1.4 receipt generator for billing invoices.
 * Used for local-first static deployments when the Node.js API server is offline.
 */

export interface ReceiptInvoice {
  id: string;
  number?: string;
  date: string;
  amountCents: number;
  currency?: string;
  status: string;
  plan?: string;
  billingCycle?: string;
  spendLimitCents?: number | null;
  orgName?: string;
  customerEmail?: string;
}

function escapePdfText(text: string): string {
  return String(text)
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export function formatCurrencyCents(cents: number, currency = 'usd'): string {
  const dollars = (cents / 100).toFixed(2);
  return currency.toLowerCase() === 'usd' ? `$${dollars}` : `${dollars} ${currency.toUpperCase()}`;
}

export function buildReceiptPdfBytes(invoice: ReceiptInvoice): Uint8Array {
  const invoiceNo = invoice.number || invoice.id;
  const amount = formatCurrencyCents(invoice.amountCents, invoice.currency || 'usd');
  const spendCap =
    typeof invoice.spendLimitCents === 'number'
      ? `${formatCurrencyCents(invoice.spendLimitCents, invoice.currency || 'usd')}/month`
      : 'Not configured';

  const lines = [
    'REPOSTITCH BILLING RECEIPT',
    '------------------------------------------------------------',
    `Invoice ID:      ${invoiceNo}`,
    `Date:            ${invoice.date}`,
    `Status:          ${String(invoice.status).toUpperCase()}`,
    `Organization:    ${invoice.orgName || 'Acme Labs'}`,
    ...(invoice.customerEmail ? [`Customer Email:  ${invoice.customerEmail}`] : []),
    `Plan:            ${invoice.plan ? invoice.plan.toUpperCase() : 'PRO'} (${invoice.billingCycle || 'monthly'})`,
    `Monthly Cap:     ${spendCap}`,
    '------------------------------------------------------------',
    `Amount Paid:     ${amount}`,
    '------------------------------------------------------------',
    'Thank you for building with RepoStitch.',
    'Support: billing@repostitch.dev',
  ];

  const streamCommands = [
    'BT',
    '/F1 12 Tf',
    '54 740 Td',
    '18 TL',
    ...lines.map((line, index) => `${index === 0 ? '' : 'T* '}(${escapePdfText(line)}) Tj`),
    'ET',
  ].join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
    `5 0 obj\n<< /Length ${streamCommands.length} >>\nstream\n${streamCommands}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
