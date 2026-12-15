import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { isValidEmail, useAuthStore } from '../../auth/authStore';
import { useOrgStore } from '../../org/orgStore';
import type { PlanId } from '../../business/plans';
import { Badge, Button, Checkbox, FieldError, Input, Mono } from '../../design-system';
import { AuthLayout, OAuthButtons, OrDivider } from './AuthLayout';

interface SignupFieldErrors {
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
  const [fieldErrors, setFieldErrors] = useState<SignupFieldErrors>({});

  const plan = params.get('plan');
  const selectedPlan: PlanId | null =
    plan === 'free' || plan === 'pro' || plan === 'team' ? plan : null;
  const planLabel = selectedPlan ? selectedPlan.charAt(0).toUpperCase() + selectedPlan.slice(1) : null;

  const clearFieldError = (field: keyof SignupFieldErrors) => {
    setFieldErrors((prev) => {
      if (!prev[field] && !prev.form) return prev;
      const next = { ...prev };
      delete next[field];
      delete next.form;
      return next;
    });
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const nextErrors: SignupFieldErrors = {};
    if (!name.trim()) {
      nextErrors.name = 'Please enter your name.';
    }
    if (!isValidEmail(email)) {
      nextErrors.email = 'Enter a valid work email address.';
    }
    if (password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.';
    }
    if (!accepted) {
      nextErrors.terms = 'Please accept the Terms and Privacy Policy to continue.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    const result = signUp({ name, email, password });
    if (!result.ok) {
      const msg = result.error ?? 'Unable to create your account.';
      if (/email/i.test(msg)) {
        setFieldErrors({ email: msg });
      } else if (/password/i.test(msg)) {
        setFieldErrors({ password: msg });
      } else if (/name/i.test(msg)) {
        setFieldErrors({ name: msg });
      } else {
        setFieldErrors({ form: msg });
      }
      return;
    }
    setFieldErrors({});
    if (selectedPlan) {
      useOrgStore.getState().setPlan(selectedPlan);
    }
    navigate('/dashboard', { replace: true });
  };

  const oauth = (provider: 'github' | 'google') => {
    signInOAuth(provider);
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
          error={fieldErrors.name}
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
          error={fieldErrors.email}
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
          error={fieldErrors.password}
        />
        <Checkbox
          checked={accepted}
          onChange={(e) => {
            setAccepted(e.target.checked);
            clearFieldError('terms');
          }}
          error={fieldErrors.terms}
          label={
            <>
              I agree to the{' '}
              <Link to="/terms" className="text-secondary hover:underline">Terms</Link> and{' '}
              <Link to="/privacy" className="text-secondary hover:underline">Privacy Policy</Link>.
            </>
          }
        />
        <FieldError id="signup-form-error" message={fieldErrors.form} />
        <Button type="submit" variant="primary" size="md" fullWidth>
          Create free account
        </Button>
        <Mono className="text-[11px] text-center">No credit card required · cancel anytime</Mono>
      </form>
    </AuthLayout>
  );
}