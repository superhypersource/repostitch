import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { RepoStitchLogo } from '../components/Logo';
import { SkipLink } from '../components/layout/SkipLink';
import {
  Badge,
  BareInput,
  Body,
  borderRadius,
  Button,
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardSubtitle,
  CardTitle,
  Checkbox,
  Chip,
  colors,
  Container,
  Dialog,
  DialogSection,
  Display,
  FieldError,
  fontSize,
  FormField,
  IconButton,
  Input,
  InputBar,
  Mono,
  motion,
  opacity,
  Section,
  SectionHeader,
  Select,
  shadows,
  spacing,
  StatusDot,
  Textarea,
  Title,
  zIndex,
} from '../design-system';

function Swatch({ name, value }: { name: string; value: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div
        className="h-14 rounded-md border border-outline"
        style={{ backgroundColor: value }}
        aria-hidden="true"
      />
      <div className="flex flex-col">
        <Mono className="text-on-surface text-mono-sm">{name}</Mono>
        <Mono className="text-[11px] uppercase">{value}</Mono>
      </div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card variant="minimal" padding="lg" className="flex flex-col gap-4">
      <CardHeader>
        <Title className="text-title-md text-on-surface">{title}</Title>
      </CardHeader>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </Card>
  );
}

export function DesignSystemPage() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [barInput, setBarInput] = useState('');
  const [demoName, setDemoName] = useState('Ada Lovelace');
  const [demoEmail, setDemoEmail] = useState('ada@analytical-engine');
  const [demoTeamSize, setDemoTeamSize] = useState('11-50');
  const [demoPassword, setDemoPassword] = useState('••••••••••••');
  const [demoTermsAccepted, setDemoTermsAccepted] = useState(false);
  const [demoHelpText, setDemoHelpText] = useState(
    'Need automated monorepo validation across 14 microservices.'
  );
  const [demoTargetEnv, setDemoTargetEnv] = useState('prod');
  const [demoGateEnabled, setDemoGateEnabled] = useState(false);
  const [activeFilters, setActiveFilters] = useState<Record<string, boolean>>({
    'Framer Kinetic': true,
    'Webflow Editorial': false,
  });

  const toggleFilter = (label: string) => {
    setActiveFilters((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  return (
    <div className="min-h-screen bg-background text-on-background dot-grid-bg">
      <SkipLink />
      {/* Nav */}
      <header className="sticky top-0 z-30 border-b border-outline bg-background/80 backdrop-blur-md">
        <Container className="h-16 flex items-center justify-between gap-gutter-md">
          <Link to="/" className="inline-flex items-center gap-2.5" aria-label="Back to RepoStitch home">
            <span className="w-8 h-8 rounded bg-surface border border-outline-strong flex items-center justify-center">
              <RepoStitchLogo size={18} />
            </span>
            <span className="font-headline text-title-md text-on-background">RepoStitch</span>
          </Link>
          <div className="flex items-center gap-2">
            <Badge variant="soft" tone="secondary" className="whitespace-nowrap">Open design system</Badge>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-elevated text-on-surface border border-outline-strong font-label text-label-md hover:border-primary transition-colors"
            >
              ← Back to app
            </Link>
          </div>
        </Container>
      </header>

      <main id="main-content" tabIndex={-1} className="relative z-10 focus:outline-none">
        <Section className="pb-6">
          <Container>
            <div className="flex flex-col gap-3 max-w-3xl">
              <Badge variant="outline" tone="primary" className="self-start" icon={<StatusDot tone="primary" />}>
                Living style guide
              </Badge>
              <Display className="text-display-lg-mobile md:text-display-lg">
                Obsidian design system.
              </Display>
              <Body className="text-body-lg">
                Every token, primitive, and pattern used across RepoStitch — documented in the open.
                Tokens are the single source of truth; components consume them, never hard-code values.
              </Body>
            </div>
          </Container>
        </Section>

        {/* Colors */}
        <Section className="pt-0">
          <Container>
            <SectionHeader
              eyebrow="Foundations"
              title="Color"
              description="Surface elevation steps outward from deep obsidian to elevated slate, separated by hairline borders. Violet and cyan accents highlight actions and live state."
            />
            <Card variant="minimal" padding="lg">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
                {Object.entries(colors).map(([name, token]) => (
                  <Swatch key={name} name={name} value={token.value} />
                ))}
              </div>
            </Card>
          </Container>
        </Section>

        {/* Typography */}
        <Section className="pt-0">
          <Container>
            <SectionHeader
              eyebrow="Foundations"
              title="Typography"
              description="Inter for UI and headlines, JetBrains Mono for technical metadata. Tight negative tracking gives display sizes authority."
            />
            <Card variant="minimal" padding="lg" className="flex flex-col gap-6">
              <div className="flex flex-col gap-2">
                <Mono className="text-[11px] uppercase tracking-wider">display-lg · 56 / 64</Mono>
                <span className="font-display text-display-lg text-on-background">Stitch. Remix. Ship.</span>
              </div>
              <div className="flex flex-col gap-2">
                <Mono className="text-[11px] uppercase tracking-wider">headline-lg · 36 / 44</Mono>
                <span className="font-headline text-headline-lg text-on-background">One canvas, every repo.</span>
              </div>
              <div className="flex flex-col gap-2">
                <Mono className="text-[11px] uppercase tracking-wider">title-md · 18 / 26</Mono>
                <span className="font-headline text-title-md text-on-surface">Multi-repo workspace</span>
              </div>
              <div className="flex flex-col gap-2">
                <Mono className="text-[11px] uppercase tracking-wider">body-md · 15 / 24</Mono>
                <p className="font-body text-body-md text-on-surface-muted max-w-prose">
                  Paste any GitHub URLs, pick components, and run them together instantly in your browser.
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <Mono className="text-[11px] uppercase tracking-wider">mono-md · 13 / 18</Mono>
                <span className="font-mono text-mono-md text-secondary">shadcn/ui · main · 4.2k ★</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-outline">
                {Object.entries(fontSize).map(([name, token]) => (
                  <div key={name} className="flex flex-col">
                    <Mono className="text-mono-sm text-on-surface">{name}</Mono>
                    <Mono className="text-[11px]">{token.value} · {token.fontWeight}</Mono>
                  </div>
                ))}
              </div>
            </Card>
          </Container>
        </Section>

        {/* Spacing & radius */}
        <Section className="pt-0">
          <Container>
            <SectionHeader eyebrow="Foundations" title="Spacing, radius & elevation" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              <Panel title="Spacing (8px base)">
                {Object.entries(spacing).map(([name, token]) => (
                  <div key={name} className="flex items-center gap-2">
                    <div className="rounded-sm bg-primary/60" style={{ width: token.value, height: token.value }} aria-hidden="true" />
                    <Mono className="text-[11px]">{name} · {token.value}</Mono>
                  </div>
                ))}
              </Panel>
              <Panel title="Radius">
                {Object.entries(borderRadius).map(([name, token]) => (
                  <div key={name} className="flex flex-col items-center gap-1.5">
                    <div
                      className="w-12 h-12 bg-surface border border-outline-strong"
                      style={{ borderRadius: token.value }}
                      aria-hidden="true"
                    />
                    <Mono className="text-[11px]">{name} · {token.value}</Mono>
                  </div>
                ))}
              </Panel>
            </div>
          </Container>
        </Section>

        {/* Buttons */}
        <Section className="pt-0">
          <Container>
            <SectionHeader eyebrow="Components" title="Button" description="Five variants, three sizes, loading and full-width states." />
            <Card variant="minimal" padding="lg" className="flex flex-col gap-6">
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="primary">Primary</Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="outline">Outline</Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="danger">Danger</Button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button size="sm">Small</Button>
                <Button size="md">Medium</Button>
                <Button size="lg">Large</Button>
                <Button loading>Loading</Button>
                <Button disabled>Disabled</Button>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-outline">
                <Mono className="text-[11px] uppercase tracking-wider mr-1">IconButton</Mono>
                <IconButton variant="outline" size="sm" aria-label="Add item">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M12 5v14M5 12h14" strokeLinecap="round" />
                  </svg>
                </IconButton>
                <IconButton variant="secondary" size="md" aria-label="Refresh preview">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8M21 3v5h-5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </IconButton>
                <IconButton variant="ghost" size="lg" aria-label="Settings">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M12 2v3m0 14v3M4.93 4.93l2.12 2.12m9.9 9.9 2.12 2.12M2 12h3m14 0h3M4.93 19.07l2.12-2.12m9.9-9.9 2.12-2.12" strokeLinecap="round" />
                  </svg>
                </IconButton>
                <IconButton variant="danger" size="md" aria-label="Delete item">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
                  </svg>
                </IconButton>
              </div>
            </Card>
          </Container>
        </Section>

        {/* Badges & chips */}
        <Section className="pt-0">
          <Container>
            <SectionHeader eyebrow="Components" title="Badges & chips" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              <Panel title="Badges">
                <Badge variant="numeric">142</Badge>
                <Badge variant="soft" tone="primary">Primary</Badge>
                <Badge variant="soft" tone="secondary">Secondary</Badge>
                <Badge variant="soft" tone="success">Success</Badge>
                <Badge variant="soft" tone="warning">Warning</Badge>
                <Badge variant="outline" tone="error">Error</Badge>
              </Panel>
              <Panel title="Chips">
                <Chip variant="repo" dot="primary">shadcn/ui</Chip>
                <Chip variant="repo" dot="secondary" onRemove={() => {}}>open-webui</Chip>
                {(['Framer Kinetic', 'Webflow Editorial'] as const).map((label) => (
                  <Chip
                    key={label}
                    variant="filter"
                    active={activeFilters[label]}
                    onClick={() => toggleFilter(label)}
                  >
                    {label}
                  </Chip>
                ))}
                <Chip variant="action">AI Agent Studio</Chip>
              </Panel>
            </div>
          </Container>
        </Section>

        {/* Form Primitives & Validation Contract */}
        <Section className="pt-0">
          <Container>
            <SectionHeader
              eyebrow="Accessibility & Validation"
              title="Form Primitives & Validation Contract"
              description="Accessible inputs, selects, textareas, checkboxes, and field-bound errors shared across apps with WCAG 2.2 Level A aria-invalid and merged aria-describedby wiring."
            />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-start">
              <Card variant="elevated" padding="lg" className="flex flex-col gap-5">
                <div>
                  <Title className="text-headline-md text-on-surface">Create your account</Title>
                  <Body className="mt-1">Start free. Upgrade only when you ship.</Body>
                </div>
                <form className="flex flex-col gap-4" onSubmit={(e) => e.preventDefault()} noValidate>
                  <Input
                    label="Full name"
                    value={demoName}
                    onChange={(e) => setDemoName(e.target.value)}
                  />
                  <Input
                    label="Work email"
                    type="email"
                    value={demoEmail}
                    onChange={(e) => setDemoEmail(e.target.value)}
                    error={
                      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(demoEmail)
                        ? undefined
                        : 'Enter a valid work email address.'
                    }
                  />
                  <Select
                    label="Team size"
                    value={demoTeamSize}
                    onChange={(e) => setDemoTeamSize(e.target.value)}
                  >
                    {['1-10', '11-50', '51-200', '200+'].map((size) => (
                      <option key={size} value={size}>{size}</option>
                    ))}
                  </Select>
                  <Input
                    label="Password"
                    type="password"
                    value={demoPassword}
                    onChange={(e) => setDemoPassword(e.target.value)}
                    hint="Use 8+ characters. This demo stores a local hash only."
                  />
                  <Checkbox
                    checked={demoTermsAccepted}
                    onChange={(e) => setDemoTermsAccepted(e.target.checked)}
                    label="I agree to the Terms and Privacy Policy."
                    error={
                      demoTermsAccepted
                        ? undefined
                        : 'Please accept the Terms and Privacy Policy to continue.'
                    }
                  />
                  <Button type="submit" variant="primary" size="md" fullWidth>
                    Create free account
                  </Button>
                </form>
              </Card>

              <Card variant="elevated" padding="lg" className="flex flex-col gap-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Title className="text-headline-md text-on-surface">Reusable Form Primitives</Title>
                    <Body className="mt-1">Focus rings, spacing tokens, and unified error contracts.</Body>
                  </div>
                  <Badge variant="outline" tone="secondary">WCAG 2.2 A</Badge>
                </div>

                <div className="flex flex-col gap-4">
                  <div className="rounded-md bg-surface-muted border border-outline p-4">
                    <Textarea
                      label="How can we help?"
                      rows={3}
                      value={demoHelpText}
                      onChange={(e) => setDemoHelpText(e.target.value)}
                      hint="Supports Markdown. Max 500 characters."
                      placeholder="Describe your repository structure or CI/CD pipeline..."
                    />
                  </div>

                  <div className="rounded-md bg-surface-muted border border-outline p-4">
                    <Select
                      label="Target environment"
                      value={demoTargetEnv}
                      onChange={(e) => setDemoTargetEnv(e.target.value)}
                    >
                      <option value="prod">Production (us-east-1)</option>
                      <option value="staging">Staging (eu-west-1)</option>
                      <option value="preview">Preview (ephemeral)</option>
                    </Select>
                  </div>

                  <div className="rounded-md bg-surface-muted border border-outline p-4 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <Mono className="text-[11px] uppercase tracking-wider text-on-surface-muted">
                        Deployment gate
                      </Mono>
                      <Badge variant="outline" tone={demoGateEnabled ? 'success' : 'error'}>
                        {demoGateEnabled ? 'STATE: VALID' : 'STATE: ERROR'}
                      </Badge>
                    </div>
                    <Checkbox
                      checked={demoGateEnabled}
                      onChange={(e) => setDemoGateEnabled(e.target.checked)}
                      label="Enable automated schema validation"
                      error={
                        demoGateEnabled
                          ? undefined
                          : 'Schema validation must be acknowledged for production deploys.'
                      }
                    />
                  </div>

                  <div className="rounded-md bg-surface-muted border border-outline p-4">
                    <FormField
                      htmlFor="ds-formfield-demo"
                      label="FormField + FieldError composition"
                      labelEnd={<Mono className="text-[11px] text-secondary">ARIA1 + ARIA21</Mono>}
                      hint="Merges caller aria-describedby IDs with hint and alert error IDs."
                      hintId="ds-formfield-demo-hint"
                    >
                      <InputBar>
                        <Chip variant="repo" dot="primary">shadcn/ui</Chip>
                        <BareInput
                          id="ds-formfield-demo"
                          aria-describedby="ds-formfield-demo-hint"
                          placeholder="Add owner/repo…"
                          value={barInput}
                          onChange={(e) => setBarInput(e.target.value)}
                        />
                      </InputBar>
                    </FormField>
                    <div className="mt-2">
                      <FieldError
                        id="ds-fielderror-demo"
                        message="Standalone FieldError renders inside a stable role=&quot;alert&quot; region."
                      />
                    </div>
                  </div>
                </div>
              </Card>
            </div>
          </Container>
        </Section>

        {/* Cards & input & dialog */}
        <Section className="pt-0">
          <Container>
            <SectionHeader eyebrow="Components" title="Cards, inputs & dialogs" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              <Card
                variant="action"
                padding="lg"
                header={
                  <CardHeader>
                    <CardTitle>AI Chat + Docs</CardTitle>
                    <Badge variant="soft" tone="secondary">2 repos</Badge>
                  </CardHeader>
                }
                footer={
                  <CardFooter>
                    <Mono>142ms boot</Mono>
                    <Button size="sm" variant="outline">Remix</Button>
                  </CardFooter>
                }
              >
                <CardSubtitle accent="secondary">open-webui + fumadocs</CardSubtitle>
                <CardDescription className="mt-2">
                  Streaming chat wired to an interactive MDX documentation pane.
                </CardDescription>
              </Card>

              <div className="flex flex-col gap-gutter-md">
                <Input
                  label="Repository URL"
                  hint="Paste a github.com/owner/repo URL"
                  placeholder="github.com/owner/repo"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                />
                <Input
                  label="With error"
                  error="That repository could not be found."
                  defaultValue="owner/missing"
                />
                <div className="flex flex-col gap-1.5">
                  <Mono className="text-[11px] uppercase tracking-wider">InputBar + BareInput</Mono>
                  <InputBar>
                    <Chip variant="repo" dot="primary">shadcn/ui</Chip>
                    <BareInput
                      aria-label="Add repository slug"
                      placeholder="Add owner/repo…"
                      value={barInput}
                      onChange={(e) => setBarInput(e.target.value)}
                    />
                  </InputBar>
                </div>
                <Button variant="secondary" onClick={() => setDialogOpen(true)}>
                  Open dialog
                </Button>
              </div>
            </div>
          </Container>
        </Section>

        {/* Motion, shadows, z-index & opacity */}
        <Section className="pt-0 pb-20">
          <Container>
            <SectionHeader eyebrow="Foundations" title="Motion, elevation & layers" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              <Panel title="Motion">
                <div className="flex flex-col gap-2 w-full">
                  {Object.entries(motion).map(([name, token]) => (
                    <div key={name} className="flex flex-col">
                      <Mono className="text-mono-sm text-on-surface">
                        {name} · {token.value.duration} {token.value.timingFunction}
                      </Mono>
                      <Mono className="text-[11px]">{token.description}</Mono>
                    </div>
                  ))}
                </div>
              </Panel>
              <Panel title="Shadows">
                <div className="flex flex-wrap gap-4">
                  {Object.entries(shadows).map(([name, token]) => (
                    <div
                      key={name}
                      className="w-16 h-16 rounded-md bg-surface border border-outline-strong"
                      style={{ boxShadow: token.value }}
                      title={name}
                    />
                  ))}
                </div>
              </Panel>
              <Panel title="Z-index">
                <div className="flex flex-col gap-2 w-full">
                  {Object.entries(zIndex).map(([name, token]) => (
                    <div key={name} className="flex items-center justify-between gap-2">
                      <Mono className="text-mono-sm text-on-surface">{name}</Mono>
                      <Mono className="text-[11px]">z-{token.value} · {token.description}</Mono>
                    </div>
                  ))}
                </div>
              </Panel>
              <Panel title="Opacity">
                <div className="flex flex-wrap gap-4 w-full">
                  {Object.entries(opacity).map(([name, token]) => (
                    <div key={name} className="flex flex-col items-center gap-1.5">
                      <div
                        className="w-12 h-12 rounded-md bg-primary border border-outline-strong"
                        style={{ opacity: token.value }}
                        aria-hidden="true"
                      />
                      <Mono className="text-[11px]">{name} · {token.value}</Mono>
                    </div>
                  ))}
                </div>
              </Panel>
            </div>
          </Container>
        </Section>
      </main>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Accessible dialog"
        description="Focus is trapped, Escape closes, and scroll is locked while open."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => setDialogOpen(false)}>Confirm</Button>
          </>
        }
      >
        <DialogSection>
          <Body>
            This dialog is built on a small, dependency-free primitive that manages focus and
            keyboard interaction for you.
          </Body>
          <Input label="Example field" placeholder="Type here…" />
        </DialogSection>
      </Dialog>
    </div>
  );
}