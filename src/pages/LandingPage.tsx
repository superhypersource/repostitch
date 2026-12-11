import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { GitHubIcon } from '../components/Logo';
import { SiteFooter } from '../components/layout/SiteFooter';
import { SiteHeader } from '../components/layout/SiteHeader';
import { SkipLink } from '../components/layout/SkipLink';
import { ConnectGitHubModal } from '../components/modals/ConnectGitHubModal';
import { GeminiKeyModal } from '../components/modals/GeminiKeyModal';
import { ImportSheetModal } from '../components/modals/ImportSheetModal';
import {
  Badge,
  BareInput,
  Body,
  Button,
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardSubtitle,
  CardTitle,
  Chip,
  Container,
  Display,
  Headline,
  Mono,
  Section,
  SectionHeader,
  StatusDot,
  Title,
} from '../design-system';
import { DESIGN_PRESETS } from '../services/designPresets';
import { createPlaceholderRepo, PRESET_REPOS, parseGitHubRepoUrl } from '../services/github';
import { useStitchStore } from '../store/useStitchStore';
import type { DesignPresetId, RepoAccent, RepoItem, SurfaceMode } from '../types/repostitch';

/* ---------------------------------- Icons --------------------------------- */
type IconProps = { className?: string };
const iconBase = 'w-4 h-4';

function SparklesIcon({ className = iconBase }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      aria-hidden="true"
    >
      <path
        d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"
        strokeLinejoin="round"
      />
      <path
        d="M19 15l.9 2.4L22 18l-2.1.6L19 21l-.9-2.4L16 18l2.1-.6L19 15z"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TableIcon({ className = 'w-4 h-4 text-secondary' }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18M9 4v16" />
    </svg>
  );
}

