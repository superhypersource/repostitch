import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CHANGELOG } from '../../business/content';
import { MarketingLayout } from '../../components/layout/MarketingLayout';
import { CtaSection, PageHero, StatGrid } from '../../components/marketing/Marketing';
import { Icon } from '../../components/ui/Icon';
import {
  Badge,
  Body,
  Card,
  Container,
  Mono,
  SectionHeader,
  StatusDot,
  Title,
} from '../../design-system';
import { type BackendHealth, checkBackendHealth } from '../../services/apiClient';

/* -------------------------------- Security -------------------------------- */
const CONTROLS = [
  {
    icon: 'lock',
    title: 'Local secret storage',
    body: 'GitHub tokens and AI keys live in localStorage and are sent only to the relevant provider. No RepoStitch proxy.',
  },
  {
    icon: 'shield',
    title: 'Cross-origin isolation',
    body: 'COOP/COEP headers are set by the dev server, nginx and every hosted config so SharedArrayBuffer stays scoped.',
  },
  {
    icon: 'code',
    title: 'Supply chain',
    body: 'Dependabot, dependency review and CodeQL run on every PR. Releases are built in CI from a pinned lockfile.',
  },
  {
    icon: 'list',
    title: 'Auditability',
    body: 'Team and Enterprise orgs get an immutable audit log covering membership, billing, keys and security changes.',
  },
  {
    icon: 'server',
    title: 'Self-hosting',
    body: 'The same open-core build can run in your VPC or air-gapped environment. No telemetry is required.',
  },
  {
    icon: 'users',
    title: 'Least privilege',
    body: 'Four roles and scoped API keys. Owner actions are separated from day-to-day project work.',
  },
];

