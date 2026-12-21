/**
 * Deterministic Weekly UX Proposal Generator for RepoStitch autonomous loops.
 * Evaluates conversion drop-offs, Core Web Vitals p75 regressions, and render error spikes.
 */

export const DEFAULT_UX_THRESHOLDS = {
  conversions: {
    landingToWorkspace: { minRate: 0.25, minSamples: 10, route: '/', label: 'Landing to Workspace launch' },
    pricingToPlanSelect: { minRate: 0.15, minSamples: 10, route: '/pricing', label: 'Pricing to Plan selection' },
    signupCompletion: { minRate: 0.4, minSamples: 5, route: '/signup', label: 'Signup completion' },
    loginCompletion: { minRate: 0.6, minSamples: 5, route: '/login', label: 'Login completion' },
    exportCompletion: { minRate: 0.5, minSamples: 5, route: '/workspace', label: 'Export modal completion' },
  },
  vitals: {
    LCP: { warn: 2500, critical: 4000, unit: 'ms', minSamples: 5 },
    INP: { warn: 200, critical: 500, unit: 'ms', minSamples: 5 },
    CLS: { warn: 0.1, critical: 0.25, unit: '', minSamples: 5 },
  },
  errors: {
    minCount: 3,
    criticalCount: 10,
  },
};

function funnelSampleCount(counts, key) {
  switch (key) {
    case 'landingToWorkspace':
      return counts.landing_view || 0;
    case 'pricingToPlanSelect':
      return counts.pricing_view || 0;
    case 'signupCompletion':
      return counts.signup_view || 0;
    case 'loginCompletion':
      return counts.login_view || 0;
    case 'exportCompletion':
      return counts.export_modal_open || 0;
    default:
      return 0;
  }
}

function conversionRecommendations(key) {
  switch (key) {
    case 'landingToWorkspace':
      return [
        'Audit hero CTA hierarchy and make the primary starter template launch one click above the fold.',
        'Reduce friction in the landing repo input bar with clearer placeholder examples and instant validation.',
      ];
    case 'pricingToPlanSelect':
      return [
        'Clarify Free vs Pro plan limits above the comparison matrix and highlight the default recommended tier.',
        'Review billing cycle toggle clarity and ensure CTA buttons clearly describe the next step.',
      ];
    case 'signupCompletion':
      return [
        'Inspect inline validation errors on SignupPage and reduce required fields or friction on terms acceptance.',
        'Promote OAuth sign-up options and verify error messaging is actionable.',
      ];
    case 'loginCompletion':
      return [
        'Clarify demo account sign-in vs email/password sign-in on LoginPage.',
        'Ensure authentication error states clearly explain how to recover.',
      ];
    case 'exportCompletion':
      return [
        'Simplify ExportShareModal primary actions (Copy Link / Download ZIP) and surface progress feedback earlier.',
        'Check GitHub token and cloud deploy handoff flows for unnecessary modal switching.',
      ];
    default:
      return ['Review user journey friction on the affected route.'];
  }
}

function vitalRecommendations(metric) {
  switch (metric) {
    case 'LCP':
      return [
        'Defer non-critical below-the-fold rendering and verify route code-splitting keeps the hero lightweight.',
        'Preload critical fonts/assets and avoid layout-blocking synchronous work on initial mount.',
      ];
    case 'INP':
      return [
        'Break up long main-thread event handlers and defer expensive canvas/preview synthesis with transitions or idle callbacks.',
        'Memoize heavy child subtrees on the affected route to minimize re-render cost on input.',
      ];
    case 'CLS':
      return [
        'Reserve explicit aspect ratios and min-heights for async preview panes, badges, and dynamic cards.',
        'Avoid inserting banners or hydrated state above existing viewport content without reserved space.',
      ];
    default:
      return ['Profile Web Vitals on the affected route.'];
  }
}

/**
 * Generate deterministically ranked UX improvement proposals from a telemetry summary.
 */
