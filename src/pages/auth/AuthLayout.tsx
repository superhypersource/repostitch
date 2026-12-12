import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { PaidPlanSummary } from '../../auth/authIntent';
import { RepoStitchLogo, GitHubIcon } from '../../components/Logo';
import { SkipLink } from '../../components/layout/SkipLink';
import { Badge, Body, Card, Container, Mono, StatusDot, Title } from '../../design-system';

export interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}

export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  return (
    <div className="min-h-screen relative overflow-x-clip dot-grid-bg bg-background text-on-background flex flex-col">
      <SkipLink />
      <div
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[320px] rounded-full bg-primary/15 blur-[120px]"
        aria-hidden="true"
      />
      <header className="relative z-10">
        <Container className="h-16 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2.5" aria-label="RepoStitch home">
            <span className="w-8 h-8 rounded bg-surface border border-outline-strong flex items-center justify-center shadow-[0_0_16px_rgba(139,92,246,0.28)]">
              <RepoStitchLogo size={18} />
            </span>
            <span className="font-headline text-title-md text-on-background tracking-tight">RepoStitch</span>
          </Link>
          <Link to="/" className="font-label text-label-md text-on-surface-muted hover:text-on-surface transition-colors">
            ← Back to site
          </Link>
        </Container>
      </header>

      <main id="main-content" tabIndex={-1} className="relative z-10 flex-1 focus:outline-none">
        <Container className="py-10 lg:py-16 grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
          <div className="w-full max-w-md mx-auto lg:mx-0">
            <div className="flex flex-col gap-1.5 mb-6">
              <h1 className="font-headline text-headline-md text-on-background">{title}</h1>
              <p className="text-body-md text-on-surface-muted">{subtitle}</p>
            </div>
            {children}
            <div className="mt-5 text-center">{footer}</div>
          </div>

          <div className="hidden lg:flex flex-col gap-4">
            <Card variant="minimal" padding="lg" className="flex flex-col gap-4">
              <Badge variant="outline" tone="secondary" className="self-start" icon={<StatusDot tone="secondary" pulse />}>
                Local-first by default
              </Badge>
              <Title className="text-headline-md text-on-background">From repos to a running product in minutes.</Title>
              <Body>
                Stitch open-source repositories into one live frontend, right in your browser. Your
                GitHub token and AI keys never leave your device.
              </Body>
              <ul className="flex flex-col gap-2 pt-1">
                {[
                  'No backend or install required',
                  'Live WebContainer sandbox',
                  'Export a standalone zip',
                  'Open design system you can fork',
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2 text-body-md text-on-surface-muted">
                    <svg className="w-4 h-4 text-success shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    {item}
                  </li>
                ))}
              </ul>
            </Card>
            <div className="rounded-md border border-outline bg-surface/50 p-4">
              <p className="text-body-md text-on-surface leading-relaxed">
                “We replaced a week of scaffolding with an afternoon of stitching.”
              </p>
              <div className="mt-2 flex items-center gap-2">
                <span className="w-7 h-7 rounded-full bg-gradient-to-br from-primary to-secondary text-on-primary text-[11px] font-label flex items-center justify-center" aria-hidden="true">
                  M
                </span>
                <Mono className="text-[11px]">Maya Chen · Staff Engineer, Acme Labs</Mono>
              </div>
            </div>
          </div>
        </Container>
      </main>

      <footer className="relative z-10 border-t border-outline">
        <Container className="py-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <Mono className="text-[11px]">© {new Date().getFullYear()} RepoStitch Contributors · MIT</Mono>
          <div className="flex items-center gap-4">
            <Link to="/terms" className="font-label text-label-md text-on-surface-muted hover:text-on-surface">Terms</Link>
            <Link to="/privacy" className="font-label text-label-md text-on-surface-muted hover:text-on-surface">Privacy</Link>
            <Link to="/security" className="font-label text-label-md text-on-surface-muted hover:text-on-surface">Security</Link>
          </div>
        </Container>
      </footer>
    </div>
  );
}

export function OAuthButtons({ onOAuth }: { onOAuth: (provider: 'github' | 'google') => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        onClick={() => onOAuth('github')}
        className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded bg-surface-elevated text-on-surface border border-outline-strong font-label text-label-md hover:border-primary transition-colors"
      >
        <GitHubIcon className="w-4 h-4" /> GitHub
      </button>
      <button
        type="button"
        onClick={() => onOAuth('google')}
        className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded bg-surface-elevated text-on-surface border border-outline-strong font-label text-label-md hover:border-primary transition-colors"
      >
        <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.24 1.3-1.7 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.9 3.5 14.7 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.2-3.9 9.2-9.3 0-.6-.1-1.1-.2-1.6H12z" />
        </svg>
        Google
      </button>
    </div>
  );
}

export function OrDivider() {
  return (
    <div className="flex items-center gap-3 my-4">
      <span className="h-px flex-1 bg-outline" />
      <span className="font-mono text-[11px] text-on-surface-muted">or</span>
      <span className="h-px flex-1 bg-outline" />
    </div>
  );
}

export function SelectedPlanBanner({ summary }: { summary: PaidPlanSummary }) {
  return (
    <div
      className="mb-5 px-3.5 py-2 rounded-full bg-surface/90 border border-outline flex items-center justify-between gap-3 text-xs"
      data-testid="selected-plan-banner"
    >
      <span className="text-on-surface font-medium tracking-tight">
        {summary.plan.name}
        <span className="text-on-surface-muted mx-1.5" aria-hidden="true">·</span>
        {summary.price} {summary.priceSuffix}
        <span className="text-on-surface-muted mx-1.5" aria-hidden="true">·</span>
        <span className="text-on-surface-muted font-normal">{summary.cycleLabel}</span>
      </span>
      <Link
        to="/pricing"
        className="text-secondary hover:underline font-medium shrink-0"
      >
        Change
      </Link>
    </div>
  );
}