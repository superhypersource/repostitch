import {
  PLANS,
  formatPrice,
  formatPriceSuffix,
  type BillingCycle,
  type Plan,
  type PlanId,
} from '../business/plans';

export type SignupPlanId = 'free' | 'pro' | 'team';
export type PaidSignupPlanId = 'pro' | 'team';

export interface AuthIntent {
  plan: SignupPlanId | null;
  cycle: BillingCycle | null;
  from: string | null;
}

export interface AuthBillingTarget {
  setPlan: (plan: PlanId) => void;
  setBillingCycle: (cycle: BillingCycle) => void;
}

export interface PaidPlanSummary {
  plan: Plan;
  cycle: BillingCycle;
  price: string;
  priceSuffix: string;
  cycleLabel: string;
  subtitle: string;
  ctaLabel: string;
  footnote: string;
}

const CONTROL_CHAR_PATTERN = /[\x00-\x1f\x7f]/;
const SENTINEL_ORIGIN = 'https://repostitch.local';

export function parseSignupPlan(value: string | null | undefined): SignupPlanId | null {
  if (value === 'free' || value === 'pro' || value === 'team') {
    return value;
  }
  return null;
}

export function parseBillingCycle(value: string | null | undefined): BillingCycle | null {
  if (value === 'monthly' || value === 'annual') {
    return value;
  }
  return null;
}

export function parseSafeReturnPath(value: string | null | undefined): string | null {
  if (typeof value !== 'string' || value.length === 0) {
    return null;
  }
  if (value !== value.trim() || CONTROL_CHAR_PATTERN.test(value)) {
    return null;
  }
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return null;
  }
  try {
    const resolved = new URL(value, SENTINEL_ORIGIN);
    if (resolved.origin !== SENTINEL_ORIGIN) {
      return null;
    }
  } catch {
    return null;
  }
  return value;
}

export function parseAuthIntent(
  params: URLSearchParams,
  fallbackFrom?: string | null
): AuthIntent {
  return {
    plan: parseSignupPlan(params.get('plan')),
    cycle: parseBillingCycle(params.get('cycle')),
    from: parseSafeReturnPath(params.get('from')) ?? parseSafeReturnPath(fallbackFrom),
  };
}

export function buildAuthUrl(
  path: '/login' | '/signup',
  intent: Partial<AuthIntent>
): string {
  const search = new URLSearchParams();
  const plan = parseSignupPlan(intent.plan);
  const cycle = parseBillingCycle(intent.cycle);
  const from = parseSafeReturnPath(intent.from);

  if (plan) {
    search.set('plan', plan);
  }
  if (cycle) {
    search.set('cycle', cycle);
  }
  if (from) {
    search.set('from', from);
  }

  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

export function isPaidSignupPlan(plan: SignupPlanId | null): plan is PaidSignupPlanId {
  return plan === 'pro' || plan === 'team';
}

export function resolveBillingCycle(cycle: BillingCycle | null): BillingCycle {
  return cycle ?? 'annual';
}

export function resolvePostAuthDestination(
  intent: AuthIntent,
  mode: 'signup' | 'login'
): string {
  if (intent.from) {
    return intent.from;
  }
  if (mode === 'login' && isPaidSignupPlan(intent.plan)) {
    return '/settings?tab=billing';
  }
  return '/dashboard';
}

export function applyAuthBillingIntent(
  intent: AuthIntent,
  target: AuthBillingTarget
): void {
  if (intent.plan) {
    target.setPlan(intent.plan);
    target.setBillingCycle(resolveBillingCycle(intent.cycle));
  } else if (intent.cycle) {
    target.setBillingCycle(intent.cycle);
  }
}

export function getPaidPlanSummary(
  planId: PaidSignupPlanId,
  cycle: BillingCycle | null
): PaidPlanSummary {
  const plan = PLANS[planId];
  const effectiveCycle = resolveBillingCycle(cycle);
  const price = formatPrice(plan, effectiveCycle);
  const priceSuffix = formatPriceSuffix(plan, effectiveCycle);
  const cycleLabel = effectiveCycle === 'monthly' ? 'Monthly billing' : 'Annual billing';
  const shortUnit = effectiveCycle === 'monthly' ? '/mo' : '/yr';

  return {
    plan,
    cycle: effectiveCycle,
    price,
    priceSuffix,
    cycleLabel,
    subtitle: `Start your ${plan.name} plan. Cancel anytime.`,
    ctaLabel: plan.cta,
    footnote: `${cycleLabel} (${price}${shortUnit}) · cancel anytime`,
  };
}
