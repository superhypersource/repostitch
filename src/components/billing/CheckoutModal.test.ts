import { describe, expect, it } from 'vitest';
import { isTrustedStripeCheckoutUrl } from './CheckoutModal';

describe('isTrustedStripeCheckoutUrl', () => {
  it('accepts valid HTTPS Stripe Checkout URLs', () => {
    expect(isTrustedStripeCheckoutUrl('https://checkout.stripe.com/c/pay/cs_test_123')).toBe(true);
    expect(isTrustedStripeCheckoutUrl('https://checkout.stripe.com/pay/cs_live_abc')).toBe(true);
  });

  it('rejects host-spoofing, non-HTTPS, and malformed URLs', () => {
    expect(isTrustedStripeCheckoutUrl('https://checkout.stripe.com.evil.example/pay')).toBe(false);
    expect(isTrustedStripeCheckoutUrl('http://checkout.stripe.com/c/pay/cs_test_123')).toBe(false);
    expect(isTrustedStripeCheckoutUrl('https://evil.example/https://checkout.stripe.com')).toBe(false);
    expect(isTrustedStripeCheckoutUrl('javascript:alert(1)')).toBe(false);
    expect(isTrustedStripeCheckoutUrl('not-a-url')).toBe(false);
  });
});
