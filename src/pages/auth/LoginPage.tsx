import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { DEMO_CREDENTIALS, useAuthStore } from '../../auth/authStore';
import { useOrgStore } from '../../org/orgStore';
import { clearPendingStitch, getPendingStitch } from '../../services/pendingStitch';
import { Badge, Button, Input, Mono } from '../../design-system';
import { AuthLayout, OAuthButtons, OrDivider } from './AuthLayout';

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
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nextAction = params.get('next');
  const pendingStitch = nextAction === 'save' ? getPendingStitch() : null;
  const from = (location.state as LocationState | null)?.from ?? '/dashboard';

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
    setError(null);
    setSubmitting(true);
    try {
      const result = await signIn({ email, password });
      if (!result.ok) {
        setError(result.error ?? 'Unable to sign in.');
        return;
      }
      await persistPendingStitchIfAny();
      navigate(nextAction === 'save' ? '/dashboard' : from, { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  const useDemo = async () => {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const result = await signIn(DEMO_CREDENTIALS);
      if (result.ok) {
        await persistPendingStitchIfAny();
        navigate(nextAction === 'save' ? '/dashboard' : from, { replace: true });
      } else {
        setError(result.error ?? 'Demo sign-in failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const oauth = async (provider: 'github' | 'google') => {
    signInOAuth(provider);
    await persistPendingStitchIfAny();
    navigate(nextAction === 'save' ? '/dashboard' : from, { replace: true });
  };

  const signupLink = nextAction === 'save' ? '/signup?next=save' : '/signup';

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to your workspace to keep stitching."
      footer={
        <span className="text-body-md text-on-surface-muted">
          New to RepoStitch?{' '}
          <Link to={signupLink} className="text-secondary hover:underline">
            Create an account
          </Link>
        </span>
      }
    >
      {pendingStitch && (
        <div className="mb-4">
          <Badge variant="soft" tone="secondary">
            Sign in to save “{pendingStitch.name}”
          </Badge>
        </div>
      )}
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3" noValidate>
        <OAuthButtons onOAuth={(provider) => void oauth(provider)} />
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
        <Button type="submit" variant="primary" size="md" fullWidth disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </Button>
        <button
          type="button"
          onClick={() => void useDemo()}
          disabled={submitting}
          className="font-label text-label-md text-on-surface-muted hover:text-secondary transition-colors disabled:opacity-50"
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
