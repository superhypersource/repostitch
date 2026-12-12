import { describe, expect, it, vi } from 'vitest';
import {
  applyAuthBillingIntent,
  buildAuthUrl,
  getPaidPlanSummary,
  isPaidSignupPlan,
  parseAuthIntent,
  parseBillingCycle,
  parseSafeReturnPath,
  parseSignupPlan,
  resolveBillingCycle,
  resolvePostAuthDestination,
  type PaidSignupPlanId,
  type SignupPlanId,
} from './authIntent';
import type { BillingCycle } from '../business/plans';

describe('parseSignupPlan', () => {
  it('accepts free, pro, and team', () => {
    expect(parseSignupPlan('free')).toBe('free');
    expect(parseSignupPlan('pro')).toBe('pro');
    expect(parseSignupPlan('team')).toBe('team');
  });

  it('rejects unsupported, enterprise, empty, or missing plan values', () => {
    expect(parseSignupPlan('enterprise')).toBeNull();
    expect(parseSignupPlan('PRO')).toBeNull();
    expect(parseSignupPlan('invalid')).toBeNull();
    expect(parseSignupPlan('')).toBeNull();
    expect(parseSignupPlan(null)).toBeNull();
    expect(parseSignupPlan(undefined)).toBeNull();
  });
});

describe('parseBillingCycle', () => {
  it('accepts monthly and annual', () => {
    expect(parseBillingCycle('monthly')).toBe('monthly');
    expect(parseBillingCycle('annual')).toBe('annual');
  });

  it('rejects unsupported or missing cycle values', () => {
    expect(parseBillingCycle('weekly')).toBeNull();
    expect(parseBillingCycle('MONTHLY')).toBeNull();
    expect(parseBillingCycle('')).toBeNull();
    expect(parseBillingCycle(null)).toBeNull();
    expect(parseBillingCycle(undefined)).toBeNull();
  });
});

