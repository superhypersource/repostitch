import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { DEMO_CREDENTIALS, useAuthStore } from '../../auth/authStore';
import { Button, Input, Mono } from '../../design-system';
import { AuthLayout, OAuthButtons, OrDivider } from './AuthLayout';

interface LocationState {
  from?: string;
}

interface LoginErrors {
  email?: string;
  password?: string;
  form?: string;
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn, signInOAuth } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<LoginErrors>({});

  const from = (location.state as LocationState | null)?.from ?? '/dashboard';

  const clearFieldError = (field: keyof LoginErrors) => {
    setErrors((prev) =>
      prev[field] || prev.form ? { ...prev, [field]: undefined, form: undefined } : prev
    );
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const result = signIn({ email, password });
    if (!result.ok) {
      const target: keyof LoginErrors =
        result.field === 'email' || result.field === 'password' ? result.field : 'form';
      setErrors({ [target]: result.error ?? 'Unable to sign in.' });
      return;
    }
    navigate(from, { replace: true });
  };

  const useDemo = () => {
    const result = signIn(DEMO_CREDENTIALS);
    if (result.ok) navigate(from, { replace: true });
    else setErrors({ form: result.error ?? 'Demo sign-in failed.' });
  };

  const oauth = (provider: 'github' | 'google') => {
    const result = signInOAuth(provider);
    if (!result.ok) {
      setErrors({ form: result.error ?? 'OAuth sign-in is not available in local demo mode.' });
      return;
    }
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
        {errors.form && (
          <div
            role="alert"
            className="rounded border border-error/40 bg-error/10 px-3 py-2 font-label text-label-md text-error"
          >
            {errors.form}
          </div>
        )}
        <OrDivider />
        <Input
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            clearFieldError('email');
          }}
          error={errors.email}
        />
        <Input
          label="Password"
          type="password"
          autoComplete="current-password"
          placeholder="At least 8 characters"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            clearFieldError('password');
          }}
          error={errors.password}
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