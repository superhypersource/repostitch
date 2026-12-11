import { Link } from 'react-router-dom';
import { MarketingLayout } from '../../components/layout/MarketingLayout';
import { CtaSection, PageHero, StatGrid } from '../../components/marketing/Marketing';
import { Icon } from '../../components/ui/Icon';
import { Badge, Body, Card, Container, Mono, SectionHeader, Title } from '../../design-system';

const REPOS = [
  {
    name: 'repostitch/repostitch',
    desc: 'The web app, stitch canvas and browser runtime.',
    lang: 'TypeScript',
    stars: '8.4k',
  },
  {
    name: 'repostitch/design-system',
    desc: 'Tokens, primitives and the living style guide.',
    lang: 'TypeScript',
    stars: '1.9k',
  },
  {
    name: 'repostitch/cli',
    desc: 'Deterministic stitching and export for CI.',
    lang: 'TypeScript',
    stars: '640',
  },
  {
    name: 'repostitch/templates',
    desc: 'Community template manifests.',
    lang: 'JSON',
    stars: '410',
  },
];

const GOOD_FIRST = [
  {
    title: 'Add a template manifest',
    body: 'Pick a repo pair, add a manifest, and test the stitch.',
    label: 'good first issue',
  },
  {
    title: 'Improve an empty state',
    body: 'Docs, templates and settings all have copy to sharpen.',
    label: 'good first issue',
  },
  {
    title: 'Write an a11y test',
    body: 'Add a keyboard or screen-reader check for a primitive.',
    label: 'accessibility',
  },
  { title: 'Fix a docs typo', body: 'Small, valuable, and merged quickly.', label: 'docs' },
];

export function OpenSourcePage() {
  return (
    <MarketingLayout>
      <PageHero
        eyebrow="Open source"
        title="Open-core, not open-washed."
        description="The runtime, canvas, design system and CLI are MIT today and will stay MIT. Enterprise sells operations and support, not permission to use the product."
        actions={
          <>
            <a
              href="https://github.com"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-gradient-to-r from-primary to-secondary text-on-primary font-label text-label-lg hover:opacity-90 transition-opacity shadow-[0_0_24px_rgba(139,92,246,0.45)]"
            >
              <Icon name="gitBranch" className="w-4 h-4" /> Star the repo
            </a>
            <Link
              to="/contributing"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-surface-elevated text-on-surface border border-outline-strong font-label text-label-lg hover:border-primary transition-colors"
            >
              Contributing guide
            </Link>
          </>
        }
      />

      <Container className="pb-12">
        <StatGrid
          stats={[
            { value: '100%', label: 'core under MIT' },
            { value: '4', label: 'public repositories' },
            { value: 'weekly', label: 'issue triage' },
            { value: 'DCO', label: 'contribution sign-off' },
          ]}
        />
      </Container>

      <Container className="pb-16">
        <SectionHeader eyebrow="Repositories" title="Where the work happens." />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
          {REPOS.map((r) => (
            <Card key={r.name} variant="minimal" padding="lg" className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[12px] text-secondary truncate">{r.name}</span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-on-surface-muted shrink-0">
                  <Icon name="star" className="w-3.5 h-3.5" /> {r.stars}
                </span>
              </div>
              <Body className="text-body-md">{r.desc}</Body>
              <Mono className="text-[11px] mt-auto">{r.lang} · MIT</Mono>
            </Card>
          ))}
        </div>
      </Container>

      <Container className="pb-16">
        <SectionHeader
          eyebrow="Governance"
          title="Decisions are written down."
          description="We use a lightweight RFC process: problem, options, decision, consequences. Maintainers review weekly; security fixes bypass RFCs."
        />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
          {[
            {
              icon: 'scale',
              title: 'MIT core',
              body: 'No contributor license assignment beyond DCO. Forks are welcome and expected.',
            },
            {
              icon: 'users',
              title: 'Maintainers',
              body: 'Two co-maintainers per package. Anyone with sustained, high-quality reviews can be nominated.',
            },
            {
              icon: 'list',
              title: 'Public roadmap',
              body: 'Priorities live in the repo. We publish the reasoning when we say no.',
            },
          ].map((c) => (
            <Card key={c.title} variant="minimal" padding="lg" className="flex flex-col gap-2">
              <span className="w-9 h-9 rounded bg-primary/10 border border-primary/30 text-primary flex items-center justify-center">
                <Icon name={c.icon} className="w-4 h-4" />
              </span>
              <Title className="text-title-md text-on-surface">{c.title}</Title>
              <Body>{c.body}</Body>
            </Card>
          ))}
        </div>
      </Container>

      <Container className="pb-16">
        <SectionHeader eyebrow="Start here" title="Four ways to make a first contribution." />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
          {GOOD_FIRST.map((g) => (
            <Card key={g.title} variant="action" padding="lg" className="framer-card-hover gap-2">
              <div className="flex items-center justify-between gap-2">
                <Title className="text-title-md text-on-surface">{g.title}</Title>
                <Badge variant="soft" tone="secondary" className="shrink-0">
                  {g.label}
                </Badge>
              </div>
              <Body className="text-body-md">{g.body}</Body>
            </Card>
          ))}
        </div>
      </Container>

      <CtaSection
        title="The best PR is the one you actually open."
        description="Read the contributing guide, pick a small issue, and tag a maintainer. We review within two business days."
        primary={{ label: 'Read contributing', to: '/contributing' }}
        secondary={{ label: 'View the roadmap', to: '/roadmap' }}
        note="MIT · DCO · Code of Conduct"
      />
    </MarketingLayout>
  );
}

