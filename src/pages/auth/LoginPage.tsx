import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { DEMO_CREDENTIALS, useAuthStore } from '../../auth/authStore';
import { Button, Input, Mono } from '../../design-system';
import { trackFunnelEvent } from '../../services/telemetry';
import { AuthLayout, OAuthButtons, OrDivider } from './AuthLayout';

interface LocationState {
  from?: string;
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn, signInOAuth } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const from = (location.state as LocationState | null)?.from ?? '/dashboard';

  useEffect(() => {
    trackFunnelEvent('login_view', undefined, '/login');
  }, []);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    trackFunnelEvent('login_submit', undefined, '/login');
    const result = signIn({ email, password });
    if (!result.ok) {
      setError(result.error ?? 'Unable to sign in.');
      trackFunnelEvent('login_error', { outcome: 'error' }, '/login');
      return;
    }
    trackFunnelEvent('login_success', { outcome: 'success' }, '/login');
    navigate(from, { replace: true });
  };

  const useDemo = () => {
    trackFunnelEvent('login_demo', undefined, '/login');
    const result = signIn(DEMO_CREDENTIALS);
    if (result.ok) {
      trackFunnelEvent('login_success', { outcome: 'success' }, '/login');
      navigate(from, { replace: true });
    } else {
      trackFunnelEvent('login_error', { outcome: 'error' }, '/login');
      setError(result.error ?? 'Demo sign-in failed.');
    }
  };

  const oauth = (provider: 'github' | 'google') => {
    trackFunnelEvent('login_oauth', { provider }, '/login');
    signInOAuth(provider);
    trackFunnelEvent('login_success', { provider, outcome: 'success' }, '/login');
    navigate(from, { replace: true });
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to your workspace to keep stitching."
      footer={
        <span className="text-body-md text-on-surface-muted">
          New to RepoStitch?{' '}
          <Link to="/signup" className="text-secondary hover:underline">
            Create an account
          </Link>
        </span>
      }
    >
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