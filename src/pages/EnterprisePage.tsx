import { Link } from 'react-router-dom';
import { FAQS, STATS, TESTIMONIALS } from '../business/content';
import { MarketingLayout } from '../components/layout/MarketingLayout';
import {
  CtaSection,
  FaqAccordion,
  LogoCloud,
  PageHero,
  StatGrid,
  TestimonialGrid,
} from '../components/marketing/Marketing';
import { Icon } from '../components/ui/Icon';
import { Badge, Body, Card, Container, Mono, SectionHeader, Title } from '../design-system';

const CAPABILITIES = [
  {
    icon: 'shield',
    title: 'SAML 2.0 & OIDC SSO',
    body: 'Route by email domain, enforce SSO org-wide, and disable password login without losing auditability.',
    bullets: [
      'Okta, Entra ID, Google Workspace',
      'Domain-based login routing',
      'Enforced SSO per org',
    ],
  },
  {
    icon: 'users',
    title: 'SCIM 2.0 provisioning',
    body: 'Users and groups sync from your IdP. Deactivation suspends sessions and API keys immediately.',
    bullets: ['Group-to-role mapping', 'Immediate deprovisioning', 'Bearer token rotation'],
  },
  {
    icon: 'list',
    title: 'Audit & RBAC',
    body: 'An immutable log of membership, billing, security, and project events with four built-in roles.',
    bullets: [
      'Owner / admin / member / viewer',
      'Exportable event stream',
      'Unlimited retention on Enterprise',
    ],
  },
  {
    icon: 'server',
    title: 'Self-hosted & air-gapped',
    body: 'Ship the same open-core build to your own infrastructure. No proprietary fork, no phone-home.',
    bullets: [
      'Docker Compose or Kubernetes',
      'Offline-friendly static build',
      'Bring your own IdP and storage',
    ],
  },
  {
    icon: 'globe',
    title: 'Data residency',
    body: 'Pin deployments to a region. GitHub and AI calls originate from the user browser, not a proxy.',
    bullets: ['US / EU regions', 'No server-side repo storage', 'BYO AI provider keys'],
  },
  {
    icon: 'activity',
    title: 'SLA & support',
    body: '99.95% uptime SLA, priority support, a named success manager, and security review support.',
    bullets: [
      'Named success manager',
      'Security questionnaire help',
      'Quarterly architecture reviews',
    ],
  },
];

const COMPLIANCE = [
  { label: 'SOC 2 Type II', status: 'In progress' },
  { label: 'GDPR', status: 'Compliant' },
  { label: 'CCPA', status: 'Compliant' },
  { label: 'ISO 27001', status: 'In progress' },
];

