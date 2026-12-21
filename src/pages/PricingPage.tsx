import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { MarketingLayout } from '../components/layout/MarketingLayout';
import {
  CtaSection,
  FaqAccordion,
  LogoCloud,
  PageHero,
  PricingCard,
  TestimonialGrid,
} from '../components/marketing/Marketing';
import { CheckoutConfirmationModal } from '../components/modals/CheckoutConfirmationModal';
import { Badge, Button, Container, Mono, SectionHeader } from '../design-system';
import { Icon } from '../components/ui/Icon';
import { useAuthStore } from '../auth/authStore';
import { useOrgStore } from '../org/orgStore';
import { getApiSessionToken } from '../services/apiClient';
import { FAQS, TESTIMONIALS } from '../business/content';
import {
  annualSavingsPercent,
  FEATURE_MATRIX,
  PLANS,
  PLAN_ORDER,
  type BillingCycle,
  type Plan,
  type PlanId,
} from '../business/plans';

export function PricingPage() {
  const navigate = useNavigate();
  const [cycle, setCycle] = useState<BillingCycle>('annual');
  const [checkoutTarget, setCheckoutTarget] = useState<{
    plan: PlanId;
    billingCycle: BillingCycle;
  } | null>(null);
  const user = useAuthStore((s) => s.user);
  const org = useOrgStore((s) => s.org);
  const commitBillingChange = useOrgStore((s) => s.commitBillingChange);
  const hydrateOrgFromServer = useOrgStore((s) => s.hydrateOrgFromServer);

  useEffect(() => {
    if (user) {
      void hydrateOrgFromServer();
    }
  }, [user, hydrateOrgFromServer]);

  const onSelect = (plan: Plan) => {
    if (plan.id === 'enterprise') {
      navigate('/contact?intent=enterprise');
      return;
    }
    if (user) {
      setCheckoutTarget({ plan: plan.id, billingCycle: cycle });
      return;
    }
    navigate(`/signup?plan=${plan.id}`);
  };

  const annual = annualSavingsPercent(PLANS.pro);

  return (
    <MarketingLayout>
      <PageHero
        eyebrow="Pricing that respects the work"
        title="Start free. Pay when you ship."
        description="Open-source core, local-first runtime, and a transparent commercial model. No per-repo surprises, no data lock-in."
        actions={
          <div className="inline-flex items-center gap-1 rounded-full border border-outline bg-surface p-1">
            {(['monthly', 'annual'] as BillingCycle[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCycle(c)}
                aria-pressed={cycle === c}
                className={`px-4 py-1.5 rounded-full font-label text-label-md capitalize transition-colors ${
                  cycle === c ? 'bg-gradient-to-r from-primary to-secondary text-on-primary' : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {c}
                {c === 'annual' && <span className="ml-1.5 opacity-80">−{annual}%</span>}
              </button>
            ))}
          </div>
        }
      >
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <Badge variant="outline" tone="secondary" icon={<Icon name="lock" className="w-3.5 h-3.5" />}>
            No credit card for Free
          </Badge>
          <Badge variant="outline" tone="secondary" icon={<Icon name="refresh" className="w-3.5 h-3.5" />}>
            Cancel anytime
          </Badge>
          <Badge variant="outline" tone="secondary" icon={<Icon name="code" className="w-3.5 h-3.5" />}>
            MIT-licensed core
          </Badge>
        </div>
      </PageHero>

      <Container>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-gutter-md items-stretch">
          {PLAN_ORDER.map((id) => (
            <PricingCard
              key={id}
              plan={PLANS[id]}
              cycle={cycle}
              current={Boolean(user) && org.plan === id && org.billingCycle === cycle}
              onSelect={onSelect}
            />
          ))}
        </div>

        <LogoCloud label="Teams shipping with RepoStitch" />
      </Container>

      {/* Feature matrix */}
      <Container className="pb-16">
        <SectionHeader
          eyebrow="Compare"
          title="Every limit, in one table."
          description="Limits are enforced in-product. Upgrade paths are one click and prorate automatically."
        />
        <div className="overflow-x-auto rounded-md border border-outline">
          <table className="w-full min-w-[760px] border-collapse">
            <thead>
              <tr className="bg-surface/80">
                <th className="text-left px-4 py-3 font-mono text-[11px] uppercase tracking-wider text-on-surface-muted border-b border-outline">
                  Capability
                </th>
                {PLAN_ORDER.map((id) => (
                  <th key={id} className="text-left px-4 py-3 border-b border-outline">
                    <span className="font-label text-label-lg text-on-surface">{PLANS[id].name}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {FEATURE_MATRIX.map((row) => (
                <tr key={row.key} className="odd:bg-surface/30">
                  <td className="px-4 py-3 text-body-md text-on-surface-muted border-b border-outline/60">{row.label}</td>
                  {PLAN_ORDER.map((id) => (
                    <td key={id} className="px-4 py-3 border-b border-outline/60">
                      <Mono className={row.getValue(PLANS[id]) === '—' ? 'text-on-surface-muted/60' : 'text-on-surface'}>
                        {row.getValue(PLANS[id])}
                      </Mono>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Container>

      <Container className="pb-16">
        <SectionHeader eyebrow="Social proof" title="Builders don’t pay for promises." />
        <TestimonialGrid items={TESTIMONIALS.slice(0, 3)} />
      </Container>

      <Container className="pb-16">
        <SectionHeader eyebrow="FAQ" title="Pricing & product questions" />
        <div className="max-w-3xl">
          <FaqAccordion items={FAQS.filter((f) => f.category === 'Pricing' || f.category === 'Product').slice(0, 6)} />
          <div className="mt-4">
            <Button variant="secondary" size="md" onClick={() => navigate('/docs')} endIcon={<Icon name="arrowRight" className="w-4 h-4" />}>
              Read the full docs
            </Button>
          </div>
        </div>
      </Container>

      <CtaSection
        title="Shipping is the only metric that matters."
        description="Spin up your first stitch in the browser, then upgrade when your team needs seats, SSO or self-hosting."
        primary={user ? { label: 'Go to dashboard', to: '/dashboard' } : { label: 'Start free', to: '/signup' }}
        secondary={{ label: 'Book an enterprise call', to: '/contact?intent=enterprise' }}
        note="Free forever · no card · MIT licensed"
      />

      {checkoutTarget && (
        <CheckoutConfirmationModal
          open={Boolean(checkoutTarget)}
          onClose={() => setCheckoutTarget(null)}
          currentPlan={org.plan}
          currentBillingCycle={org.billingCycle}
          currentPeriodEnd={org.currentPeriodEnd}
          targetPlan={checkoutTarget.plan}
          targetBillingCycle={checkoutTarget.billingCycle}
          isSimulated={!getApiSessionToken()}
          onConfirm={async (payload) => {
            const res = await commitBillingChange(payload);
            if (res.ok) {
              navigate('/settings?tab=billing');
            }
            return res;
          }}
        />
      )}
    </MarketingLayout>
  );
}
