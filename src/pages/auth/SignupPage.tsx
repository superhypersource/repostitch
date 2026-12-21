import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useAuthStore } from '../../auth/authStore';
import { useOrgStore } from '../../org/orgStore';
import type { PlanId } from '../../business/plans';
import { clearPendingStitch, getPendingStitch } from '../../services/pendingStitch';
import { Badge, Button, Input, Mono } from '../../design-system';
import { AuthLayout, OAuthButtons, OrDivider } from './AuthLayout';

export function SignupPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { signUp, signInOAuth } = useAuthStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const plan = params.get('plan');
  const nextAction = params.get('next');
  const pendingStitch = nextAction === 'save' ? getPendingStitch() : null;
  const selectedPlan: PlanId | null =
    plan === 'free' || plan === 'pro' || plan === 'team' ? plan : null;
  const planLabel = selectedPlan ? selectedPlan.charAt(0).toUpperCase() + selectedPlan.slice(1) : null;

  const persistPendingStitchIfAny = async () => {
    if (nextAction !== 'save') return;
    const pending = getPendingStitch();
    if (!pending) return;
    await useOrgStore.getState().createProjectAsync({
      name: pending.name,
      description: pending.description,
      repoSlugs: pending.repoSlugs,
      presetId: pending.presetId,
      status: pending.status,
    });
    clearPendingStitch();
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (submitting) return;
    if (!accepted) {
      setError('Please accept the Terms and Privacy Policy to continue.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const result = await signUp({ name, email, password });
      if (!result.ok) {
        setError(result.error ?? 'Unable to create your account.');
        return;
      }
      if (selectedPlan && useOrgStore.getState().org.plan !== selectedPlan) {
        useOrgStore.getState().setPlan(selectedPlan);
      }
      await persistPendingStitchIfAny();
      navigate('/dashboard', { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  const oauth = async (provider: 'github' | 'google') => {
    signInOAuth(provider);
    if (selectedPlan && useOrgStore.getState().org.plan !== selectedPlan) {
      useOrgStore.getState().setPlan(selectedPlan);
    }
    await persistPendingStitchIfAny();
    navigate('/dashboard', { replace: true });
  };

  const loginLink = nextAction === 'save' ? '/login?next=save' : '/login';

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Start free. Upgrade only when you ship."
      footer={
        <span className="text-body-md text-on-surface-muted">
          Already have an account?{' '}
          <Link to={loginLink} className="text-secondary hover:underline">
            Sign in
          </Link>
        </span>
      }
    >
      {(planLabel || pendingStitch) && (
        <div className="mb-4 flex flex-wrap gap-2">
          {planLabel && (
            <Badge variant="soft" tone="primary">Selected plan: {planLabel}</Badge>
          )}
          {pendingStitch && (
            <Badge variant="soft" tone="secondary">
              Sign up to save “{pendingStitch.name}”
            </Badge>
          )}
        </div>
      )}
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3" noValidate>
        <OAuthButtons onOAuth={(provider) => void oauth(provider)} />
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
          hint="Use at least 8 characters."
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
        <Button type="submit" variant="primary" size="md" fullWidth disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create free account'}
        </Button>
        <Mono className="text-[11px] text-center">No credit card required · cancel anytime</Mono>
      </form>
    </AuthLayout>
  );
}