function ArrowRightIcon({ className = iconBase }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function LayersIcon({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      aria-hidden="true"
    >
      <path d="M12 3l9 5-9 5-9-5 9-5z" strokeLinejoin="round" />
      <path
        d="M3 13l9 5 9-5M3 18l9 5 9-5"
        strokeLinejoin="round"
        strokeLinecap="round"
        opacity="0.6"
      />
    </svg>
  );
}

function PlayIcon({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M10 8.5l6 3.5-6 3.5v-7z" strokeLinejoin="round" />
    </svg>
  );
}

function ShieldIcon({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      aria-hidden="true"
    >
      <path d="M12 3l7 3v5c0 4.5-3 7.5-7 10-4-2.5-7-5.5-7-10V6l7-3z" strokeLinejoin="round" />
      <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CodeIcon({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      aria-hidden="true"
    >
      <path
        d="M8 7l-5 5 5 5M16 7l5 5-5 5M13 5l-2 14"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* ---------------------------------- Data ---------------------------------- */
interface TemplateItem {
  title: string;
  subtitle: string;
  subtitleAccent: 'secondary' | 'primary';
  description: string;
  meta: string;
  repos: string[];
  presetId: DesignPresetId;
  prompt: string;
}

const TEMPLATES: TemplateItem[] = [
  {
    title: 'AI Chat + Docs Viewer',
    subtitle: 'open-webui + fumadocs',
    subtitleAccent: 'secondary',
    description: 'Streaming chat sidebar wired directly to an interactive MDX documentation pane.',
    meta: '2 repos · Framer Kinetic',
    repos: ['open-webui', 'fumadocs'],
    presetId: 'framer',
    prompt: 'AI knowledge assistant pairing streaming chat with interactive MDX docs',
  },
  {
    title: 'SaaS Dashboard + Auth',
    subtitle: 'shadcn/ui + better-auth',
    subtitleAccent: 'primary',
    description:
      'Structured 12-col analytics layout paired with client-side session and role switcher mocks.',
    meta: '2 repos · Webflow Editorial',
    repos: ['shadcn/ui', 'better-auth'],
    presetId: 'webflow',
    prompt: 'Structured B2B SaaS platform with onboarding, role auth, and telemetry dashboard',
  },
  {
    title: 'Design System Playground',
    subtitle: 'radix-ui + tailwindcss',
    subtitleAccent: 'secondary',
    description: 'Inspect accessible primitives and live theme tokens side by side in one sandbox.',
    meta: '2 repos · Obsidian DevTool',
    repos: ['radix-ui', 'tailwindcss'],
    presetId: 'obsidian',
    prompt: 'Interactive UI component playground and live design-token studio',
  },
];

const FEATURED_AESTHETICS: Array<{ id: DesignPresetId; label: string; tag: string }> = [
  { id: 'framer', label: 'Framer Kinetic', tag: 'Motion & Bento' },
  { id: 'webflow', label: 'Webflow Editorial', tag: 'Structured SaaS' },
  { id: 'obsidian', label: 'Obsidian DevTool', tag: 'Dark Precision' },
  { id: 'dark-ops', label: 'Dark-Ops Telemetry', tag: 'Cyber HUD' },
];

const STARTER_PROMPTS: Array<{
  label: string;
  prompt: string;
  repos: string[];
  presetId: DesignPresetId;
}> = [
  {
    label: 'AI Agent Studio',
    prompt: 'Build an AI Agent Workspace combining visual canvas, streaming chat & tool calls',
    repos: ['shadcn/ui', 'open-webui', 'excalidraw'],
    presetId: 'framer',
  },
  {
    label: 'SaaS Analytics Portal',
    prompt: 'Build a structured B2B SaaS portal with onboarding, live KPIs & billing workflow',
    repos: ['shadcn/ui', 'better-auth', 'fumadocs'],
    presetId: 'webflow',
  },
  {
    label: 'Creator Tool',
    prompt: 'Build an interactive browser design & diagramming studio with instant export',
    repos: ['tldraw/tldraw', 'shadcn/ui', 'radix-ui'],
    presetId: 'framer',
  },
  {
    label: 'SecOps / OSINT HUD',
    prompt: 'Build a Dark-Ops telemetry console uniting API probes, route monitoring & alerts',
    repos: ['vercel/ai-chatbot', 'better-auth'],
    presetId: 'dark-ops',
  },
];

const PRINCIPLES: Array<{ icon: ReactNode; title: string; description: string }> = [
  {
    icon: <LayersIcon />,
    title: 'Compose, don’t rebuild',
    description:
      'Wire any combination of open-source repos onto one canvas and preview them as a single app.',
  },
  {
    icon: <PlayIcon />,
    title: 'Runs in the browser',
    description:
      'WebContainers boot Vite + React + Tailwind client-side. No servers, no installs, no cold starts.',
  },
  {
    icon: <ShieldIcon />,
    title: 'Your keys stay local',
    description:
      'GitHub tokens and AI keys live in localStorage and never touch a RepoStitch backend.',
  },
  {
    icon: <CodeIcon />,
    title: 'Open source, open design',
    description:
      'MIT licensed, with an in-repo living style guide. Fork the tokens, not just the code.',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Paste repos or a prompt',
    description: 'Drop GitHub URLs, import a sheet, or describe the product you want to build.',
  },
  {
    step: '02',
    title: 'Pick an aesthetic',
    description:
      'Choose from Framer Kinetic, Webflow Editorial, Obsidian DevTool, or Dark-Ops Telemetry.',
  },
  {
    step: '03',
    title: 'Preview & export',
    description:
      'Run the stitched frontend live in the browser, then share a link or export a standalone zip.',
  },
];

/* ---------------------------------- Page ---------------------------------- */
export function LandingPage() {
  const navigate = useNavigate();
  const {
    landingRepos,
    addLandingRepo,
    removeLandingRepo,
    setLandingRepos,
    launchWorkspaceWithRepos,
    llmProvider,
    openGitHubModal,
    openImportSheetModal,
    hydrateGitHubSession,
    restoreFromShareHashOrStorage,
  } = useStitchStore(
    useShallow((s) => ({
      landingRepos: s.landingRepos,
      addLandingRepo: s.addLandingRepo,
      removeLandingRepo: s.removeLandingRepo,
      setLandingRepos: s.setLandingRepos,
      launchWorkspaceWithRepos: s.launchWorkspaceWithRepos,
      llmProvider: s.llmProvider,
      openGitHubModal: s.openGitHubModal,
      openImportSheetModal: s.openImportSheetModal,
      hydrateGitHubSession: s.hydrateGitHubSession,
      restoreFromShareHashOrStorage: s.restoreFromShareHashOrStorage,
    })),
  );

  const [inputValue, setInputValue] = useState('');
  const [promptInput, setPromptInput] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<DesignPresetId>('framer');
  const [previewSurface, setPreviewSurface] = useState<SurfaceMode>('landing');

  useEffect(() => {
    void hydrateGitHubSession();
    if (typeof window !== 'undefined' && window.location.hash.startsWith('#s=')) {
      void restoreFromShareHashOrStorage().then((restored) => {
        if (restored) navigate('/workspace');
      });
    }
  }, [hydrateGitHubSession, restoreFromShareHashOrStorage, navigate]);

  const resolveFinalRepos = () => {
    let finalRepos = [...landingRepos];
    if (inputValue.trim()) {
      const parsed = parseGitHubRepoUrl(inputValue);
      const slug = parsed
        ? parsed.displaySlug
        : inputValue
            .trim()
            .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
            .replace(/\/+$/, '');
      if (slug && !finalRepos.includes(slug)) {
        finalRepos = [...finalRepos, slug];
      }
    }
    return finalRepos;
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === 'Enter' || e.key === ',') && inputValue.trim()) {
      e.preventDefault();
      addLandingRepo(inputValue.replace(/,$/, ''));
      setInputValue('');
    } else if (e.key === 'Backspace' && !inputValue && landingRepos.length > 0) {
      removeLandingRepo(landingRepos[landingRepos.length - 1]);
    }
  };

  const handleLaunchWorkspace = (autoBuild: boolean) => {
    const finalRepos = resolveFinalRepos();
    if (inputValue.trim()) setInputValue('');
    void launchWorkspaceWithRepos(finalRepos, [], {
      prompt: promptInput.trim() || undefined,
      presetId: selectedPreset,
      autoBuild,
    });
    navigate('/workspace');
  };

  const handleLoadTemplate = (tpl: TemplateItem) => {
    setLandingRepos(tpl.repos);
    setSelectedPreset(tpl.presetId);
    setPromptInput(tpl.prompt);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const previewRepos: RepoItem[] = useMemo(() => {
    const slugs =
      landingRepos.length > 0 ? landingRepos : ['shadcn/ui', 'open-webui', 'excalidraw'];
    return slugs.map((slug, idx) => {
      const accent: RepoAccent = idx % 2 === 0 ? 'primary' : 'secondary';
      const preset = PRESET_REPOS[slug];
      return preset ? { ...preset, accent } : createPlaceholderRepo(slug, accent);
    });
  }, [landingRepos]);

  const [liveLandingPreviewHtml, setLiveLandingPreviewHtml] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      import('../services/productSynthesizer'),
      import('../services/generativeUiEngine'),
    ]).then(([{ buildLocalBlueprint }, { buildLocalStitchHtml }]) => {
      if (cancelled) return;
      const bp = buildLocalBlueprint(
        'RepoStitch Studio',
        previewRepos.map((r) => ({
          slug: r.slug,
          description: r.description,
          topics: r.topics ?? [],
          readmeExcerpt: '',
          selectedComponents: r.components.filter((c) => c.selected).map((c) => c.name),
          framework: r.framework,
          architectureLayer: r.architectureLayer,
        })),
        promptInput.trim()
          ? {
              productGoalPreset: 'custom',
              productGoal: promptInput.trim(),
              targetAudience: 'Builders, product teams & early adopters',
              selectedScreens: ['landing', 'dashboard', 'mobile'],
              designPresetId: selectedPreset,
              preferredProvider: llmProvider,
              preferredModel: '',
              additionalNotes: '',
            }
          : undefined,
      );
      setLiveLandingPreviewHtml(
        buildLocalStitchHtml({
          blueprint: bp,
          repos: previewRepos,
          surface: previewSurface,
          presetId: selectedPreset,
        }),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [previewRepos, promptInput, selectedPreset, previewSurface, llmProvider]);

  return (
    <div className="min-h-screen relative overflow-x-clip dot-grid-bg flex flex-col bg-background text-on-background">
      <SkipLink />
      {/* Ambient glows */}
      <div
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[300px] rounded-full bg-primary/10 blur-[100px]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute top-20 left-1/3 -translate-x-1/3 w-[440px] h-[220px] rounded-full bg-secondary/8 blur-[90px]"
        aria-hidden="true"
      />

      {/* 1. Top navbar */}
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="flex-1 relative z-10 focus:outline-none">
        {/* 2. Hero + studio entry bar */}
        <section className="pt-14 pb-12">
          <Container className="flex flex-col items-center gap-gutter-lg">
            <div className="mx-auto flex flex-col items-center gap-gutter-sm text-center max-w-3xl framer-reveal">
              <Badge variant="soft" tone="success" icon={<StatusDot tone="success" pulse />}>
                WebContainer v2 · Zero-Backend Live Runtime
              </Badge>
              <Display>
                Stitch open-source repos into{' '}
                <span className="bg-gradient-to-r from-on-background via-primary to-secondary bg-clip-text text-transparent">
                  one live frontend.
                </span>
              </Display>
              <Body className="text-body-lg max-w-2xl text-pretty">
                Mount multiple GitHub repositories or sheets into a browser-native WebContainer with
                AST-level component stitching, visual aesthetic presets, and instant Vite HMR.
              </Body>
            </div>

            {/* Elevated Hero Command Studio Card */}
            <div className="w-full max-w-4xl mx-auto relative mt-2 text-left">
              <div
                className="pointer-events-none absolute -inset-px rounded-xl bg-gradient-to-r from-primary/35 via-secondary/25 to-primary/35 opacity-60 blur-[1px]"
                aria-hidden="true"
              />
              <div className="relative rounded-xl studio-glass border border-outline-strong p-4 md:p-5 flex flex-col gap-3.5 shadow-[0_24px_72px_rgba(0,0,0,0.6)]">
                <div
                  className="pointer-events-none absolute inset-x-8 top-0 h-px studio-top-highlight"
                  aria-hidden="true"
                />
                {/* Row 1: prompt */}
                <div className="flex flex-col gap-2 px-3 py-2.5 rounded-lg bg-background/70 border border-outline focus-within:border-primary/70 transition-colors">
                  <div className="flex items-center gap-2">
                    <span className="hidden sm:inline text-primary shrink-0" aria-hidden="true">
                      <SparklesIcon className="w-[18px] h-[18px]" />
                    </span>
                    <input
                      id="quick-product-prompt"
                      type="text"
                      value={promptInput}
                      onChange={(e) => setPromptInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && promptInput.trim()) {
                          e.preventDefault();
                          handleLaunchWorkspace(true);
                        }
                      }}
                      aria-label="Describe what product you want to build"
                      placeholder="Describe your product idea (e.g., AI agent studio, SaaS billing portal, creator tool)…"
                      className="flex-1 min-w-0 bg-transparent border-none text-on-surface placeholder-on-surface-muted font-body text-body-md focus:ring-0 focus:outline-none py-0.5"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-on-surface-muted mr-0.5">
                      Try
                    </span>
                    {STARTER_PROMPTS.map((sp) => (
                      <Chip
                        key={sp.label}
                        variant="action"
                        dot="none"
                        onClick={() => {
                          setPromptInput(sp.prompt);
                          setLandingRepos(sp.repos);
                          setSelectedPreset(sp.presetId);
                        }}
                      >
                        {sp.label}
                      </Chip>
                    ))}
                  </div>
                </div>

                {/* Row 2: mounted repos + actions */}
                <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5 pt-2 border-t border-outline/60">
                  <div className="flex-1 flex flex-wrap items-center gap-2 px-2.5 py-1.5 rounded-lg bg-surface-elevated/60 border border-outline focus-within:border-primary/70">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-on-surface-muted mr-0.5">
                      Mounted:
                    </span>
                    {landingRepos.map((slug, idx) => (
                      <Chip
                        key={slug}
                        variant="repo"
                        dot={idx % 2 === 0 ? 'primary' : 'secondary'}
                        onRemove={() => removeLandingRepo(slug)}
                        removeLabel={`Remove ${slug}`}
                        icon={null}
                      >
                        {slug}
                      </Chip>
                    ))}
                    <BareInput
                      id="repo-url-input"
                      value={inputValue}
                      onChange={(e) => setInputValue(e.target.value)}
                      onKeyDown={handleKeyDown}
                      aria-label="Paste a GitHub repository URL"
                      placeholder="Paste github.com/owner/repo and press Enter…"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={openImportSheetModal}
                      startIcon={<TableIcon />}
                      title="Extract repos & URLs from Google Sheets, CSV, or bulk notes"
                    >
                      Import sheet
                    </Button>
                    <Button
                      variant="outline"
                      size="md"
                      onClick={() => handleLaunchWorkspace(false)}
                    >
                      Open canvas
                    </Button>
                    <Button
                      id="launch-canvas-btn"
                      variant="primary"
                      size="md"
                      onClick={() => handleLaunchWorkspace(true)}
                      endIcon={<ArrowRightIcon />}
                      className="shadow-[0_0_24px_rgba(139,92,246,0.45)]"
                    >
                      Stitch &amp; Preview
                    </Button>
                  </div>
                </div>

                {/* Row 3: aesthetic picker */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline/60">
                  <span className="font-mono text-[11px] text-on-surface-muted">
                    Visual aesthetic
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {FEATURED_AESTHETICS.map((aes) => {
                      const preset = DESIGN_PRESETS[aes.id];
                      return (
                        <Chip
                          key={aes.id}
                          variant="filter"
                          dot="none"
                          active={selectedPreset === aes.id}
                          onClick={() => setSelectedPreset(aes.id)}
                          aria-pressed={selectedPreset === aes.id}
                        >
                          <span
                            className="inline-flex items-center gap-0.5 mr-1.5"
                            aria-hidden="true"
                          >
                            <span
                              className="w-2 h-2 rounded-full border border-white/20"
                              style={{ backgroundColor: preset.swatchColors[1] }}
                            />
                            <span
                              className="w-2 h-2 rounded-full border border-white/20"
                              style={{ backgroundColor: preset.swatchColors[2] }}
                            />
                          </span>
                          {aes.label}
                          <span className="opacity-70 hidden sm:inline">· {aes.tag}</span>
                        </Chip>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </Container>
        </section>

        {/* 3. Framed 3-Pane Architecture Showcase */}
        <Section id="preview" className="pt-0 pb-20">
          <Container>
            <div className="rounded-xl border border-outline-strong overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.65)] bg-surface/80">
              {/* Window chrome */}
              <div className="px-gutter-md py-2.5 border-b border-outline bg-surface-muted flex flex-wrap items-center justify-between gap-gutter-md">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-outline-strong" aria-hidden="true" />
                  <span className="w-2.5 h-2.5 rounded-full bg-outline-strong" aria-hidden="true" />
                  <span className="w-2.5 h-2.5 rounded-full bg-outline-strong" aria-hidden="true" />
                  <Mono className="ml-2 text-mono-sm">
                    repostitch-studio · {DESIGN_PRESETS[selectedPreset].name}
                  </Mono>
                </div>
                <div className="flex items-center gap-3">
                  <span className="hidden md:inline-flex items-center gap-1.5 font-mono text-[11px] text-success">
                    <span className="w-1.5 h-1.5 rounded-full bg-success" aria-hidden="true" />
                    Vite HMR · Live
                  </span>
                  <div
                    className="flex items-center p-0.5 rounded bg-surface border border-outline"
                    role="tablist"
                    aria-label="Preview surface"
                  >
                    {(
                      [
                        { key: 'landing', label: 'Landing' },
                        { key: 'dashboard', label: 'Dashboard' },
                        { key: 'mobile', label: 'Mobile' },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.key}
                        type="button"
                        role="tab"
                        aria-selected={previewSurface === s.key}
                        onClick={() => setPreviewSurface(s.key)}
                        className={`px-2 py-0.5 rounded-sm font-mono text-[11px] transition-colors ${
                          previewSurface === s.key
                            ? 'bg-primary text-on-primary'
                            : 'text-on-surface-muted hover:text-on-surface'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <span className="font-mono text-mono-sm text-secondary hidden sm:inline">
                    {previewRepos.length} repos linked
                  </span>
                </div>
              </div>

              {/* Canvas + embedded UI */}
              <div className="canvas-dot-grid p-4 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch relative text-left">
                <div className="lg:col-span-4 flex flex-col justify-between gap-3 relative z-10">
                  <div className="flex items-center justify-between px-1">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-on-surface-muted">
                      Repo Library
                    </span>
                    <span className="px-2 py-0.5 rounded bg-surface border border-outline font-mono text-[10px] text-secondary">
                      AST Graph · Synced
                    </span>
                  </div>
                  <div className="flex flex-col gap-2.5 flex-1 justify-center">
                    {previewRepos.slice(0, 3).map((repo, idx) => (
                      <Card
                        key={repo.id}
                        variant="elevated"
                        padding="sm"
                        className="p-3.5 shadow-[0_0_20px_rgba(139,92,246,0.08)] border-l-2"
                        style={{
                          borderLeftColor: idx % 2 === 0 ? '#8B5CF6' : '#06B6D4',
                        }}
                      >
                        <CardHeader>
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${idx % 2 === 0 ? 'bg-primary' : 'bg-secondary'}`}
                              aria-hidden="true"
                            />
                            <h3 className="font-mono text-mono-md text-on-surface truncate">
                              {repo.slug}
                            </h3>
                          </div>
                          <span className="font-mono text-[10px] text-secondary shrink-0">
                            {repo.framework}
                          </span>
                        </CardHeader>
                        <CardDescription lines={2} className="mt-1.5">
                          {repo.description}
                        </CardDescription>
                      </Card>
                    ))}
                  </div>
                  <Button
                    variant="secondary"
                    size="md"
                    fullWidth
                    onClick={() => handleLaunchWorkspace(true)}
                    className="mt-1"
                    endIcon={<ArrowRightIcon />}
                  >
                    Open full studio
                  </Button>
                </div>

                {/* Live iframe preview + WebContainer console footer */}
                <div className="lg:col-span-8 rounded-lg bg-background border border-outline-strong overflow-hidden flex flex-col min-h-[480px]">
                  <iframe
                    key={`${selectedPreset}-${previewSurface}-${previewRepos.map((r) => r.slug).join(',')}-${promptInput}`}
                    srcDoc={liveLandingPreviewHtml}
                    title="RepoStitch interactive preview"
                    sandbox="allow-scripts allow-forms allow-modals"
                    className="w-full h-full flex-1 border-0 bg-background min-h-[440px]"
                  />
                  <div className="px-3 py-2 border-t border-outline bg-surface-muted flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="text-on-surface-muted">
                      <span className="text-secondary">~/repostitch</span> $ npm run dev
                    </span>
                    <span className="text-success">
                      [vite] hmr ready · {previewRepos.length} modules stitched
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </Container>
        </Section>

        {/* 4. Open design principles (4-column Capabilities Strip) */}
        <Section className="pt-0 pb-20">
          <Container>
            <SectionHeader
              eyebrow="Why RepoStitch"
              title="Built in the open, from tokens to runtime."
              description="A landing page you can inspect, a design system you can fork, and a runtime that ships entirely in the browser."
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md p-5 rounded-xl bg-surface/75 border border-outline">
              {PRINCIPLES.map((p) => (
                <Card
                  key={p.title}
                  variant="minimal"
                  padding="md"
                  className="flex flex-col gap-3 framer-card-hover hover:border-outline-strong"
                >
                  <span className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-surface-elevated border border-outline-strong text-primary">
                    {p.icon}
                  </span>
                  <Title className="text-title-md text-on-surface">{p.title}</Title>
                  <Body>{p.description}</Body>
                </Card>
              ))}
            </div>
          </Container>
        </Section>

        {/* 5. How it works */}
        <Section className="pt-0 pb-20">
          <Container>
            <SectionHeader eyebrow="How it works" title="Three steps from repo to running app." />
            <ol className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
              {STEPS.map((s) => (
                <li key={s.step}>
                  <Card variant="action" padding="lg" className="h-full gap-3">
                    <span className="font-mono text-mono-sm text-secondary">{s.step}</span>
                    <Title className="text-title-md text-on-surface">{s.title}</Title>
                    <Body>{s.description}</Body>
                  </Card>
                </li>
              ))}
            </ol>
          </Container>
        </Section>

        {/* 6. Templates */}
        <Section id="templates" className="pt-0 pb-20">
          <Container>
            <SectionHeader
              title="Popular multi-repo stitches"
              description="Instant browser templates. Remix one to prefill the studio."
              action={
                <Link
                  to="/templates"
                  className="inline-flex items-center gap-1.5 font-label text-label-md text-secondary hover:underline whitespace-nowrap"
                >
                  Browse all templates →
                </Link>
              }
            />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
              {TEMPLATES.map((tpl) => (
                <Card
                  key={tpl.title}
                  variant="action"
                  padding="lg"
                  className="h-full justify-between gap-4 framer-card-hover hover:border-primary/50"
                  footer={
                    <CardFooter>
                      <Mono className="tabular-nums">{tpl.meta}</Mono>
                      <Button variant="outline" size="sm" onClick={() => handleLoadTemplate(tpl)}>
                        Remix
                      </Button>
                    </CardFooter>
                  }
                >
                  <header className="flex flex-col gap-1.5">
                    <CardTitle size="md">{tpl.title}</CardTitle>
                    <CardSubtitle accent={tpl.subtitleAccent}>{tpl.subtitle}</CardSubtitle>
                  </header>
                  <CardDescription className="mt-2">{tpl.description}</CardDescription>
                </Card>
              ))}
            </div>
          </Container>
        </Section>

        {/* 7. CTA band */}
        <Section className="pt-0 pb-20">
          <Container>
            <div className="relative rounded-lg border border-outline-strong bg-surface/80 overflow-hidden p-8 lg:p-12 text-center flex flex-col items-center gap-gutter-md">
              <Headline className="relative">
                Ship your next idea from other people’s code.
              </Headline>
              <Body className="relative text-body-lg max-w-xl">
                MIT licensed and local-first. Paste a repo or describe a product — RepoStitch does
                the rest.
              </Body>
              <div className="relative flex flex-wrap items-center justify-center gap-2">
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => handleLaunchWorkspace(true)}
                  endIcon={<ArrowRightIcon />}
                >
                  Launch canvas
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={openGitHubModal}
                  startIcon={<GitHubIcon className="w-4 h-4" />}
                >
                  Connect GitHub
                </Button>
              </div>
            </div>
          </Container>
        </Section>
      </main>

      {/* Footer */}
      <SiteFooter />

      <ConnectGitHubModal />
      <ImportSheetModal />
      <GeminiKeyModal />
    </div>
  );
}