export function SecurityPage() {
  return (
    <MarketingLayout>
      <PageHero
        eyebrow="Security"
        title="Security is a product surface, not a page."
        description="RepoStitch is browser-native by design. That removes a server-side repo store, and it makes secret handling and cross-origin isolation the core threat model."
        actions={
          <a
            href="mailto:security@repostitch.dev"
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-surface-elevated text-on-surface border border-outline-strong font-label text-label-md hover:border-primary transition-colors"
          >
            <Icon name="shield" className="w-4 h-4" /> Report a vulnerability
          </a>
        }
      />

      <Container className="pb-12">
        <StatGrid
          stats={[
            { value: '0', label: 'server-side repo stores' },
            { value: 'COOP', label: 'cross-origin isolation' },
            { value: '90d', label: 'audit retention (Team)' },
            { value: '99.95%', label: 'Enterprise SLA' },
          ]}
        />
      </Container>

      <Container className="pb-16">
        <SectionHeader eyebrow="Controls" title="What we actually implement." />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
          {CONTROLS.map((c) => (
            <Card key={c.title} variant="minimal" padding="lg" className="flex flex-col gap-2">
              <span className="w-9 h-9 rounded bg-secondary/10 border border-secondary/30 text-secondary flex items-center justify-center">
                <Icon name={c.icon} className="w-4 h-4" />
              </span>
              <Title className="text-title-md text-on-surface">{c.title}</Title>
              <Body>{c.body}</Body>
            </Card>
          ))}
        </div>
      </Container>

      <Container className="pb-16 max-w-4xl">
        <SectionHeader eyebrow="Disclosure" title="Responsible disclosure policy." />
        <Card variant="minimal" padding="lg" className="flex flex-col gap-3">
          <Body>
            Email{' '}
            <span className="text-on-surface font-mono text-[13px]">security@repostitch.dev</span>{' '}
            with a description, reproduction steps, and impact. We acknowledge within 48 hours and
            aim to ship a fix within 7 days for critical issues.
          </Body>
          <ul className="flex flex-col gap-1.5">
            {[
              'Do not access, modify or exfiltrate other users’ data.',
              'Do not run automated scanners against shared infrastructure.',
              'Give us a reasonable window before public disclosure.',
              'We credit reporters in the changelog unless you prefer otherwise.',
            ].map((b) => (
              <li key={b} className="flex items-start gap-2 text-body-md text-on-surface-muted">
                <Icon name="check" className="w-3.5 h-3.5 text-success mt-1 shrink-0" /> {b}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Badge variant="soft" tone="success">
              <StatusDot tone="success" className="mr-1" /> In scope
            </Badge>
            <Badge variant="soft" tone="warning">
              Safe harbor
            </Badge>
            <Badge variant="outline" tone="neutral">
              security.txt
            </Badge>
          </div>
        </Card>
      </Container>

      <Container className="pb-16">
        <SectionHeader
          eyebrow="Compliance"
          title="Posture, not marketing badges."
          description="We only claim what we can evidence in a review."
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
          {[
            {
              label: 'SOC 2 Type II',
              value: 'In progress',
              tone: 'warning' as const,
              note: 'Report available under NDA.',
            },
            {
              label: 'GDPR',
              value: 'Compliant',
              tone: 'success' as const,
              note: 'DPA on request.',
            },
            {
              label: 'CCPA',
              value: 'Compliant',
              tone: 'success' as const,
              note: 'No sale of personal data.',
            },
            {
              label: 'ISO 27001',
              value: 'In progress',
              tone: 'warning' as const,
              note: 'Target: next audit cycle.',
            },
          ].map((c) => (
            <Card key={c.label} variant="minimal" padding="lg" className="flex flex-col gap-2">
              <Mono className="text-[11px] uppercase tracking-wider">{c.label}</Mono>
              <Badge variant="soft" tone={c.tone}>
                {c.value}
              </Badge>
              <Body className="text-body-md">{c.note}</Body>
            </Card>
          ))}
        </div>
      </Container>

      <CtaSection
        title="Need the security questionnaire?"
        description="We’ll send our standard pack and walk your team through the data-flow diagram."
        primary={{ label: 'Contact security', to: '/contact?intent=security' }}
        secondary={{ label: 'Read architecture docs', to: '/docs/architecture' }}
      />
    </MarketingLayout>
  );
}

/* --------------------------------- Status --------------------------------- */
const SERVICES = [
  { name: 'Web app & previews', status: 'operational', uptime: '99.98%' },
  { name: 'WebContainer runtime', status: 'operational', uptime: '99.96%' },
  { name: 'GitHub API bridge', status: 'operational', uptime: '99.91%' },
  { name: 'AI generation queue', status: 'degraded', uptime: '99.72%' },
  { name: 'HTTP API & CLI', status: 'operational', uptime: '99.99%' },
  { name: 'SSO & SCIM', status: 'operational', uptime: '99.99%' },
];

const INCIDENTS = [
  {
    date: '2026-12-08',
    title: 'Elevated AI queue latency',
    status: 'Monitoring',
    body: 'Generation latency increased for ~40 minutes during a provider incident. Requests were queued, not dropped.',
  },
  {
    date: '2026-11-27',
    title: 'Preview cold-start slowdown',
    status: 'Resolved',
    body: 'A CDN cache purge caused slower first previews in EU. Resolved after 18 minutes.',
  },
  {
    date: '2026-11-12',
    title: 'Scheduled database maintenance',
    status: 'Completed',
    body: 'Enterprise audit exports were paused for 12 minutes during a planned migration. No data loss.',
  },
];

export function StatusPage() {
  const [health, setHealth] = useState<BackendHealth | null>(null);

  useEffect(() => {
    void checkBackendHealth().then(setHealth);
  }, []);

  return (
    <MarketingLayout>
      <PageHero
        eyebrow="System status"
        title="All systems normal."
        description={
          health
            ? `Backend API (${health.storage} store) up ${health.uptime_s}s · ${health.counts.projects} projects, ${health.counts.builds} builds.`
            : 'Live status for the hosted service. Self-hosted deployments report to their own operators.'
        }
        actions={
          <Badge variant="soft" tone="success" icon={<StatusDot tone="success" pulse />}>
            {health ? 'API Operational' : 'Operational'}
          </Badge>
        }
      />

      <Container className="pb-16 max-w-4xl">
        <Card variant="minimal" padding="none" className="divide-y divide-outline">
          {SERVICES.map((s) => (
            <div key={s.name} className="flex items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <StatusDot tone={s.status === 'operational' ? 'success' : 'warning'} />
                <span className="font-label text-label-md text-on-surface truncate">{s.name}</span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <Mono className="text-[11px]">{s.uptime} 90d</Mono>
                <Badge
                  variant="soft"
                  tone={s.status === 'operational' ? 'success' : 'warning'}
                  className="capitalize"
                >
                  {s.status}
                </Badge>
              </div>
            </div>
          ))}
        </Card>

        <div className="mt-10">
          <SectionHeader eyebrow="Incidents" title="Recent history" />
          <div className="flex flex-col gap-2">
            {INCIDENTS.map((inc) => (
              <Card
                key={inc.title}
                variant="minimal"
                padding="lg"
                className="flex flex-col gap-1.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="soft"
                    tone={
                      inc.status === 'Resolved' || inc.status === 'Completed'
                        ? 'success'
                        : 'warning'
                    }
                  >
                    {inc.status}
                  </Badge>
                  <Mono className="text-[11px]">{inc.date}</Mono>
                </div>
                <Title className="text-title-md text-on-surface">{inc.title}</Title>
                <Body>{inc.body}</Body>
              </Card>
            ))}
          </div>
        </div>
      </Container>

      <CtaSection
        title="Want incident notifications?"
        description="Enterprise customers get status webhooks and a dedicated escalation channel."
        primary={{ label: 'Talk to sales', to: '/contact?intent=enterprise' }}
        secondary={{ label: 'Read the SLA', to: '/enterprise' }}
      />
    </MarketingLayout>
  );
}

/* --------------------------------- Roadmap -------------------------------- */
const ROADMAP = [
  {
    lane: 'Now',
    tone: 'primary' as const,
    items: [
      {
        title: 'Design system v1',
        body: 'Tokens, primitives and living style guide at /design.',
        done: true,
      },
      {
        title: 'Team, billing & audit',
        body: 'Seats, roles, plan gating and an immutable event log.',
        done: true,
      },
      {
        title: 'Self-hosted container',
        body: 'Docker Compose + nginx with COOP/COEP and SPA fallback.',
        done: true,
      },
      {
        title: 'Open governance',
        body: 'CONTRIBUTING, SECURITY, CODE_OF_CONDUCT and CI.',
        done: true,
      },
    ],
  },
  {
    lane: 'Next',
    tone: 'secondary' as const,
    items: [
      {
        title: 'Realtime collaboration',
        body: 'Presence, cursors and shared canvas editing.',
        done: false,
      },
      { title: 'CLI 1.0', body: 'Stitch and export deterministically in CI.', done: false },
      {
        title: 'Kubernetes manifests',
        body: 'Helm chart and hardened production defaults.',
        done: false,
      },
      {
        title: 'Template marketplace',
        body: 'Community templates with review and versioning.',
        done: false,
      },
    ],
  },
  {
    lane: 'Later',
    tone: 'neutral' as const,
    items: [
      { title: 'Visual diff & merge', body: 'Compare stitches across branches.', done: false },
      {
        title: 'On-prem AI gateway',
        body: 'Pluggable local models for air-gapped orgs.',
        done: false,
      },
      {
        title: 'SOC 2 Type II report',
        body: 'Complete the audit and publish availability.',
        done: false,
      },
      { title: 'Mobile stitcher', body: 'Preview and approve stitches on the go.', done: false },
    ],
  },
];

export function RoadmapPage() {
  return (
    <MarketingLayout>
      <PageHero
        eyebrow="Roadmap"
        title="Built in the open, prioritized in public."
        description="This is the same roadmap engineers use. Dates are intentionally absent — outcomes are not."
        actions={
          <Link
            to="/contributing"
            className="font-label text-label-md text-secondary hover:underline"
          >
            How to contribute →
          </Link>
        }
      />

      <Container className="pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-md items-start">
          {ROADMAP.map((lane) => (
            <div key={lane.lane} className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Badge variant="soft" tone={lane.tone}>
                  {lane.lane}
                </Badge>
                <Mono className="text-[11px]">{lane.items.length} items</Mono>
              </div>
              {lane.items.map((item) => (
                <Card
                  key={item.title}
                  variant="minimal"
                  padding="lg"
                  className="flex flex-col gap-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Title className="text-title-md text-on-surface">{item.title}</Title>
                    {item.done ? (
                      <Badge variant="soft" tone="success">
                        Shipped
                      </Badge>
                    ) : (
                      <Badge variant="outline" tone="neutral">
                        Planned
                      </Badge>
                    )}
                  </div>
                  <Body className="text-body-md">{item.body}</Body>
                </Card>
              ))}
            </div>
          ))}
        </div>

        <div className="mt-12 rounded-md border border-outline bg-surface/60 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Title className="text-title-md text-on-surface">Recently shipped</Title>
              <Mono className="text-[11px]">See the changelog for evidence.</Mono>
            </div>
            <Link
              to="/changelog"
              className="font-label text-label-md text-secondary hover:underline"
            >
              View changelog →
            </Link>
          </div>
          <div className="mt-3 flex flex-col gap-1.5">
            {CHANGELOG[0].items.slice(0, 3).map((i) => (
              <div key={i} className="flex items-start gap-2 text-body-md text-on-surface-muted">
                <Icon name="check" className="w-3.5 h-3.5 text-success mt-1 shrink-0" /> {i}
              </div>
            ))}
          </div>
        </div>
      </Container>

      <CtaSection
        title="Have a stronger opinion about priority?"
        description="Open an issue with the problem, not just the feature. We triage weekly and publish the rationale."
        primary={{ label: 'Open an issue', to: '/contributing' }}
        secondary={{ label: 'Talk to us', to: '/contact' }}
      />
    </MarketingLayout>
  );
}
