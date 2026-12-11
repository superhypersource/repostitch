import { describe, expect, it } from 'vitest';
import {
  annualSavingsPercent,
  calculateProratedUpgradeCents,
  checkAiGenerationLimit,
  checkProjectLimit,
  checkRepoLimit,
  checkSeatLimit,
  FEATURE_MATRIX,
  formatLimit,
  formatPrice,
  formatPriceSuffix,
  getLimit,
  getMinSpendLimitDollars,
  getPlan,
  isUnlimited,
  PLANS,
  PLAN_ORDER,
  planHasFeature,
} from './plans';

describe('plan catalogue', () => {
  it('defines every plan exactly once', () => {
    expect(PLAN_ORDER).toEqual(['free', 'pro', 'team', 'enterprise']);
    expect(PLAN_ORDER).toHaveLength(Object.keys(PLANS).length);
    for (const id of PLAN_ORDER) {
      expect(PLANS[id].id).toBe(id);
      expect(PLANS[id].features.length).toBeGreaterThan(0);
      expect(getPlan(id)).toBe(PLANS[id]);
    }
  });

  it('increases entitlements monotonically across paid tiers', () => {
    expect(getLimit('free', 'projects')).toBeLessThan(getLimit('team', 'projects'));
    expect(getLimit('free', 'reposPerProject')).toBeLessThan(getLimit('pro', 'reposPerProject'));
    expect(getLimit('pro', 'reposPerProject')).toBeLessThanOrEqual(getLimit('team', 'reposPerProject'));
    expect(getLimit('team', 'seats')).toBeLessThan(getLimit('enterprise', 'seats'));
    expect(isUnlimited(getLimit('enterprise', 'seats'))).toBe(true);
  });

  it('gates enterprise-only features', () => {
    expect(planHasFeature('free', 'privateRepos')).toBe(false);
    expect(planHasFeature('pro', 'privateRepos')).toBe(true);
    expect(planHasFeature('team', 'ssoSaml')).toBe(false);
    expect(planHasFeature('enterprise', 'ssoSaml')).toBe(true);
    expect(planHasFeature('enterprise', 'scim')).toBe(true);
    expect(planHasFeature('team', 'auditLogs')).toBe(true);
    expect(planHasFeature('enterprise', 'selfHosted')).toBe(true);
  });
});

describe('pricing helpers', () => {
  it('formats monthly and annual prices', () => {
    expect(formatPrice(PLANS.free, 'monthly')).toBe('$0');
    expect(formatPrice(PLANS.pro, 'monthly')).toBe('$19');
    expect(formatPrice(PLANS.pro, 'annual')).toBe('$190');
    expect(formatPrice(PLANS.enterprise, 'annual')).toBe('Custom');
  });

  it('uses correct price suffixes', () => {
    expect(formatPriceSuffix(PLANS.free, 'monthly')).toBe('forever');
    expect(formatPriceSuffix(PLANS.pro, 'monthly')).toBe('/ month');
    expect(formatPriceSuffix(PLANS.pro, 'annual')).toBe('/ year');
    expect(formatPriceSuffix(PLANS.enterprise, 'annual')).toBe('annual billing');
  });

  it('computes a sensible annual saving', () => {
    const saving = annualSavingsPercent(PLANS.pro);
    expect(saving).toBeGreaterThan(0);
    expect(saving).toBeLessThan(30);
    expect(annualSavingsPercent(PLANS.free)).toBe(0);
    expect(annualSavingsPercent(PLANS.enterprise)).toBe(0);
  });
});

describe('entitlement enforcement', () => {
  it('blocks the free plan beyond its seat limit', () => {
    expect(checkSeatLimit('free', 0)).toBeNull();
    const blocked = checkSeatLimit('free', 1);
    expect(blocked).toContain('1 seats');
    expect(checkSeatLimit('team', 24)).toBeNull();
    expect(checkSeatLimit('team', 25)).toContain('25 seats');
    expect(checkSeatLimit('enterprise', 10_000)).toBeNull();
  });

  it('blocks the free plan beyond its project limit', () => {
    expect(checkProjectLimit('free', 2)).toBeNull();
    expect(checkProjectLimit('free', 3)).toContain('3 projects');
    expect(checkProjectLimit('pro', 10_000)).toBeNull();
  });

  it('blocks plans beyond their repos-per-stitch limit', () => {
    expect(checkRepoLimit('free', 3)).toBeNull();
    expect(checkRepoLimit('free', 4)).toContain('3 repos per stitch');
    expect(checkRepoLimit('pro', 10)).toBeNull();
    expect(checkRepoLimit('pro', 11)).toContain('10 repos per stitch');
    expect(checkRepoLimit('team', 25)).toBeNull();
    expect(checkRepoLimit('team', 26)).toContain('25 repos per stitch');
  });

  it('blocks plans beyond their monthly AI generation limit', () => {
    expect(checkAiGenerationLimit('free', 24)).toBeNull();
    expect(checkAiGenerationLimit('free', 25)).toContain('25 AI generations');
    expect(checkAiGenerationLimit('pro', 499)).toBeNull();
    expect(checkAiGenerationLimit('pro', 500)).toContain('500 AI generations');
    expect(checkAiGenerationLimit('enterprise', 1_000_000)).toBeNull();
  });

  it('computes minimum spend caps and prorated upgrade amounts', () => {
    expect(getMinSpendLimitDollars('free')).toBe(0);
    expect(getMinSpendLimitDollars('pro')).toBe(19);
    expect(getMinSpendLimitDollars('team')).toBe(39);

    const freeToPro = calculateProratedUpgradeCents('free', 'pro', 'monthly');
    expect(freeToPro.baseCents).toBe(1900);
    expect(freeToPro.proratedCreditCents).toBe(0);
    expect(freeToPro.dueTodayCents).toBe(1900);

    const proToTeam = calculateProratedUpgradeCents('pro', 'team', 'monthly');
    expect(proToTeam.baseCents).toBe(3900);
    expect(proToTeam.proratedCreditCents).toBe(950);
    expect(proToTeam.dueTodayCents).toBe(2950);
  });

  it('formats unlimited values', () => {
    expect(formatLimit(Infinity)).toBe('Unlimited');
    expect(formatLimit(25)).toBe('25');
  });
});

describe('feature matrix', () => {
  it('covers the entitlement surface without duplicates', () => {
    const keys = FEATURE_MATRIX.map((row) => row.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const row of FEATURE_MATRIX) {
      for (const id of PLAN_ORDER) {
        expect(typeof row.getValue(PLANS[id])).toBe('string');
      }
    }
  });
});
