/**
 * Plans, pricing & entitlements.
 * Single source of truth for the commercial model (open-core + enterprise).
 */

export type PlanId = 'free' | 'pro' | 'team' | 'enterprise';

export type BillingCycle = 'monthly' | 'annual';

export interface Entitlements {
  /** Max projects (Infinity = unlimited) */
  projects: number;
  /** Max seats / members (Infinity = unlimited) */
  seats: number;
  /** Max repos per stitched project */
  reposPerProject: number;
  /** AI generations per month (Infinity = unlimited) */
  aiGenerationsPerMonth: number;
  privateRepos: boolean;
  ssoSaml: boolean;
  scim: boolean;
  auditLogs: boolean;
  selfHosted: boolean;
  prioritySupport: boolean;
  customDomain: boolean;
  sla: string;
}

export interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  priceMonthly: number | null;
  priceAnnual: number | null;
  cta: string;
  href: string;
  highlighted?: boolean;
  badge?: string;
  entitlements: Entitlements;
  features: string[];
}

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: 'free',
    name: 'Free',
    tagline: 'Everything you need to stitch your first product.',
    priceMonthly: 0,
    priceAnnual: 0,
    cta: 'Start free',
    href: '/signup',
    entitlements: {
      projects: 3,
      seats: 1,
      reposPerProject: 3,
      aiGenerationsPerMonth: 25,
      privateRepos: false,
      ssoSaml: false,
      scim: false,
      auditLogs: false,
      selfHosted: false,
      prioritySupport: false,
      customDomain: false,
      sla: 'Community',
    },
    features: [
      'Up to 3 projects',
      '3 repos per stitch',
      '25 AI generations / month',
      'Public repositories',
      'Live browser sandbox',
      'Export to zip',
      'Community support',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    tagline: 'For independent builders shipping real products.',
    priceMonthly: 19,
    priceAnnual: 190,
    cta: 'Start Pro trial',
    href: '/signup?plan=pro',
    badge: 'Most popular',
    highlighted: true,
    entitlements: {
      projects: Infinity,
      seats: 1,
      reposPerProject: 10,
      aiGenerationsPerMonth: 500,
      privateRepos: true,
      ssoSaml: false,
      scim: false,
      auditLogs: false,
      selfHosted: false,
      prioritySupport: false,
      customDomain: true,
      sla: 'Community',
    },
    features: [
      'Unlimited projects',
      'Up to 10 repos per stitch',
      '500 AI generations / month',
      'Private repositories',
      'Custom domain previews',
      'Priority AI queue',
      'Export & share links',
    ],
  },
  team: {
    id: 'team',
    name: 'Team',
    tagline: 'Collaborate across repos, environments and people.',
    priceMonthly: 39,
    priceAnnual: 390,
    cta: 'Start Team trial',
    href: '/signup?plan=team',
    entitlements: {
      projects: Infinity,
      seats: 25,
      reposPerProject: 25,
      aiGenerationsPerMonth: 2000,
      privateRepos: true,
      ssoSaml: false,
      scim: false,
      auditLogs: true,
      selfHosted: false,
      prioritySupport: true,
      customDomain: true,
      sla: '99.9% uptime',
    },
    features: [
      'Everything in Pro',
      'Up to 25 seats',
      '25 repos per stitch',
      'Shared team workspace',
      'Role-based access control',
      'Audit log (90 days)',
      'Priority support',
    ],
  },
  enterprise: {
    id: 'enterprise',
    name: 'Enterprise',
    tagline: 'Self-hosted, SSO, audit and a real SLA.',
    priceMonthly: null,
    priceAnnual: null,
    cta: 'Talk to sales',
    href: '/contact?intent=enterprise',
    badge: 'Open-core',
    entitlements: {
      projects: Infinity,
      seats: Infinity,
      reposPerProject: 50,
      aiGenerationsPerMonth: Infinity,
      privateRepos: true,
      ssoSaml: true,
      scim: true,
      auditLogs: true,
      selfHosted: true,
      prioritySupport: true,
      customDomain: true,
      sla: '99.95% + support SLA',
    },
    features: [
      'Everything in Team',
      'Unlimited seats',
      'SAML / OIDC single sign-on',
      'SCIM 2.0 provisioning',
      'Unlimited audit retention',
      'Self-hosted & air-gapped',
      'Dedicated success manager',
      '99.95% uptime SLA',
    ],
  },
};

export const PLAN_ORDER: PlanId[] = ['free', 'pro', 'team', 'enterprise'];

export function getPlan(id: PlanId): Plan {
  return PLANS[id];
}

export function isUnlimited(value: number): boolean {
  return value === Infinity;
}

export function formatLimit(value: number): string {
  return isUnlimited(value) ? 'Unlimited' : String(value);
}

export function formatPrice(plan: Plan, cycle: BillingCycle): string {
  const price = cycle === 'monthly' ? plan.priceMonthly : plan.priceAnnual;
  if (price === null) return 'Custom';
  if (price === 0) return '$0';
  return `$${price}`;
}

export function formatPriceSuffix(plan: Plan, cycle: BillingCycle): string {
  if (plan.priceMonthly === null) return 'annual billing';
  if (plan.priceMonthly === 0) return 'forever';
  return cycle === 'monthly' ? '/ month' : '/ year';
}