export function ContributingPage() {
  return (
    <MarketingLayout>
      <PageHero
        eyebrow="Contributing"
        title="A small, explicit path from issue to merge."
        description="No hidden process. Clone, branch, test, sign off, open a PR. Maintainers review within two business days."
        actions={
          <Badge variant="soft" tone="secondary">
            Good first issues available
          </Badge>
        }
      />

      <Container className="pb-16 max-w-4xl">
        <div className="flex flex-col gap-10">
          <section className="flex flex-col gap-3">
            <SectionHeader eyebrow="Setup" title="1. Run it locally." />
            <pre className="rounded-md border border-outline bg-background/80 p-4 overflow-x-auto font-mono text-[12px] text-on-surface-muted leading-relaxed">
              {`git clone https://github.com/repostitch/repostitch.git
cd repostitch
npm install
npm run dev        # http://localhost:5173
npx tsc -b         # typecheck
npm run build      # production build`}
            </pre>
            <Body>
              WebContainers need cross-origin isolation. The dev server sets COOP/COEP
              automatically; if you run behind a proxy, mirror the headers from{' '}
              <Mono className="text-[11px]">nginx.conf</Mono>.
            </Body>
          </section>

          <section className="flex flex-col gap-3">
            <SectionHeader eyebrow="Workflow" title="2. Branch, change, verify." />
            <ol className="flex flex-col gap-2">
              {[
                'Open or claim an issue so we can agree on the approach.',
                'Create a branch: feat/..., fix/..., docs/... or chore/....',
                'Keep commits focused and messages imperative (“fix canvas focus trap”).',
                'Add or update tests. UI changes include a keyboard check.',
                'Run typecheck, build and tests before opening the PR.',
              ].map((step, i) => (
                <li
                  key={step}
                  className="flex items-start gap-2 text-body-md text-on-surface-muted"
                >
                  <span className="w-5 h-5 rounded-full border border-outline-strong text-[11px] font-mono flex items-center justify-center shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
          </section>

          <section className="flex flex-col gap-3">
            <SectionHeader eyebrow="Commit" title="3. Conventional commits + DCO." />
            <pre className="rounded-md border border-outline bg-background/80 p-4 overflow-x-auto font-mono text-[12px] text-on-surface-muted leading-relaxed">
              {`feat(canvas): add keyboard branch switcher
fix(a11y): restore focus after dialog close
docs(self-host): clarify COOP/COEP headers

Signed-off-by: Your Name <you@example.com>`}
            </pre>
            <Body>
              Add a <Mono className="text-[11px]">Signed-off-by</Mono> trailer (use{' '}
              <Mono className="text-[11px]">git commit -s</Mono>). We use the Developer Certificate
              of Origin instead of a CLA.
            </Body>
          </section>

          <section className="flex flex-col gap-3">
            <SectionHeader eyebrow="Review" title="4. Open the PR." />
            <Card variant="minimal" padding="lg" className="flex flex-col gap-2">
              <Title className="text-title-md text-on-surface">PR checklist</Title>
              <ul className="flex flex-col gap-1.5">
                {[
                  'Linked issue and a one-paragraph problem statement.',
                  'Screenshots or a short recording for UI changes.',
                  'Typecheck, build and tests pass locally.',
                  'Accessibility: labels, focus order, reduced motion.',
                  'No secrets, tokens or generated build artifacts committed.',
                  'Docs updated when behavior changes.',
                ].map((c) => (
                  <li key={c} className="flex items-start gap-2 text-body-md text-on-surface-muted">
                    <Icon name="check" className="w-3.5 h-3.5 text-success mt-1 shrink-0" /> {c}
                  </li>
                ))}
              </ul>
            </Card>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <Card variant="minimal" padding="lg" className="flex flex-col gap-2">
              <Title className="text-title-md text-on-surface">Code of Conduct</Title>
              <Body className="text-body-md">
                We follow the Contributor Covenant. Be direct about code, kind about people.
                Harassment is not tolerated and reports go to{' '}
                <span className="text-on-surface font-mono text-[11px]">
                  conduct@repostitch.dev
                </span>
                .
              </Body>
              <Link
                to="/open-source"
                className="font-label text-label-md text-secondary hover:underline"
              >
                Community guidelines →
              </Link>
            </Card>
            <Card variant="minimal" padding="lg" className="flex flex-col gap-2">
              <Title className="text-title-md text-on-surface">Security reports</Title>
              <Body className="text-body-md">
                Never open a public issue for a vulnerability. Email
                <span className="text-on-surface font-mono text-[11px]">
                  {' '}
                  security@repostitch.dev
                </span>{' '}
                and give us a reasonable window.
              </Body>
              <Link
                to="/security"
                className="font-label text-label-md text-secondary hover:underline"
              >
                Disclosure policy →
              </Link>
            </Card>
          </section>
        </div>
      </Container>

      <CtaSection
        title="Questions before you start?"
        description="Open a discussion. A maintainer will help you scope the change so your first PR lands."
        primary={{ label: 'Open a discussion', to: '/contact' }}
        secondary={{ label: 'Read the docs', to: '/docs' }}
      />
    </MarketingLayout>
  );
}
