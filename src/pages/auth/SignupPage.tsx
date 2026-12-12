import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useAuthStore } from '../../auth/authStore';
import { useOrgStore } from '../../org/orgStore';
import type { PlanId } from '../../business/plans';
import { Badge, Button, Input, Mono } from '../../design-system';
import { trackFunnelEvent } from '../../services/telemetry';
import { AuthLayout, OAuthButtons, OrDivider } from './AuthLayout';

export function SignupPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { signUp, signInOAuth } = useAuthStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const plan = params.get('plan');
  const selectedPlan: PlanId | null =
    plan === 'free' || plan === 'pro' || plan === 'team' ? plan : null;
  const planLabel = selectedPlan ? selectedPlan.charAt(0).toUpperCase() + selectedPlan.slice(1) : null;

  useEffect(() => {
    trackFunnelEvent('signup_view', selectedPlan ? { planId: selectedPlan } : undefined, '/signup');
  }, [selectedPlan]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    trackFunnelEvent('signup_submit', selectedPlan ? { planId: selectedPlan } : undefined, '/signup');
    if (!accepted) {
      setError('Please accept the Terms and Privacy Policy to continue.');
      trackFunnelEvent('signup_error', { outcome: 'error' }, '/signup');
      return;
    }
    const result = signUp({ name, email, password });
    if (!result.ok) {
      setError(result.error ?? 'Unable to create your account.');
      trackFunnelEvent('signup_error', { outcome: 'error' }, '/signup');
      return;
    }
    if (selectedPlan) {
      useOrgStore.getState().setPlan(selectedPlan);
    }
    trackFunnelEvent(
      'signup_success',
      selectedPlan ? { planId: selectedPlan, outcome: 'success' } : { outcome: 'success' },
      '/signup'
    );
    navigate('/dashboard', { replace: true });
  };

  const oauth = (provider: 'github' | 'google') => {
    trackFunnelEvent(
      'signup_oauth',
      selectedPlan ? { provider, planId: selectedPlan } : { provider },
      '/signup'
    );
    signInOAuth(provider);
    if (selectedPlan) {
      useOrgStore.getState().setPlan(selectedPlan);
    }
    trackFunnelEvent(
      'signup_success',
      selectedPlan ? { provider, planId: selectedPlan, outcome: 'success' } : { provider, outcome: 'success' },
      '/signup'
    );
    navigate('/dashboard', { replace: true });
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Start free. Upgrade only when you ship."
      footer={
        <span className="text-body-md text-on-surface-muted">
          Already have an account?{' '}
          <Link to="/login" className="text-secondary hover:underline">
            Sign in
          </Link>
        </span>
      }
    >
      {planLabel && (
        <div className="mb-4">
          <Badge variant="soft" tone="primary">Selected plan: {planLabel}</Badge>
        </div>
      )}
      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        <OAuthButtons onOAuth={oauth} />
        <OrDivider />
        <Input
          label="Full name"
          type="text"
          autoComplete="name"
          placeholder="Ada Lovelace"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Input
          label="Work email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Input
          label="Password"
          type="password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint="Use 8+ characters. This demo stores a local hash only."
          error={error ?? undefined}
        />
        <label className="flex items-start gap-2 text-body-md text-on-surface-muted cursor-pointer">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            className="mt-1 w-4 h-4 rounded border-outline bg-surface text-primary focus:ring-primary"
          />
          <span>
            I agree to the{' '}
            <Link to="/terms" className="text-secondary hover:underline">Terms</Link> and{' '}
            <Link to="/privacy" className="text-secondary hover:underline">Privacy Policy</Link>.
          </span>
        </label>
        <Button type="submit" variant="primary" size="md" fullWidth>
          Create free account
        </Button>
        <Mono className="text-[11px] text-center">No credit card required · cancel anytime</Mono>
      </form>
    </AuthLayout>
  );
}