/** Annual plans save ~2 months. */
export function annualSavingsPercent(plan: Plan): number {
  if (!plan.priceMonthly || !plan.priceAnnual) return 0;
  return Math.round((1 - plan.priceAnnual / (plan.priceMonthly * 12)) * 100);
}

export type EntitlementKey = keyof Entitlements;

export function planHasFeature(planId: PlanId, feature: EntitlementKey): boolean {
  const value = PLANS[planId].entitlements[feature];
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value > 0;
  return value.trim().length > 0;
}

export function getLimit(planId: PlanId, feature: 'projects' | 'seats' | 'reposPerProject' | 'aiGenerationsPerMonth'): number {
  return PLANS[planId].entitlements[feature];
}

/** Returns null when allowed, or a human-readable reason when blocked. */
export function checkSeatLimit(planId: PlanId, currentSeats: number, adding = 1): string | null {
  const limit = getLimit(planId, 'seats');
  if (isUnlimited(limit)) return null;
  if (currentSeats + adding > limit) {
    return `Your ${PLANS[planId].name} plan allows ${limit} seats. Upgrade to add more.`;
  }
  return null;
}

export function checkProjectLimit(planId: PlanId, currentProjects: number): string | null {
  const limit = getLimit(planId, 'projects');
  if (isUnlimited(limit)) return null;
  if (currentProjects >= limit) {
    return `Your ${PLANS[planId].name} plan allows ${limit} projects. Upgrade to add more.`;
  }
  return null;
}

export function checkRepoLimit(planId: PlanId, repoCount: number): string | null {
  const limit = getLimit(planId, 'reposPerProject');
  if (isUnlimited(limit)) return null;
  if (repoCount > limit) {
    return `Your ${PLANS[planId].name} plan allows up to ${limit} repos per stitch. Upgrade to add more.`;
  }
  return null;
}

export function checkAiGenerationLimit(
  planId: PlanId,
  currentGenerations: number,
  adding = 1
): string | null {
  const limit = getLimit(planId, 'aiGenerationsPerMonth');
  if (isUnlimited(limit)) return null;
  if (currentGenerations + adding > limit) {
    return `Your ${PLANS[planId].name} plan allows ${limit} AI generations per month. Upgrade for more.`;
  }
  return null;
}

/** Minimum monthly spending limit in whole USD for a self-serve paid plan. */
export function getMinSpendLimitDollars(planId: PlanId): number {
  const plan = PLANS[planId];
  return plan.priceMonthly ?? 0;
}

/** Compute checkout amount and prorated credit (in cents) when switching plans. */
export function calculateProratedUpgradeCents(
  currentPlan: PlanId,
  targetPlan: PlanId,
  cycle: BillingCycle
): { baseCents: number; proratedCreditCents: number; dueTodayCents: number } {
  const target = PLANS[targetPlan];
  const current = PLANS[currentPlan];
  const targetPrice = cycle === 'annual' ? target.priceAnnual : target.priceMonthly;
  const currentPrice = cycle === 'annual' ? current.priceAnnual : current.priceMonthly;
  const baseCents = Math.max(0, Math.round((targetPrice ?? 0) * 100));
  const currentCents = Math.max(0, Math.round((currentPrice ?? 0) * 100));
  // Assume ~50% remaining period credit when upgrading from an existing paid tier.
  const proratedCreditCents =
    currentPlan !== targetPlan && currentCents > 0 && baseCents > currentCents
      ? Math.round(currentCents * 0.5)
      : 0;
  const dueTodayCents = Math.max(0, baseCents - proratedCreditCents);
  return { baseCents, proratedCreditCents, dueTodayCents };
}

export const FEATURE_MATRIX: Array<{
  label: string;
  key: EntitlementKey;
  getValue: (plan: Plan) => string;
}> = [
  { label: 'Projects', key: 'projects', getValue: (p) => formatLimit(p.entitlements.projects) },
  { label: 'Seats', key: 'seats', getValue: (p) => formatLimit(p.entitlements.seats) },
  { label: 'Repos per stitch', key: 'reposPerProject', getValue: (p) => formatLimit(p.entitlements.reposPerProject) },
  { label: 'AI generations / mo', key: 'aiGenerationsPerMonth', getValue: (p) => formatLimit(p.entitlements.aiGenerationsPerMonth) },
  { label: 'Private repositories', key: 'privateRepos', getValue: (p) => (p.entitlements.privateRepos ? 'Included' : '—') },
  { label: 'SAML / OIDC SSO', key: 'ssoSaml', getValue: (p) => (p.entitlements.ssoSaml ? 'Included' : '—') },
  { label: 'SCIM provisioning', key: 'scim', getValue: (p) => (p.entitlements.scim ? 'Included' : '—') },
  { label: 'Audit logs', key: 'auditLogs', getValue: (p) => (p.entitlements.auditLogs ? 'Included' : '—') },
  { label: 'Self-hosted', key: 'selfHosted', getValue: (p) => (p.entitlements.selfHosted ? 'Included' : '—') },
  { label: 'Priority support', key: 'prioritySupport', getValue: (p) => (p.entitlements.prioritySupport ? 'Included' : '—') },
  { label: 'SLA', key: 'sla', getValue: (p) => p.entitlements.sla },
];
