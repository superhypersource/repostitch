import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MarketingLayout } from '../components/layout/MarketingLayout';
import { PageHero } from '../components/marketing/Marketing';
import { Badge, Body, Button, Card, Container, Input, Mono, Title } from '../design-system';
import { Icon } from '../components/ui/Icon';
import { submitContactToBackend } from '../services/apiClient';

const INTENT_LABELS: Record<string, string> = {
  enterprise: 'Enterprise sales',
  careers: 'Careers',
  support: 'Product support',
  security: 'Security report',
  press: 'Press & partnerships',
  default: 'General enquiry',
};

export function ContactPage() {
  const [params] = useSearchParams();
  const intent = params.get('intent') ?? 'default';
  const role = params.get('role');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [teamSize, setTeamSize] = useState('1-10');
  const [message, setMessage] = useState(role ? `I'd like to apply for the ${role} role.` : '');
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const sendInquiry = async () => {
    if (!name.trim() || !email.trim() || !message.trim()) {
      setError('Please fill in your name, email and a short message.');
      setSubmitError(null);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Enter a valid email address.');
      setSubmitError(null);
      return;
    }
    setError(null);
    setSubmitError(null);
    setSubmitting(true);
    try {
      const remote = await submitContactToBackend({
        name: name.trim(),
        email: email.trim(),
        company: company.trim(),
        teamSize,
        intent,
        message: message.trim(),
      });
      if (!remote?.reference) {
        setSubmitError('We could not deliver your message right now. Your details are still here — please try again.');
        return;
      }
      setSent(remote.reference);
    } catch (err) {
      const friendly =
        err instanceof Error && err.message && !/\bstack\b|ECONNREFUSED|TypeError/i.test(err.message)
          ? err.message
          : 'We could not deliver your message right now. Check your connection and try again.';
      setSubmitError(friendly);
    } finally {
      setSubmitting(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await sendInquiry();
  };

  return (
    <MarketingLayout>
      <PageHero
        eyebrow="Contact"
        title={intent === 'careers' ? 'Tell us what you’ve built.' : 'Talk to a human who ships.'}
        description={
          intent === 'enterprise'
            ? 'A 30-minute call covers SSO, SCIM, data flow and a self-hosted proof of concept.'
            : 'We answer every message. For security reports, use the dedicated process on the security page.'
        }
        actions={<Badge variant="soft" tone="secondary">{INTENT_LABELS[intent] ?? INTENT_LABELS.default}</Badge>}
      />

      <Container className="pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-gutter-md items-start">
          <Card variant="elevated" padding="lg">
            {sent ? (
              <div className="flex flex-col items-center text-center gap-3 py-10">
                <span className="w-12 h-12 rounded-full bg-success/10 border border-success/40 text-success flex items-center justify-center">
                  <Icon name="check" className="w-6 h-6" />
                </span>
                <Title className="text-title-lg text-on-surface">Message received</Title>
                <Body>
                  Thanks, {name.split(' ')[0]}. We’ll reply to <span className="text-on-surface">{email}</span> within one
                  business day.
                </Body>
                <Mono className="text-[11px]">Reference: {sent}</Mono>
                <Button variant="outline" size="sm" onClick={() => { setSent(null); setMessage(''); }}>
                  Send another
                </Button>
              </div>
            ) : (
              <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input label="Full name" placeholder="Ada Lovelace" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
                  <Input label="Work email" type="email" placeholder="ada@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
                  <Input label="Company" placeholder="Acme Labs" value={company} onChange={(e) => setCompany(e.target.value)} />
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-on-surface-muted">Team size</span>
                    <select
                      value={teamSize}
                      onChange={(e) => setTeamSize(e.target.value)}
                      className="rounded bg-background/70 border border-outline text-body-md text-on-surface px-3 py-2 focus:outline-none focus:border-outline-strong focus:ring-2 focus:ring-primary/30"
                    >
                      {['1-10', '11-50', '51-200', '201-1000', '1000+'].map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-on-surface-muted">How can we help?</span>
                  <textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    rows={6}
                    placeholder="Tell us about your stack, timeline, and what you want to ship…"
                    className="rounded bg-background/70 border border-outline text-body-md text-on-surface px-3 py-2 focus:outline-none focus:border-outline-strong focus:ring-2 focus:ring-primary/30 placeholder-on-surface-muted resize-y"
                  />
                </label>
                {error && <p role="alert" className="font-label text-label-md text-error">{error}</p>}
                {submitError && (
                  <div
                    role="alert"
                    className="rounded-md border border-error/50 bg-error/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-error/20 text-error flex items-center justify-center shrink-0 mt-0.5">
                        <Icon name="alert" className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-label text-label-md text-on-surface">
                          We couldn’t send your message
                        </div>
                        <p className="text-body-sm text-on-surface-muted mt-0.5">{submitError}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={submitting}
                        onClick={() => void sendInquiry()}
                        startIcon={<Icon name="refresh" className="w-3.5 h-3.5" />}
                      >
                        Retry
                      </Button>
                      <button
                        type="button"
                        onClick={() => setSubmitError(null)}
                        aria-label="Dismiss error"
                        className="inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated transition-colors"
                      >
                        <Icon name="x" className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit" variant="primary" size="md" disabled={submitting} startIcon={<Icon name="mail" className="w-4 h-4" />}>
                    {submitting ? 'Sending…' : 'Send message'}
                  </Button>
                  <Mono className="text-[11px]">We reply within one business day.</Mono>
                </div>
              </form>
            )}
          </Card>

          <div className="flex flex-col gap-gutter-md">
            <Card variant="minimal" padding="lg" className="flex flex-col gap-3">
              <Title className="text-title-md text-on-surface">Direct channels</Title>
              {[
                { icon: 'mail', label: 'hello@repostitch.dev', hint: 'General & sales' },
                { icon: 'shield', label: 'security@repostitch.dev', hint: 'Vulnerability reports' },
                { icon: 'briefcase', label: 'careers@repostitch.dev', hint: 'Hiring' },
                { icon: 'terminal', label: 'github.com/superhypersource/repostitch', hint: 'Issues & PRs' },
              ].map((c) => (
                <div key={c.label} className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded bg-surface border border-outline text-on-surface-muted flex items-center justify-center shrink-0">
                    <Icon name={c.icon} className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-label text-label-md text-on-surface truncate">{c.label}</div>
                    <Mono className="text-[11px]">{c.hint}</Mono>
                  </div>
                </div>
              ))}
            </Card>

            <Card variant="minimal" padding="lg" className="flex flex-col gap-2">
              <Title className="text-title-md text-on-surface">Enterprise buyer?</Title>
              <Body className="text-body-md">
                Skip the form and read the architecture, security posture and self-hosting guide first.
              </Body>
              <div className="flex flex-col gap-1.5">
                <Link to="/enterprise" className="font-label text-label-md text-secondary hover:underline">Enterprise overview →</Link>
                <Link to="/security" className="font-label text-label-md text-secondary hover:underline">Security & compliance →</Link>
                <Link to="/docs/self-hosting" className="font-label text-label-md text-secondary hover:underline">Self-hosting guide →</Link>
              </div>
            </Card>
          </div>
        </div>
      </Container>
    </MarketingLayout>
  );
}
