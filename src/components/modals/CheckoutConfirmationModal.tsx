import { useEffect, useState, type FormEvent } from 'react';
import {
  formatPrice,
  formatPriceSuffix,
  PLANS,
  type BillingCycle,
  type PlanId,
} from '../../business/plans';
import {
  isPlanDowngrade,
  resolveCouponDiscount,
} from '../../org/orgStore';
import { Badge, Button, Dialog, Input, Mono } from '../../design-system';
import { Icon } from '../ui/Icon';

export interface CheckoutConfirmationPayload {
  plan: PlanId;
  billingCycle: BillingCycle;
  couponCode?: string;
  paymentMethodLast4?: string;
}

export interface CheckoutConfirmationModalProps {
  open: boolean;
  onClose: () => void;
  currentPlan: PlanId;
  currentBillingCycle: BillingCycle;
  currentPeriodEnd: string;
  targetPlan: PlanId;
  targetBillingCycle: BillingCycle;
  isSimulated?: boolean;
  onConfirm: (payload: CheckoutConfirmationPayload) => Promise<{ ok: boolean; error?: string }>;
}

function formatCardNumber(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiry(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function formatPeriodDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 10);
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function CheckoutConfirmationModal({
  open,
  onClose,
  currentPlan,
  currentBillingCycle,
  currentPeriodEnd,
  targetPlan,
  targetBillingCycle,
  isSimulated = false,
  onConfirm,
}: CheckoutConfirmationModalProps) {
  const [selectedCycle, setSelectedCycle] = useState<BillingCycle>(targetBillingCycle);
  const [cardholderName, setCardholderName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvc, setCvc] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [couponFeedback, setCouponFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Reset all ephemeral payment fields whenever the modal opens/closes or target changes.
  // Raw card numbers and CVCs are never persisted to storage, Zustand, or audit logs.
  useEffect(() => {
    if (open) {
      setSelectedCycle(targetBillingCycle);
      setCardholderName('');
      setCardNumber('');
      setExpiry('');
      setCvc('');
      setPostalCode('');
      setCouponInput('');
      setAppliedCoupon(null);
      setCouponFeedback(null);
      setError(null);
      setSubmitting(false);
    } else {
      setCardNumber('');
      setCvc('');
    }
  }, [open, targetPlan, targetBillingCycle]);

  const currentPlanObj = PLANS[currentPlan];
  const targetPlanObj = PLANS[targetPlan];
  const downgrade = isPlanDowngrade(currentPlan, targetPlan);
  const isCycleSwitch = !downgrade && targetPlan === currentPlan && selectedCycle !== currentBillingCycle;

  const basePrice =
    (selectedCycle === 'monthly' ? targetPlanObj.priceMonthly : targetPlanObj.priceAnnual) ?? 0;
  const { discountRate } = resolveCouponDiscount(appliedCoupon ?? undefined);
  const discountAmount = Number((basePrice * discountRate).toFixed(2));
  const dueToday = downgrade ? 0 : Math.max(0, Number((basePrice - discountAmount).toFixed(2)));
  const requiresPaymentMethod = !downgrade && dueToday > 0;

  const handleApplyCoupon = () => {
    const trimmed = couponInput.trim().toUpperCase();
    if (!trimmed) {
      setAppliedCoupon(null);
      setCouponFeedback(null);
      return;
    }
    const { code, discountRate: rate } = resolveCouponDiscount(trimmed);
    if (code && rate > 0) {
      setAppliedCoupon(code);
      setCouponFeedback(`Applied ${code} (${Math.round(rate * 100)}% off).`);
    } else {
      setAppliedCoupon(null);
      setCouponFeedback('Invalid coupon code. Try LAUNCH10, SAVE20, or STITCH25.');
    }
  };

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (submitting) return;
    setError(null);

    let paymentMethodLast4: string | undefined;
    if (requiresPaymentMethod) {
      const digits = cardNumber.replace(/\D/g, '');
      const cvcDigits = cvc.replace(/\D/g, '');
      const expMatch = expiry.trim().match(/^(0[1-9]|1[0-2])\/(\d{2})$/);

      if (!cardholderName.trim()) {
        setError('Enter the cardholder name to confirm payment.');
        return;
      }
      if (digits.length < 12 || digits.length > 19) {
        setError('Enter a valid card number (12–19 digits).');
        return;
      }
      if (!expMatch) {
        setError('Enter a valid expiration date in MM/YY format.');
        return;
      }
      if (cvcDigits.length < 3 || cvcDigits.length > 4) {
        setError('Enter a valid 3- or 4-digit CVC.');
        return;
      }
      paymentMethodLast4 = digits.slice(-4);
    }

    setSubmitting(true);
    try {
      const result = await onConfirm({
        plan: targetPlan,
        billingCycle: selectedCycle,
        ...(appliedCoupon ? { couponCode: appliedCoupon } : {}),
        ...(paymentMethodLast4 ? { paymentMethodLast4 } : {}),
      });

      if (!result.ok) {
        setError(result.error ?? 'Unable to complete billing update. Please try again.');
        setSubmitting(false);
        return;
      }

      // Clear sensitive ephemeral values before closing
      setCardNumber('');
      setCvc('');
      setSubmitting(false);
      onClose();
    } catch {
      setError('Unexpected error while confirming checkout. Please try again.');
      setSubmitting(false);
    }
  };

  const modalTitle = downgrade
    ? `Schedule downgrade to ${targetPlanObj.name}`
    : isCycleSwitch
      ? `Switch to ${selectedCycle} billing`
      : `Confirm upgrade to ${targetPlanObj.name}`;

  const modalDescription = downgrade
    ? `Your ${currentPlanObj.name} entitlements stay active until the end of your current period.`
    : `Review your ${targetPlanObj.name} subscription details before confirming.`;

  const confirmLabel = submitting
    ? 'Processing…'
    : downgrade
      ? `Schedule downgrade to ${targetPlanObj.name}`
      : dueToday > 0
        ? `Confirm & pay $${dueToday.toFixed(2)}`
        : `Confirm switch to ${targetPlanObj.name}`;

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={modalTitle}
      description={modalDescription}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => void handleSubmit()}
            disabled={submitting}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4" noValidate>
        {isSimulated && (
          <div
            role="status"
            className="rounded border border-secondary/40 bg-secondary/10 px-3 py-2.5 flex items-start gap-2.5"
          >
            <Badge variant="soft" tone="secondary" className="shrink-0 mt-0.5">
              Simulated checkout
            </Badge>
            <p className="text-body-md text-on-surface-muted">
              Offline demo mode is active (no live backend session). Explicit confirmation is still
              required, and no backdated historical invoices will be created.
            </p>
          </div>
        )}

        {/* Order summary */}
        <div className="rounded-md border border-outline bg-surface-muted/40 p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-label text-label-lg text-on-surface">
                {targetPlanObj.name} plan
              </div>
              <Mono className="text-[11px]">
                {currentPlanObj.name} ({currentBillingCycle}) → {targetPlanObj.name} ({selectedCycle})
              </Mono>
            </div>
            <div className="text-right">
              <div className="font-display text-title-md text-on-background tabular-nums">
                {formatPrice(targetPlanObj, selectedCycle)}
              </div>
              <Mono className="text-[11px]">{formatPriceSuffix(targetPlanObj, selectedCycle)}</Mono>
            </div>
          </div>

          {!downgrade && targetPlan !== 'free' && (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline/60">
              <span className="font-label text-label-md text-on-surface-muted">Billing cycle</span>
              <div
                role="group"
                aria-label="Checkout billing cycle"
                className="inline-flex rounded border border-outline overflow-hidden"
              >
                {(['monthly', 'annual'] as BillingCycle[]).map((cycle) => (
                  <button
                    key={cycle}
                    type="button"
                    aria-pressed={selectedCycle === cycle}
                    onClick={() => setSelectedCycle(cycle)}
                    className={`px-2.5 py-1 font-label text-label-md capitalize transition-colors ${
                      selectedCycle === cycle
                        ? 'bg-surface-elevated text-on-surface'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {cycle}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1.5 pt-2 border-t border-outline/60 text-body-md">
            <div className="flex items-center justify-between text-on-surface-muted">
              <span>Plan subtotal</span>
              <Mono className="tabular-nums">${basePrice.toFixed(2)}</Mono>
            </div>
            {appliedCoupon && discountAmount > 0 && (
              <div className="flex items-center justify-between text-success">
                <span>Coupon ({appliedCoupon})</span>
                <Mono className="tabular-nums text-success">−${discountAmount.toFixed(2)}</Mono>
              </div>
            )}
            <div className="flex items-center justify-between font-label text-label-lg text-on-surface pt-1">
              <span>Total due today</span>
              <Mono className="tabular-nums text-on-surface">${dueToday.toFixed(2)}</Mono>
            </div>
          </div>

          <p className="text-[12px] text-on-surface-muted leading-relaxed pt-1 border-t border-outline/60">
            {downgrade
              ? `Period-end change: This downgrade takes effect on ${formatPeriodDate(currentPeriodEnd)}. Your ${currentPlanObj.name} limits remain active until then.`
              : 'Proration: Upgrades and billing cycle changes apply immediately with prorated credit for unused time in your current period.'}
          </p>
        </div>

        {/* Stripe-compatible payment method section */}
        {requiresPaymentMethod && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-on-surface">Payment method</span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-on-surface-muted">
                <Icon name="lock" className="w-3 h-3" />
                Stripe-compatible · not stored locally
              </span>
            </div>

            <Input
              label="Cardholder name"
              placeholder="Ada Lovelace"
              autoComplete="cc-name"
              value={cardholderName}
              onChange={(e) => setCardholderName(e.target.value)}
              disabled={submitting}
            />

            <Input
              label="Card number"
              placeholder="4242 4242 4242 4242"
              inputMode="numeric"
              autoComplete="cc-number"
              value={cardNumber}
              onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
              disabled={submitting}
            />

            <div className="grid grid-cols-3 gap-2.5">
              <Input
                label="Expiry"
                placeholder="12/28"
                inputMode="numeric"
                autoComplete="cc-exp"
                value={expiry}
                onChange={(e) => setExpiry(formatExpiry(e.target.value))}
                disabled={submitting}
              />
              <Input
                label="CVC"
                placeholder="424"
                inputMode="numeric"
                autoComplete="cc-csc"
                maxLength={4}
                value={cvc}
                onChange={(e) => setCvc(e.target.value.replace(/\D/g, '').slice(0, 4))}
                disabled={submitting}
              />
              <Input
                label="ZIP / Postal"
                placeholder="94107"
                autoComplete="postal-code"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value.slice(0, 12))}
                disabled={submitting}
              />
            </div>

            {/* Optional coupon code */}
            <div className="flex flex-col gap-1.5 pt-1">
              <div className="flex items-end gap-2">
                <Input
                  label="Coupon code (optional)"
                  placeholder="SAVE20"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  wrapperClassName="flex-1"
                  disabled={submitting}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={handleApplyCoupon}
                  disabled={submitting}
                >
                  Apply
                </Button>
              </div>
              {couponFeedback && (
                <Mono
                  className={`text-[11px] ${appliedCoupon ? 'text-success' : 'text-warning'}`}
                >
                  {couponFeedback}
                </Mono>
              )}
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded border border-error/40 bg-error/10 px-3 py-2 text-body-md text-error"
          >
            {error}
          </div>
        )}
      </form>
    </Dialog>
  );
}
