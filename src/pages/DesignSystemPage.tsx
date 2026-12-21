import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { RepoStitchLogo } from '../components/Logo';
import { SkipLink } from '../components/layout/SkipLink';
import {
  Alert,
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
  EmptyState,
  fontSize,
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
  Skeleton,
  spacing,
  Spinner,
  StatusDot,
  Switch,
  Textarea,
  Title,
  Toast,
  Tooltip,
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
  const [presetValue, setPresetValue] = useState('framer-kinetic');
  const [notesValue, setNotesValue] = useState('');
  const [strictTokens, setStrictTokens] = useState(true);
  const [autoSync, setAutoSync] = useState(true);
  const [showToast, setShowToast] = useState(true);
  const [showDismissibleAlert, setShowDismissibleAlert] = useState(true);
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

        {/* Selection & form controls */}
        <Section className="pt-0">
          <Container>
            <SectionHeader
              eyebrow="Components"
              title="Selection & form controls"
              description="Select, Textarea, Checkbox, and Switch follow the Input accessibility contract: programmatic labels, helper text, error wiring via aria-invalid and aria-describedby, and visible focus rings."
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              <Card variant="minimal" padding="lg" className="flex flex-col gap-4">
                <Select
                  label="Design system preset"
                  hint="Controls typography scale and surface rhythm"
                  value={presetValue}
                  onChange={(e) => setPresetValue(e.target.value)}
                  options={[
                    { value: 'framer-kinetic', label: 'Framer Kinetic' },
                    { value: 'webflow-editorial', label: 'Webflow Editorial' },
                    { value: 'linear-minimal', label: 'Linear Minimal' },
                  ]}
                />
                <Textarea
                  label="Domain guidance"
                  hint="Optional synthesis instructions passed to the blueprint engine"
                  rows={3}
                  placeholder="e.g. Prioritize keyboard shortcuts and dark-mode contrast…"
                  value={notesValue}
                  onChange={(e) => setNotesValue(e.target.value)}
                />
              </Card>
              <Card variant="minimal" padding="lg" className="flex flex-col justify-between gap-4">
                <div className="flex flex-col gap-4">
                  <Checkbox
                    label="Enforce semantic design tokens"
                    hint="Blocks hardcoded hex colors during CI checks."
                    checked={strictTokens}
                    onChange={(e) => setStrictTokens(e.target.checked)}
                  />
                  <Switch
                    label="Auto-sync repository metadata"
                    hint="Keeps commit counts and license badges updated."
                    checked={autoSync}
                    onCheckedChange={setAutoSync}
                  />
                </div>
                <div className="pt-3 border-t border-outline flex flex-wrap items-center gap-3">
                  <Mono className="text-[11px] uppercase tracking-wider">Tooltip</Mono>
                  <Tooltip content="Undo (Cmd/Ctrl+Z)" placement="top">
                    <Button size="sm" variant="outline">Hover or focus</Button>
                  </Tooltip>
                  <Tooltip content="Press Escape to dismiss" placement="bottom">
                    <Button size="sm" variant="secondary">Bottom tooltip</Button>
                  </Tooltip>
                </div>
              </Card>
            </div>
          </Container>
        </Section>

        {/* Feedback: Alert & Toast */}
        <Section className="pt-0">
          <Container>
            <SectionHeader
              eyebrow="Components"
              title="Feedback: Alert & Toast"
              description="Four semantic tones with automatic role='alert' (error/warning) or role='status' (info/success) announcements and optional recovery actions."
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              <Card variant="minimal" padding="lg" className="flex flex-col gap-3">
                <Alert tone="info" title="Design tokens synced">
                  All four workspaces share the canonical --shs-* obsidian tokens.
                </Alert>
                <Alert tone="success" title="Build passed">
                  Typecheck, ARIA tests, and bundle verification succeeded.
                </Alert>
                {showDismissibleAlert ? (
                  <Alert
                    tone="warning"
                    title="Rate limit approaching"
                    onDismiss={() => setShowDismissibleAlert(false)}
                    action={
                      <Button size="sm" variant="outline">
                        Connect GitHub
                      </Button>
                    }
                  >
                    Connect a personal access token to increase API quota.
                  </Alert>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => setShowDismissibleAlert(true)}>
                    Restore warning alert
                  </Button>
                )}
                <Alert tone="error" title="GitHub fetch failed">
                  Could not load repository tree (HTTP 403).
                </Alert>
              </Card>
              <Card variant="minimal" padding="lg" className="flex flex-col justify-between gap-4">
                <div className="flex flex-col gap-3">
                  <Mono className="text-[11px] uppercase tracking-wider">Toast notifications</Mono>
                  {showToast ? (
                    <Toast
                      tone="success"
                      title="Snapshot copied"
                      description="Shareable workspace link copied to clipboard."
                      onDismiss={() => setShowToast(false)}
                      action={
                        <Button size="sm" variant="ghost" onClick={() => setShowToast(false)}>
                          Undo
                        </Button>
                      }
                    />
                  ) : (
                    <Button size="sm" variant="secondary" onClick={() => setShowToast(true)}>
                      Show toast
                    </Button>
                  )}
                  <Toast
                    tone="error"
                    title="Sync interrupted"
                    description="Check network connectivity and retry."
                  />
                </div>
                <Body className="text-mono-sm">
                  Accessibility: Error and warning surfaces use <Mono>role=&quot;alert&quot;</Mono>; informational and success surfaces use <Mono>role=&quot;status&quot;</Mono>.
                </Body>
              </Card>
            </div>
          </Container>
        </Section>

        {/* Loading & empty states */}
        <Section className="pt-0">
          <Container>
            <SectionHeader
              eyebrow="Components"
              title="Loading & empty states"
              description="Dimension-reserving Spinner and Skeleton primitives prevent layout shift, while EmptyState guides users toward the next action."
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              <Card variant="minimal" padding="lg" className="flex flex-col gap-5">
                <div className="flex flex-wrap items-center gap-4">
                  <Spinner size="xs" label="Syncing" />
                  <Spinner size="sm" tone="secondary" label="Analyzing" />
                  <Spinner size="md" label="Loading workspace" showLabel />
                  <Spinner size="lg" tone="muted" label="Booting container" />
                </div>
                <div className="flex items-center gap-3 pt-3 border-t border-outline">
                  <Skeleton variant="circle" size="md" />
                  <Skeleton variant="text" lines={2} size="sm" />
                </div>
                <Skeleton variant="rect" size="sm" />
              </Card>
              <EmptyState
                title="No repositories stitched yet"
                description="Add two or more GitHub repositories to inspect components and synthesize a unified workspace."
                action={<Button size="sm">Add repository</Button>}
                secondaryAction={<Button size="sm" variant="outline">Browse templates</Button>}
              />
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
                    <Tooltip key={name} content={name}>
                      <button
                        type="button"
                        aria-label={`Shadow token ${name}`}
                        className="w-16 h-16 rounded-md bg-surface border border-outline-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                        style={{ boxShadow: token.value }}
                      />
                    </Tooltip>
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