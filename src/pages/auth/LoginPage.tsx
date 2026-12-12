import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import {
  applyAuthBillingIntent,
  buildAuthUrl,
  getPaidPlanSummary,
  isPaidSignupPlan,
  parseAuthIntent,
  resolvePostAuthDestination,
} from '../../auth/authIntent';
import { DEMO_CREDENTIALS, useAuthStore } from '../../auth/authStore';
import { useOrgStore } from '../../org/orgStore';
import { Button, Input, Mono } from '../../design-system';
import { AuthLayout, OAuthButtons, OrDivider, SelectedPlanBanner } from './AuthLayout';

interface LocationState {
  from?: string;
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const { signIn, signInOAuth } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const stateFrom = (location.state as LocationState | null)?.from;
  const intent = parseAuthIntent(params, stateFrom);
  const paidSummary = isPaidSignupPlan(intent.plan)
    ? getPaidPlanSummary(intent.plan, intent.cycle)
    : null;
  const destination = resolvePostAuthDestination(intent, 'login');
  const signupHref = buildAuthUrl('/signup', intent);

  const completeSignIn = () => {
    applyAuthBillingIntent(intent, useOrgStore.getState());
    navigate(destination, { replace: true });
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const result = signIn({ email, password });
    if (!result.ok) {
      setError(result.error ?? 'Unable to sign in.');
      return;
    }
    completeSignIn();
  };

  const useDemo = () => {
    const result = signIn(DEMO_CREDENTIALS);
    if (result.ok) completeSignIn();
    else setError(result.error ?? 'Demo sign-in failed.');
  };

  const oauth = (provider: 'github' | 'google') => {
    signInOAuth(provider);
    completeSignIn();
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to your workspace to keep stitching."
      footer={
        <span className="text-body-md text-on-surface-muted">
          New to RepoStitch?{' '}
          <Link to={signupHref} className="text-secondary hover:underline">
            Create an account
          </Link>
        </span>
      }
    >
      {paidSummary && <SelectedPlanBanner summary={paidSummary} />}
      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        <OAuthButtons onOAuth={oauth} />
        <OrDivider />
        <Input
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={error ?? undefined}
        />
        <Input
          label="Password"
          type="password"
          autoComplete="current-password"
          placeholder="At least 8 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" variant="primary" size="md" fullWidth>
          Sign in
        </Button>
        <button
          type="button"
          onClick={useDemo}
          className="font-label text-label-md text-on-surface-muted hover:text-secondary transition-colors"
        >
          Use the demo account →
        </button>
        <Mono className="text-[11px] text-center">
          Demo: {DEMO_CREDENTIALS.email} · {DEMO_CREDENTIALS.password}
        </Mono>
      </form>
    </AuthLayout>
  );
}