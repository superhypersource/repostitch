import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { MarketingLayout } from '../components/layout/MarketingLayout';
import { PageHero } from '../components/marketing/Marketing';
import { Badge, Body, Button, Card, Container, Input, Mono, Title } from '../design-system';
import { Icon } from '../components/ui/Icon';
import { submitContactToBackend, type ContactSubmissionErrorKind } from '../services/apiClient';
import {
  buildContactMailtoUrl,
  DIRECT_CHANNELS,
  formatContactPlainText,
  getIntentLabel,
} from './contactFallback';

interface SubmissionErrorState {
  kind: ContactSubmissionErrorKind;
  message: string;
}

export function ContactPage() {
  const [params] = useSearchParams();
  const intent = params.get('intent') ?? 'default';
  const role = params.get('role');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [teamSize, setTeamSize] = useState('1-10');
  const [message, setMessage] = useState(role ? `I'd like to apply for the ${role} role.` : '');
  const [submissionError, setSubmissionError] = useState<SubmissionErrorState | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const draft = {
    name,
    email,
    company,
    teamSize,
    intent,
    message,
  };

  const mailtoUrl = buildContactMailtoUrl(draft);

  const performSubmit = async () => {
    if (!name.trim() || !email.trim() || !message.trim()) {
      setSubmissionError({
        kind: 'validation',
        message: 'Please fill in your name, email and a short message.',
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setSubmissionError({
        kind: 'validation',
        message: 'Enter a valid email address.',
      });
      return;
    }
    setSubmissionError(null);
    setCopied(false);
    setSubmitting(true);
    try {
      const result = await submitContactToBackend({
        name: name.trim(),
        email: email.trim(),
        company: company.trim(),
        teamSize,
        intent,
        message: message.trim(),
      });
      if (result.ok && result.reference.trim()) {
        setSent(result.reference);
      } else if (!result.ok) {
        setSubmissionError({
          kind: result.kind,
          message: result.message,
        });
      } else {
        setSubmissionError({
          kind: 'backend_unavailable',
          message: 'The contact service did not confirm delivery. Your message is still here.',
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await performSubmit();
  };

  const handleCopyMessage = async () => {
    const fullText = formatContactPlainText(draft);
    let didCopy = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullText);
        didCopy = true;
      }
    } catch {
      didCopy = false;
    }

    if (!didCopy && typeof document !== 'undefined') {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = fullText;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        didCopy = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        didCopy = false;
      }
    }

    if (didCopy) {
      setCopied(true);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopied(false);
      }, 2500);
    }
  };

  const showRecoveryActions =
    submissionError !== null && submissionError.kind !== 'validation';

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
        actions={<Badge variant="soft" tone="secondary">{getIntentLabel(intent)}</Badge>}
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
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSent(null);
                    setMessage('');
                    setSubmissionError(null);
                    setCopied(false);
                  }}
                >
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
                {submissionError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-error/35 bg-error/10 p-4"
                  >
                    <div className="flex items-start gap-3">
                      <span className="shrink-0 mt-0.5 text-error" aria-hidden="true">
                        <Icon name="alert" className="w-5 h-5" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="font-label text-label-lg text-on-surface">
                          {showRecoveryActions
                            ? 'We could not deliver your message'
                            : 'Please check your details'}
                        </p>
                        <p className="mt-1 text-label-md text-on-surface-muted leading-relaxed">
                          {submissionError.message}
                        </p>
                        {showRecoveryActions && (
                          <div className="mt-3 flex flex-wrap items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                void performSubmit();
                              }}
                              disabled={submitting}
                              className="px-3 py-1.5 rounded border border-error/40 bg-error/15 hover:bg-error/25 text-label-md font-label text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {submitting ? 'Retrying…' : 'Try again'}
                            </button>
                            <a
                              href={mailtoUrl}
                              className="px-3 py-1.5 rounded bg-secondary/10 border border-secondary/35 hover:bg-secondary/20 text-label-md font-label text-secondary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                            >
                              Send via email
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                void handleCopyMessage();
                              }}
                              className="px-2.5 py-1.5 rounded hover:bg-surface-elevated text-label-md font-label text-on-surface-muted hover:text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-strong focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                            >
                              {copied ? 'Copied' : 'Copy message'}
                            </button>
                          </div>
                        )}
                      </div>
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
              <ul className="flex flex-col gap-3.5">
                {DIRECT_CHANNELS.map((c) => (
                  <li key={c.label}>
                    <a
                      href={c.href}
                      target={c.external ? '_blank' : undefined}
                      rel={c.external ? 'noopener noreferrer' : undefined}
                      className="group flex items-start gap-3 rounded-md px-1.5 py-1 transition-colors hover:bg-surface-elevated/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                    >
                      <span className="w-9 h-9 rounded bg-surface border border-outline text-on-surface-muted group-hover:text-secondary group-hover:border-secondary/40 flex items-center justify-center shrink-0 transition-colors">
                        <Icon name={c.icon} className="w-4 h-4" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <span className="font-label text-label-md text-secondary group-hover:underline min-w-0 [overflow-wrap:anywhere] leading-snug">
                            {c.label}
                          </span>
                          <Icon
                            name="arrowUpRight"
                            className="w-3.5 h-3.5 shrink-0 mt-0.5 text-secondary/70 group-hover:text-secondary group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform"
                          />
                        </div>
                        <Mono className="text-[11px]">{c.hint}</Mono>
                      </div>
                    </a>
                  </li>
                ))}
              </ul>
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
