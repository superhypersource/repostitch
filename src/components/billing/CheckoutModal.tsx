import { useEffect, useMemo, useState } from 'react';
import {
  calculateProratedUpgradeCents,
  formatPrice,
  getMinSpendLimitDollars,
  PLANS,
  type BillingCycle,
  type PlanId,
} from '../../business/plans';
import {
  createBackendCheckoutSession,
  downgradeBackendPlan,
  type CheckoutSessionResponse,
} from '../../services/apiClient';
import { formatCurrencyCents } from '../../services/receiptPdf';
import { useOrgStore } from '../../org/orgStore';
import { Badge, Button, Dialog, Input, Mono } from '../../design-system';

export function isTrustedStripeCheckoutUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname === 'checkout.stripe.com';
  } catch {
    return false;
  }
}

export interface CheckoutModalProps {
  open: boolean;
  onClose: () => void;
  targetPlan: PlanId | null;
  initialCycle: BillingCycle;
  apiConnected: boolean;
  onCompleted?: (info: { mode: 'checkout' | 'downgrade' | 'local_preview'; plan: PlanId }) => void;
}

export function CheckoutModal({
  open,
  onClose,
  targetPlan,
  initialCycle,
  apiConnected,
  onCompleted,
}: CheckoutModalProps) {
  const { org, setPlan, setBillingCycle, setSpendLimitCents, addInvoice } = useOrgStore();
  const [cycle, setCycle] = useState<BillingCycle>(initialCycle);
  const [spendLimitInput, setSpendLimitInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<CheckoutSessionResponse | null>(null);

  const plan = targetPlan ? PLANS[targetPlan] : null;
  const isPaidTarget = targetPlan === 'pro' || targetPlan === 'team';
  const minSpendDollars = targetPlan ? getMinSpendLimitDollars(targetPlan) : 0;

  useEffect(() => {
    if (!open || !targetPlan) return;
    setCycle(initialCycle);
    const defaultCap = targetPlan === 'team' ? 100 : targetPlan === 'pro' ? 50 : 0;
    const existingCap =
      org.spendLimitCents !== null ? Math.round(org.spendLimitCents / 100) : 0;
    const suggested = Math.max(defaultCap, existingCap, getMinSpendLimitDollars(targetPlan));
    setSpendLimitInput(isPaidTarget ? String(suggested) : '');
    setError(null);
    setSession(null);
    setSubmitting(false);
  }, [open, targetPlan, initialCycle, org.spendLimitCents, isPaidTarget]);

  const pricing = useMemo(() => {
    if (!targetPlan) return { baseCents: 0, proratedCreditCents: 0, dueTodayCents: 0 };
    return calculateProratedUpgradeCents(org.plan, targetPlan, cycle);
  }, [org.plan, targetPlan, cycle]);

  if (!plan || !targetPlan) return null;

  const parsedSpendDollars = Number(spendLimitInput);
  const spendCapValid =
    !isPaidTarget ||
    (Number.isFinite(parsedSpendDollars) &&
      parsedSpendDollars >= minSpendDollars &&
      parsedSpendDollars <= 100_000);

  const handleConfirm = async () => {
    setError(null);

    if (targetPlan === 'free') {
      if (!apiConnected) {
        setPlan('free');
        setSpendLimitCents(null);
        onCompleted?.({ mode: 'local_preview', plan: 'free' });
        onClose();
        return;
      }
      setSubmitting(true);
      const res = await downgradeBackendPlan<{ plan: PlanId }>('free');
      setSubmitting(false);
      if (res.ok) {
        setPlan('free');
        setSpendLimitCents(null);
        onCompleted?.({ mode: 'downgrade', plan: 'free' });
        onClose();
      } else if (res.offline) {
        setPlan('free');
        setSpendLimitCents(null);
        onCompleted?.({ mode: 'local_preview', plan: 'free' });
        onClose();
      } else {
        setError(res.error);
      }
      return;
    }

    if (!isPaidTarget) return;

    if (!spendCapValid) {
      setError(
        `Set a monthly spending limit of at least $${minSpendDollars} (max $100,000) before checkout.`
      );
      return;
    }

    if (!apiConnected) {
      // Static / local-first deployment: clearly labeled preview mode
      const spendLimitCents = Math.round(parsedSpendDollars * 100);
      setPlan(targetPlan);
      setBillingCycle(cycle);
      setSpendLimitCents(spendLimitCents);
      const now = new Date();
      const invId = `INV-PREVIEW-${now.getTime().toString(36).toUpperCase().slice(-5)}`;
      addInvoice({
        id: invId,
        number: invId,
        date: now.toISOString().slice(0, 10),
        amountCents: pricing.dueTodayCents,
        currency: 'usd',
        status: 'paid',
        plan: targetPlan,
        billingCycle: cycle,
        spendLimitCents,
        orgName: org.name,
      });
      onCompleted?.({ mode: 'local_preview', plan: targetPlan });
      onClose();
      return;
    }

    setSubmitting(true);
    const idempotencyKey = `chk_${org.id}_${targetPlan}_${cycle}_${Math.round(parsedSpendDollars)}`;
    const res = await createBackendCheckoutSession({
      plan: targetPlan,
      billingCycle: cycle,
      spendLimitDollars: parsedSpendDollars,
      idempotencyKey,
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
    });
    setSubmitting(false);

    if (res.ok) {
      setSession(res.data);
      onCompleted?.({ mode: 'checkout', plan: targetPlan });
      if (
        typeof window !== 'undefined' &&
        res.data.checkoutUrl &&
        isTrustedStripeCheckoutUrl(res.data.checkoutUrl)
      ) {
        window.location.assign(res.data.checkoutUrl);
      }
      return;
    }

    if (res.offline) {
      setError('API server went offline. Reload to switch in local preview mode.');
      return;
    }

    setError(res.error);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={
        targetPlan === 'free'
          ? 'Downgrade to Free'
          : session
            ? 'Checkout session ready'
            : `Upgrade to ${plan.name}`
      }
      description={
        targetPlan === 'free'
          ? 'Free allows up to 3 projects, 1 seat, 3 repos per stitch, and 25 AI generations/month.'
          : apiConnected
            ? 'Configure your monthly spending cap before proceeding to Stripe Checkout. Your plan activates once payment is verified via webhook.'
            : 'Local preview mode: API server is offline, so no real payment will be charged.'
      }
      footer={
        session ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (typeof window !== 'undefined' && session.checkoutUrl) {
                  window.location.assign(session.checkoutUrl);
                }
              }}
            >
              Continue to payment
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => void handleConfirm()}
              disabled={submitting || !spendCapValid}
            >
              {submitting
                ? 'Creating checkout…'
                : targetPlan === 'free'
                  ? apiConnected
                    ? 'Confirm downgrade'
                    : 'Switch in local preview'
                  : apiConnected
                    ? `Proceed to Stripe Checkout (${formatCurrencyCents(pricing.dueTodayCents)})`
                    : `Apply ${plan.name} (local preview)`}
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-3">
        {!apiConnected && (
          <div className="rounded border border-warning/40 bg-warning/10 px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-body-md text-warning">
              Local preview mode — backend API is offline. No real billing occurs.
            </span>
            <Badge variant="soft" tone="warning">
              Preview
            </Badge>
          </div>
        )}

        {session ? (
          <div className="rounded border border-primary/40 bg-primary/5 p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-on-surface">
                Stripe Checkout Session Created
              </span>
              <Badge variant="soft" tone="secondary">
                {session.status}
              </Badge>
            </div>
            <Mono className="text-[11px] break-all">Session ID: {session.sessionId}</Mono>
            <Mono className="text-[11px]">
              Plan: {PLANS[session.plan].name} ({session.billingCycle}) · Monthly cap:{' '}
              {formatCurrencyCents(session.spendLimitCents)}/mo
            </Mono>
            <p className="text-body-md text-on-surface-muted">
              Your organization remains on <strong>{PLANS[org.plan].name}</strong> until Stripe
              confirms payment via webhook.
            </p>
          </div>
        ) : (
          <>
            {isPaidTarget && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-md text-on-surface-muted">
                    Billing cycle
                  </span>
                  <div className="inline-flex rounded border border-outline overflow-hidden">
                    {(['monthly', 'annual'] as BillingCycle[]).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCycle(c)}
                        className={`px-3 py-1 font-label text-label-md capitalize transition-colors ${
                          cycle === c
                            ? 'bg-surface-elevated text-on-surface'
                            : 'text-on-surface-muted hover:text-on-surface'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded border border-outline bg-surface/60 p-3 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-body-md">
                    <span className="text-on-surface-muted">
                      {plan.name} ({cycle})
                    </span>
                    <Mono className="text-on-surface">
                      {formatPrice(plan, cycle)} {cycle === 'annual' ? '/ yr' : '/ mo'}
                    </Mono>
                  </div>
                  {pricing.proratedCreditCents > 0 && (
                    <div className="flex items-center justify-between text-body-md">
                      <span className="text-success">Prorated credit</span>
                      <Mono className="text-success">
                        −{formatCurrencyCents(pricing.proratedCreditCents)}
                      </Mono>
                    </div>
                  )}
                  <div className="flex items-center justify-between border-t border-outline/60 pt-1.5 font-label text-label-md">
                    <span className="text-on-surface">Due today</span>
                    <Mono className="text-on-surface">
                      {formatCurrencyCents(pricing.dueTodayCents)}
                    </Mono>
                  </div>
                </div>

                <Input
                  label="Monthly spending limit (USD)"
                  type="number"
                  min={minSpendDollars}
                  max={100000}
                  step={1}
                  value={spendLimitInput}
                  onChange={(e) => setSpendLimitInput(e.target.value)}
                  hint={`Required before checkout. Minimum $${minSpendDollars}/month to cover the ${plan.name} base subscription and prevent runaway usage charges.`}
                  error={
                    spendLimitInput && !spendCapValid
                      ? `Enter an amount between $${minSpendDollars} and $100,000.`
                      : undefined
                  }
                />
              </>
            )}

            {error && (
              <div
                role="alert"
                className="rounded border border-error/40 bg-error/10 px-3 py-2 text-body-md text-error"
              >
                {error}
              </div>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
