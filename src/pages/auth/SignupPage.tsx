import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useAuthStore } from '../../auth/authStore';
import { useOrgStore } from '../../org/orgStore';
import type { PlanId } from '../../business/plans';
import { Badge, Button, Input, Mono } from '../../design-system';
import { AuthLayout, OAuthButtons, OrDivider } from './AuthLayout';

interface SignupErrors {
  name?: string;
  email?: string;
  password?: string;
  terms?: string;
  form?: string;
}

export function SignupPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { signUp, signInOAuth } = useAuthStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [errors, setErrors] = useState<SignupErrors>({});

  const plan = params.get('plan');
  const selectedPlan: PlanId | null =
    plan === 'free' || plan === 'pro' || plan === 'team' ? plan : null;
  const planLabel = selectedPlan ? selectedPlan.charAt(0).toUpperCase() + selectedPlan.slice(1) : null;

  const clearFieldError = (field: keyof SignupErrors) => {
    setErrors((prev) =>
      prev[field] || prev.form ? { ...prev, [field]: undefined, form: undefined } : prev
    );
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!accepted) {
      setErrors({ terms: 'Please accept the Terms and Privacy Policy to continue.' });
      return;
    }
    const result = signUp({ name, email, password });
    if (!result.ok) {
      const target = result.field ?? 'form';
      setErrors({ [target]: result.error ?? 'Unable to create your account.' });
      return;
    }
    if (selectedPlan) {
      useOrgStore.getState().setPlan(selectedPlan);
    }
    navigate('/dashboard', { replace: true });
  };

  const oauth = (provider: 'github' | 'google') => {
    if (!accepted) {
      setErrors({ terms: 'Please accept the Terms and Privacy Policy to continue.' });
      return;
    }
    const result = signInOAuth(provider);
    if (!result.ok) {
      const target = result.field ?? 'form';
      setErrors({ [target]: result.error ?? 'OAuth sign-in is not available in local demo mode.' });
      return;
    }
    if (selectedPlan) {
      useOrgStore.getState().setPlan(selectedPlan);
    }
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
          label="Full name"
          type="text"
          autoComplete="name"
          placeholder="Ada Lovelace"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            clearFieldError('name');
          }}
          error={errors.name}
        />
        <Input
          label="Work email"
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
          autoComplete="new-password"
          placeholder="At least 8 characters"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            clearFieldError('password');
          }}
          hint="Use 8+ characters. This demo stores a local hash only."
          error={errors.password}
        />
        <div className="flex flex-col gap-1.5">
          <label className="flex items-start gap-2 text-body-md text-on-surface-muted cursor-pointer">
            <input
              type="checkbox"
              checked={accepted}
              aria-invalid={errors.terms ? true : undefined}
              aria-describedby={errors.terms ? 'signup-terms-error' : undefined}
              onChange={(e) => {
                setAccepted(e.target.checked);
                clearFieldError('terms');
              }}
              className="mt-1 w-4 h-4 rounded border-outline bg-surface text-primary focus:ring-primary"
            />
            <span>
              I agree to the{' '}
              <Link to="/terms" className="text-secondary hover:underline">Terms</Link> and{' '}
              <Link to="/privacy" className="text-secondary hover:underline">Privacy Policy</Link>.
            </span>
          </label>
          {errors.terms && (
            <p id="signup-terms-error" role="alert" className="font-label text-label-md text-error">
              {errors.terms}
            </p>
          )}
        </div>
        <Button type="submit" variant="primary" size="md" fullWidth>
          Create free account
        </Button>
        <Mono className="text-[11px] text-center">No credit card required · cancel anytime</Mono>
      </form>
    </AuthLayout>
  );
}