export function EnterprisePage() {
  return (
    <MarketingLayout>
      <PageHero
        eyebrow="RepoStitch for Enterprise"
        title="Open-core infrastructure your security team will actually approve."
        description="SSO, SCIM, audit logs, and self-hosting are core features — not a paid afterthought. Deploy on your infrastructure, keep repos in the browser, and pass review the first time."
        actions={
          <>
            <Link
              to="/contact?intent=enterprise"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-gradient-to-r from-primary to-secondary text-on-primary font-label text-label-lg hover:opacity-90 transition-opacity shadow-[0_0_24px_rgba(139,92,246,0.45)]"
            >
              Book a call <Icon name="arrowRight" className="w-4 h-4" />
            </Link>
            <Link
              to="/docs/enterprise"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-surface-elevated text-on-surface border border-outline-strong font-label text-label-lg hover:border-primary transition-colors"
            >
              Read enterprise docs
            </Link>
          </>
        }
      >
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <Badge
            variant="outline"
            tone="secondary"
            icon={<Icon name="lock" className="w-3.5 h-3.5" />}
          >
            SOC 2 ready
          </Badge>
          <Badge
            variant="outline"
            tone="secondary"
            icon={<Icon name="globe" className="w-3.5 h-3.5" />}
          >
            US / EU residency
          </Badge>
          <Badge
            variant="outline"
            tone="secondary"
            icon={<Icon name="server" className="w-3.5 h-3.5" />}
          >
            Air-gap friendly
          </Badge>
        </div>
      </PageHero>

      <Container className="pb-10">
        <StatGrid stats={STATS} />
      </Container>

      <Container className="pb-16">
        <SectionHeader
          eyebrow="Capabilities"
          title="Everything a platform team asks for."
          description="Gated by entitlements, implemented in the open core, and documented for your security review."
        />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
          {CAPABILITIES.map((c) => (
            <Card key={c.title} variant="minimal" padding="lg" className="flex flex-col gap-3">
              <span className="w-9 h-9 rounded bg-primary/10 border border-primary/30 text-primary flex items-center justify-center">
                <Icon name={c.icon} className="w-4 h-4" />
              </span>
              <Title className="text-title-md text-on-surface">{c.title}</Title>
              <Body>{c.body}</Body>
              <ul className="flex flex-col gap-1 mt-1">
                {c.bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2 text-body-md text-on-surface-muted">
                    <Icon name="check" className="w-3.5 h-3.5 text-success mt-1 shrink-0" />
                    {b}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </Container>

      <Container className="pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
          <Card variant="elevated" padding="lg" className="flex flex-col gap-3">
            <SectionHeader eyebrow="Deployment" title="Same build, your infrastructure." />
            <pre className="rounded bg-background/80 border border-outline p-4 overflow-x-auto font-mono text-[12px] text-on-surface-muted leading-relaxed">
              {`# docker-compose.yml
services:
  repostitch:
    image: ghcr.io/repostitch/repostitch:1.0
    ports: ["8080:80"]
    environment:
      REPOSTITCH_REGION: eu-west-1
    # COOP/COEP + SPA fallback baked in`}
            </pre>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/docs/self-hosting"
                className="font-label text-label-md text-secondary hover:underline"
              >
                Self-hosting guide →
              </Link>
              <Link
                to="/docs/architecture"
                className="font-label text-label-md text-secondary hover:underline"
              >
                Architecture →
              </Link>
            </div>
          </Card>

          <Card variant="minimal" padding="lg" className="flex flex-col gap-4">
            <SectionHeader eyebrow="Trust" title="Compliance posture." />
            <div className="grid grid-cols-2 gap-2">
              {COMPLIANCE.map((c) => (
                <div key={c.label} className="rounded border border-outline bg-surface/60 p-3">
                  <Mono className="text-[11px] uppercase tracking-wider text-on-surface-muted">
                    {c.label}
                  </Mono>
                  <div className="mt-1">
                    <Badge variant="soft" tone={c.status === 'Compliant' ? 'success' : 'warning'}>
                      {c.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
            <Body>
              We complete security questionnaires annually, publish a security.txt, and run CodeQL
              plus dependency review on every pull request.
            </Body>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/security"
                className="font-label text-label-md text-secondary hover:underline"
              >
                Security overview →
              </Link>
              <Link
                to="/status"
                className="font-label text-label-md text-secondary hover:underline"
              >
                System status →
              </Link>
            </div>
          </Card>
        </div>
      </Container>

      <Container className="pb-16">
        <SectionHeader eyebrow="Outcomes" title="Platform teams ship faster with RepoStitch." />
        <TestimonialGrid items={[TESTIMONIALS[2], TESTIMONIALS[5], TESTIMONIALS[1]]} />
      </Container>

      <Container className="pb-16">
        <SectionHeader eyebrow="FAQ" title="Enterprise questions" />
        <div className="max-w-3xl">
          <FaqAccordion
            items={FAQS.filter((f) => f.category === 'Enterprise' || f.category === 'Security')}
          />
        </div>
      </Container>

      <Container className="pb-10">
        <LogoCloud label="Deployed behind the firewalls of" />
      </Container>

      <CtaSection
        title="Bring your security team. We’ll bring the architecture."
        description="A 30-minute call covers SSO, SCIM, data flow, and a self-hosted proof of concept on your infrastructure."
        primary={{ label: 'Talk to sales', to: '/contact?intent=enterprise' }}
        secondary={{ label: 'Read the docs', to: '/docs/enterprise' }}
        note="99.95% SLA · named success manager · self-hosted"
      />
    </MarketingLayout>
  );
}