describe('parseSafeReturnPath', () => {
  it('accepts internal relative paths starting with a single slash', () => {
    expect(parseSafeReturnPath('/dashboard')).toBe('/dashboard');
    expect(parseSafeReturnPath('/settings?tab=billing')).toBe('/settings?tab=billing');
    expect(parseSafeReturnPath('/settings?tab=billing&view=invoices#recent')).toBe(
      '/settings?tab=billing&view=invoices#recent'
    );
    expect(parseSafeReturnPath('/workspace/proj_123')).toBe('/workspace/proj_123');
  });

  it('rejects protocol-relative, backslash, external, and malformed URLs', () => {
    expect(parseSafeReturnPath('//evil.com')).toBeNull();
    expect(parseSafeReturnPath('//evil.com/settings')).toBeNull();
    expect(parseSafeReturnPath('/\\evil.com')).toBeNull();
    expect(parseSafeReturnPath('https://evil.com')).toBeNull();
    expect(parseSafeReturnPath('http://evil.com/dashboard')).toBeNull();
    expect(parseSafeReturnPath('javascript:alert(1)')).toBeNull();
    expect(parseSafeReturnPath('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(parseSafeReturnPath('settings?tab=billing')).toBeNull();
    expect(parseSafeReturnPath(' /dashboard')).toBeNull();
    expect(parseSafeReturnPath('/dashboard\nLocation: https://evil.com')).toBeNull();
    expect(parseSafeReturnPath('')).toBeNull();
    expect(parseSafeReturnPath(null)).toBeNull();
    expect(parseSafeReturnPath(undefined)).toBeNull();
  });
});

describe('parseAuthIntent', () => {
  it('parses plan, cycle, and from from URLSearchParams', () => {
    const params = new URLSearchParams('plan=pro&cycle=monthly&from=%2Fsettings%3Ftab%3Dbilling');
    expect(parseAuthIntent(params)).toEqual({
      plan: 'pro',
      cycle: 'monthly',
      from: '/settings?tab=billing',
    });
  });

  it('falls back cleanly when params are missing or invalid', () => {
    const params = new URLSearchParams('plan=enterprise&cycle=quarterly&from=https://evil.com');
    expect(parseAuthIntent(params)).toEqual({
      plan: null,
      cycle: null,
      from: null,
    });
  });

  it('uses fallbackFrom (e.g. location.state.from) when from query param is absent or invalid', () => {
    const emptyParams = new URLSearchParams();
    expect(parseAuthIntent(emptyParams, '/settings?tab=billing')).toEqual({
      plan: null,
      cycle: null,
      from: '/settings?tab=billing',
    });

    const externalFallback = parseAuthIntent(emptyParams, '//evil.com');
    expect(externalFallback.from).toBeNull();
  });

  it('prefers valid query param from over fallbackFrom', () => {
    const params = new URLSearchParams('from=%2Fworkspace');
    expect(parseAuthIntent(params, '/settings?tab=billing').from).toBe('/workspace');
  });
});

describe('buildAuthUrl', () => {
  const plans: SignupPlanId[] = ['free', 'pro', 'team'];
  const cycles: BillingCycle[] = ['monthly', 'annual'];

  it('builds /signup and /login URLs across all plan and cycle combinations', () => {
    for (const plan of plans) {
      for (const cycle of cycles) {
        expect(buildAuthUrl('/signup', { plan, cycle })).toBe(
          `/signup?plan=${plan}&cycle=${cycle}`
        );
        expect(buildAuthUrl('/login', { plan, cycle })).toBe(
          `/login?plan=${plan}&cycle=${cycle}`
        );
      }
    }
  });

  it('encodes from query parameters and omits invalid or empty fields', () => {
    expect(
      buildAuthUrl('/login', { from: '/settings?tab=billing' })
    ).toBe('/login?from=%2Fsettings%3Ftab%3Dbilling');

    expect(
      buildAuthUrl('/signup', {
        plan: 'pro',
        cycle: 'monthly',
        from: '/settings?tab=billing',
      })
    ).toBe('/signup?plan=pro&cycle=monthly&from=%2Fsettings%3Ftab%3Dbilling');

    expect(
      buildAuthUrl('/signup', { from: 'https://evil.com' })
    ).toBe('/signup');

    expect(buildAuthUrl('/login', {})).toBe('/login');
  });
});

describe('resolveBillingCycle & isPaidSignupPlan', () => {
  it('defaults missing cycle to annual', () => {
    expect(resolveBillingCycle(null)).toBe('annual');
    expect(resolveBillingCycle('monthly')).toBe('monthly');
    expect(resolveBillingCycle('annual')).toBe('annual');
  });

  it('identifies paid signup plans', () => {
    expect(isPaidSignupPlan('pro')).toBe(true);
    expect(isPaidSignupPlan('team')).toBe(true);
    expect(isPaidSignupPlan('free')).toBe(false);
    expect(isPaidSignupPlan(null)).toBe(false);
  });
});

describe('getPaidPlanSummary', () => {
  const cases: Array<{
    plan: PaidSignupPlanId;
    cycle: BillingCycle | null;
    expectedPrice: string;
    expectedSuffix: string;
    expectedCycleLabel: string;
    expectedCta: string;
    expectedFootnote: string;
  }> = [
    {
      plan: 'pro',
      cycle: 'monthly',
      expectedPrice: '$19',
      expectedSuffix: '/ month',
      expectedCycleLabel: 'Monthly billing',
      expectedCta: 'Start Pro trial',
      expectedFootnote: 'Monthly billing ($19/mo) · cancel anytime',
    },
    {
      plan: 'pro',
      cycle: 'annual',
      expectedPrice: '$190',
      expectedSuffix: '/ year',
      expectedCycleLabel: 'Annual billing',
      expectedCta: 'Start Pro trial',
      expectedFootnote: 'Annual billing ($190/yr) · cancel anytime',
    },
    {
      plan: 'pro',
      cycle: null,
      expectedPrice: '$190',
      expectedSuffix: '/ year',
      expectedCycleLabel: 'Annual billing',
      expectedCta: 'Start Pro trial',
      expectedFootnote: 'Annual billing ($190/yr) · cancel anytime',
    },
    {
      plan: 'team',
      cycle: 'monthly',
      expectedPrice: '$39',
      expectedSuffix: '/ month',
      expectedCycleLabel: 'Monthly billing',
      expectedCta: 'Start Team trial',
      expectedFootnote: 'Monthly billing ($39/mo) · cancel anytime',
    },
    {
      plan: 'team',
      cycle: 'annual',
      expectedPrice: '$390',
      expectedSuffix: '/ year',
      expectedCycleLabel: 'Annual billing',
      expectedCta: 'Start Team trial',
      expectedFootnote: 'Annual billing ($390/yr) · cancel anytime',
    },
  ];

  it('derives accurate pricing, CTA, subtitle, and footnote copy from PLANS', () => {
    for (const c of cases) {
      const summary = getPaidPlanSummary(c.plan, c.cycle);
      expect(summary.price).toBe(c.expectedPrice);
      expect(summary.priceSuffix).toBe(c.expectedSuffix);
      expect(summary.cycleLabel).toBe(c.expectedCycleLabel);
      expect(summary.ctaLabel).toBe(c.expectedCta);
      expect(summary.footnote).toBe(c.expectedFootnote);
      expect(summary.subtitle).toBe(`Start your ${summary.plan.name} plan. Cancel anytime.`);
    }
  });
});

describe('resolvePostAuthDestination', () => {
  it('returns validated from path when present on signup or login', () => {
    expect(
      resolvePostAuthDestination({ plan: 'pro', cycle: 'monthly', from: '/settings?tab=billing' }, 'signup')
    ).toBe('/settings?tab=billing');
    expect(
      resolvePostAuthDestination({ plan: null, cycle: null, from: '/workspace' }, 'login')
    ).toBe('/workspace');
  });

  it('routes paid-plan logins without from to billing settings', () => {
    expect(
      resolvePostAuthDestination({ plan: 'pro', cycle: 'monthly', from: null }, 'login')
    ).toBe('/settings?tab=billing');
    expect(
      resolvePostAuthDestination({ plan: 'team', cycle: 'annual', from: null }, 'login')
    ).toBe('/settings?tab=billing');
  });

  it('defaults to /dashboard when no from is present for signup or free/unspecified login', () => {
    expect(
      resolvePostAuthDestination({ plan: 'pro', cycle: 'monthly', from: null }, 'signup')
    ).toBe('/dashboard');
    expect(
      resolvePostAuthDestination({ plan: 'free', cycle: 'monthly', from: null }, 'login')
    ).toBe('/dashboard');
    expect(
      resolvePostAuthDestination({ plan: null, cycle: null, from: null }, 'login')
    ).toBe('/dashboard');
  });
});

describe('applyAuthBillingIntent', () => {
  it('applies both plan and billing cycle when plan is selected', () => {
    const setPlan = vi.fn();
    const setBillingCycle = vi.fn();
    applyAuthBillingIntent({ plan: 'pro', cycle: 'monthly', from: null }, { setPlan, setBillingCycle });
    expect(setPlan).toHaveBeenCalledWith('pro');
    expect(setBillingCycle).toHaveBeenCalledWith('monthly');
  });

  it('defaults billing cycle to annual when plan is selected without cycle', () => {
    const setPlan = vi.fn();
    const setBillingCycle = vi.fn();
    applyAuthBillingIntent({ plan: 'team', cycle: null, from: null }, { setPlan, setBillingCycle });
    expect(setPlan).toHaveBeenCalledWith('team');
    expect(setBillingCycle).toHaveBeenCalledWith('annual');
  });

  it('applies cycle alone when only cycle is present and does nothing when both are absent', () => {
    const setPlan = vi.fn();
    const setBillingCycle = vi.fn();
    applyAuthBillingIntent({ plan: null, cycle: 'monthly', from: null }, { setPlan, setBillingCycle });
    expect(setPlan).not.toHaveBeenCalled();
    expect(setBillingCycle).toHaveBeenCalledWith('monthly');

    setPlan.mockClear();
    setBillingCycle.mockClear();
    applyAuthBillingIntent({ plan: null, cycle: null, from: '/dashboard' }, { setPlan, setBillingCycle });
    expect(setPlan).not.toHaveBeenCalled();
    expect(setBillingCycle).not.toHaveBeenCalled();
  });
});