export function generateUxProposals(summary, options = {}) {
  const thresholds = {
    conversions: { ...DEFAULT_UX_THRESHOLDS.conversions, ...(options.conversions || {}) },
    vitals: { ...DEFAULT_UX_THRESHOLDS.vitals, ...(options.vitals || {}) },
    errors: { ...DEFAULT_UX_THRESHOLDS.errors, ...(options.errors || {}) },
  };

  const proposals = [];
  const counts = summary?.funnel?.counts || {};
  const conversions = summary?.funnel?.conversions || {};

  // 1. Funnel conversion drop-offs
  for (const [key, cfg] of Object.entries(thresholds.conversions)) {
    const rate = conversions[key];
    const samples = funnelSampleCount(counts, key);
    if (typeof rate !== 'number' || !Number.isFinite(rate)) continue;
    if (samples < cfg.minSamples) continue;
    if (rate < cfg.minRate) {
      const gap = Math.max(0, cfg.minRate - rate);
      const relativeDrop = cfg.minRate > 0 ? gap / cfg.minRate : 0;
      const severity = relativeDrop >= 0.5 ? 'critical' : relativeDrop >= 0.25 ? 'high' : 'medium';
      const priorityScore = Math.min(
        100,
        Math.round(50 + relativeDrop * 40 + Math.min(10, Math.log10(samples + 1) * 4))
      );
      const pctObserved = Number((rate * 100).toFixed(1));
      const pctTarget = Number((cfg.minRate * 100).toFixed(1));

      proposals.push({
        id: `ux_dropoff_${key}`,
        category: 'conversion_dropoff',
        severity,
        priorityScore,
        route: cfg.route,
        title: `Improve ${cfg.label} conversion (${pctObserved}% vs ${pctTarget}% target)`,
        summary: `${cfg.label} converted at ${pctObserved}% across ${samples} observed sessions in the last ${summary.windowDays ?? 7} days, below the ${pctTarget}% threshold.`,
        evidence: {
          metric: key,
          observedRate: rate,
          targetRate: cfg.minRate,
          sampleCount: samples,
          windowDays: summary.windowDays ?? 7,
        },
        recommendedActions: conversionRecommendations(key),
      });
    }
  }

  // 2. Web Vitals p75 regressions
  for (const vital of summary?.vitals || []) {
    const cfg = thresholds.vitals[vital.metric];
    if (!cfg) continue;
    if ((vital.count || 0) < cfg.minSamples) continue;
    if (vital.p75 > cfg.warn) {
      const isCritical = vital.p75 > cfg.critical;
      const severity = isCritical ? 'critical' : 'high';
      const overshoot = vital.p75 / cfg.warn;
      const priorityScore = Math.min(
        100,
        Math.round((isCritical ? 78 : 60) + Math.min(18, (overshoot - 1) * 15))
      );
      const unitSuffix = cfg.unit ? cfg.unit : '';

      proposals.push({
        id: `ux_vital_${vital.metric.toLowerCase()}_${vital.route.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'root'}`,
        category: 'web_vitals_regression',
        severity,
        priorityScore,
        route: vital.route,
        title: `Fix ${vital.metric} regression on ${vital.route} (p75 ${vital.p75}${unitSuffix})`,
        summary: `p75 ${vital.metric} on ${vital.route} reached ${vital.p75}${unitSuffix} across ${vital.count} samples, exceeding the ${cfg.warn}${unitSuffix} budget.`,
        evidence: {
          metric: vital.metric,
          route: vital.route,
          p75: vital.p75,
          avg: vital.avg,
          sampleCount: vital.count,
          warnThreshold: cfg.warn,
          criticalThreshold: cfg.critical,
          windowDays: summary.windowDays ?? 7,
        },
        recommendedActions: vitalRecommendations(vital.metric),
      });
    }
  }

  // 3. Render error spikes
  for (const err of summary?.errors || []) {
    if ((err.count || 0) < thresholds.errors.minCount) continue;
    const isCritical = err.count >= thresholds.errors.criticalCount;
    const severity = isCritical ? 'critical' : 'high';
    const priorityScore = Math.min(100, Math.round((isCritical ? 85 : 68) + Math.min(15, err.count)));

    proposals.push({
      id: `ux_error_${err.signature}`,
      category: 'render_error_spike',
      severity,
      priorityScore,
      route: err.route,
      title: `Resolve render crash ${err.name} on ${err.route} (${err.count} occurrences)`,
      summary: `ErrorBoundary captured ${err.count} occurrences of "${err.name}: ${err.message}" on ${err.route} (signature ${err.signature}).`,
      evidence: {
        signature: err.signature,
        name: err.name,
        message: err.message,
        route: err.route,
        count: err.count,
        firstSeenAt: err.firstSeenAt,
        lastSeenAt: err.lastSeenAt,
        windowDays: summary.windowDays ?? 7,
      },
      recommendedActions: [
        `Reproduce the "${err.name}" render failure on ${err.route} using the sanitized component stack.`,
        'Add defensive guards and regression unit tests covering the failing render state.',
      ],
    });
  }

  // Deterministic ranking: priorityScore desc, then id asc
  proposals.sort((a, b) => b.priorityScore - a.priorityScore || a.id.localeCompare(b.id));

  return {
    schemaVersion: 1,
    generatedAt: summary?.generatedAt || new Date().toISOString(),
    windowDays: summary?.windowDays ?? 7,
    proposalCount: proposals.length,
    proposals,
  };
}
