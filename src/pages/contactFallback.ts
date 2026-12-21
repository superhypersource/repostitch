export interface ContactDraft {
  name: string;
  email: string;
  company: string;
  teamSize: string;
  intent: string;
  message: string;
}

export interface DirectChannel {
  icon: 'mail' | 'shield' | 'briefcase' | 'terminal';
  label: string;
  hint: string;
  href: string;
  external: boolean;
}

export const INTENT_LABELS: Record<string, string> = {
  enterprise: 'Enterprise sales',
  careers: 'Careers',
  support: 'Product support',
  security: 'Security report',
  press: 'Press & partnerships',
  default: 'General enquiry',
};

export const DIRECT_CHANNELS: readonly DirectChannel[] = [
  {
    icon: 'mail',
    label: 'hello@repostitch.dev',
    hint: 'General & sales',
    href: 'mailto:hello@repostitch.dev',
    external: false,
  },
  {
    icon: 'shield',
    label: 'security@repostitch.dev',
    hint: 'Vulnerability reports',
    href: 'mailto:security@repostitch.dev',
    external: false,
  },
  {
    icon: 'briefcase',
    label: 'careers@repostitch.dev',
    hint: 'Hiring',
    href: 'mailto:careers@repostitch.dev',
    external: false,
  },
  {
    icon: 'terminal',
    label: 'github.com/superhypersource/repostitch',
    hint: 'Issues & PRs',
    href: 'https://github.com/superhypersource/repostitch',
    external: true,
  },
];

export const MAX_MAILTO_URL_LENGTH = 1799;
const TRUNCATION_SUFFIX = '\n\n[Truncated — use "Copy message" for full text]';

export function getContactFallbackEmail(intent: string): string {
  if (intent === 'security') return 'security@repostitch.dev';
  if (intent === 'careers') return 'careers@repostitch.dev';
  return 'hello@repostitch.dev';
}

export function getIntentLabel(intent: string): string {
  return INTENT_LABELS[intent] ?? INTENT_LABELS.default;
}

export function formatContactPlainText(draft: ContactDraft): string {
  const lines = [
    `Topic: ${getIntentLabel(draft.intent)}`,
    `Name: ${draft.name.trim() || '(not provided)'}`,
    `Work email: ${draft.email.trim() || '(not provided)'}`,
  ];
  if (draft.company.trim()) {
    lines.push(`Company: ${draft.company.trim()}`);
  }
  if (draft.teamSize.trim()) {
    lines.push(`Team size: ${draft.teamSize.trim()}`);
  }
  lines.push('', draft.message.trim());
  return lines.join('\n');
}

function sliceByCodePoints(text: string, maxLength: number): string {
  if (maxLength <= 0) return '';
  const chars = Array.from(text);
  return chars.slice(0, maxLength).join('');
}

function fitEncodedText(raw: string, maxEncodedLength: number, suffix = ''): string {
  if (maxEncodedLength <= 0) return '';
  if (encodeURIComponent(raw).length <= maxEncodedLength) {
    return raw;
  }

  const suffixEncodedLength = encodeURIComponent(suffix).length;
  const budget = maxEncodedLength - suffixEncodedLength;
  if (budget <= 0) {
    return '';
  }

  const chars = Array.from(raw);
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = chars.slice(0, mid).join('');
    if (encodeURIComponent(candidate).length <= budget) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  let trimmed = chars.slice(0, low).join('').trimEnd();
  // Prefer breaking on whitespace when we keep at least 75% of the fitted prefix
  const lastSpace = trimmed.search(/\s+\S*$/);
  if (lastSpace > Math.floor(trimmed.length * 0.75)) {
    trimmed = trimmed.slice(0, lastSpace).trimEnd();
  }

  return `${trimmed}${suffix}`;
}

export function buildContactMailtoUrl(draft: ContactDraft): string {
  const to = getContactFallbackEmail(draft.intent);
  const label = getIntentLabel(draft.intent);
  const companySuffix = draft.company.trim() ? ` — ${draft.company.trim()}` : '';
  const rawSubject = `${label}${companySuffix}`;
  const subject = fitEncodedText(sliceByCodePoints(rawSubject, 160), 240);

  const prefix = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=`;
  const remainingBudget = Math.max(0, MAX_MAILTO_URL_LENGTH - prefix.length);
  const fullBody = formatContactPlainText(draft);
  const fittedBody = fitEncodedText(fullBody, remainingBudget, TRUNCATION_SUFFIX);

  return `${prefix}${encodeURIComponent(fittedBody)}`;
}
