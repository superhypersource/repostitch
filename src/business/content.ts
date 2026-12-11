import type { DesignPresetId } from '../types/repostitch';

export interface TemplateGalleryItem {
  id: string;
  name: string;
  tagline: string;
  category: 'AI' | 'SaaS' | 'Design' | 'DevTools' | 'Creator' | 'Security';
  repos: string[];
  description: string;
  prompt: string;
  presetId: DesignPresetId;
  bootMs: number;
  stars: string;
  surfaces: number;
  featured?: boolean;
}

export const TEMPLATE_GALLERY: TemplateGalleryItem[] = [
  {
    id: 'ai-chat-docs',
    name: 'AI Chat + Docs Viewer',
    tagline: 'open-webui + fumadocs',
    category: 'AI',
    repos: ['open-webui', 'fumadocs'],
    description: 'Streaming chat sidebar wired directly to an interactive MDX documentation pane.',
    prompt: 'AI knowledge assistant pairing streaming chat with interactive MDX docs',
    presetId: 'framer',
    bootMs: 142,
    stars: '68k',
    surfaces: 3,
    featured: true,
  },
  {
    id: 'saas-dashboard-auth',
    name: 'SaaS Dashboard + Auth',
    tagline: 'shadcn/ui + better-auth',
    category: 'SaaS',
    repos: ['shadcn/ui', 'better-auth'],
    description: 'Structured 12-col analytics layout paired with session and role switcher mocks.',
    prompt: 'Structured B2B SaaS platform with onboarding, role auth, and telemetry dashboard',
    presetId: 'webflow',
    bootMs: 118,
    stars: '90k',
    surfaces: 4,
    featured: true,
  },
  {
    id: 'design-playground',
    name: 'Design System Playground',
    tagline: 'radix-ui + tailwindcss',
    category: 'Design',
    repos: ['radix-ui', 'tailwindcss'],
    description: 'Inspect accessible primitives and live theme tokens side by side in one sandbox.',
    prompt: 'Interactive UI component playground and live design-token studio',
    presetId: 'obsidian',
    bootMs: 96,
    stars: '165k',
    surfaces: 2,
    featured: true,
  },
  {
    id: 'agent-studio',
    name: 'AI Agent Studio',
    tagline: 'canvas + chat + tool calls',
    category: 'AI',
    repos: ['shadcn/ui', 'open-webui', 'excalidraw'],
    description: 'A visual agent workspace with streaming chat, tool calls, and a shared canvas.',
    prompt: 'Build an AI Agent Workspace combining visual canvas, streaming chat & tool calls',
    presetId: 'framer',
    bootMs: 168,
    stars: '120k',
    surfaces: 5,
  },
  {
    id: 'creator-tool',
    name: 'Creator Tool',
    tagline: 'tldraw + shadcn/ui',
    category: 'Creator',
    repos: ['tldraw/tldraw', 'shadcn/ui', 'radix-ui'],
    description: 'An interactive browser design and diagramming studio with instant export.',
    prompt: 'Build an interactive browser design & diagramming studio with instant export',
    presetId: 'framer',
    bootMs: 154,
    stars: '78k',
    surfaces: 3,
  },
  {
    id: 'secops-hud',
    name: 'SecOps / OSINT HUD',
    tagline: 'ai-chatbot + better-auth',
    category: 'Security',
    repos: ['vercel/ai-chatbot', 'better-auth'],
    description: 'A dark-ops telemetry console uniting API probes, route monitoring, and alerts.',
    prompt: 'Build a Dark-Ops telemetry console uniting API probes, route monitoring & alerts',
    presetId: 'dark-ops',
    bootMs: 132,
    stars: '41k',
    surfaces: 4,
  },
  {
    id: 'docs-portal',
    name: 'Developer Docs Portal',
    tagline: 'fumadocs + shadcn/ui',
    category: 'DevTools',
    repos: ['fumadocs', 'shadcn/ui'],
    description: 'A polished docs portal with search, API reference, and versioned guides.',
    prompt: 'Developer documentation portal with search, API reference & versioned guides',
    presetId: 'crisp-saas',
    bootMs: 88,
    stars: '52k',
    surfaces: 2,
  },
  {
    id: 'billing-portal',
    name: 'Billing & Subscription Portal',
    tagline: 'better-auth + shadcn/ui',
    category: 'SaaS',
    repos: ['better-auth', 'shadcn/ui'],
    description: 'Customer billing portal with plans, invoices, and a role-gated admin view.',
    prompt: 'Customer billing & subscription portal with invoices and role-gated admin',
    presetId: 'webflow',
    bootMs: 104,
    stars: '60k',
    surfaces: 3,
  },
  {
    id: 'component-lab',
    name: 'Component Lab',
    tagline: 'radix-ui + tailwindcss',
    category: 'Design',
    repos: ['radix-ui', 'tailwindcss'],
    description: 'A tactile component lab for testing states, themes, and accessibility.',
    prompt: 'Tactile component lab for testing states, themes and accessibility',
    presetId: 'tactile',
    bootMs: 92,
    stars: '58k',
    surfaces: 2,
  },
];

export const TEMPLATE_CATEGORIES = [
  'All',
  'AI',
  'SaaS',
  'Design',
  'DevTools',
  'Creator',
  'Security',
] as const;

export interface Testimonial {
  quote: string;
  name: string;
  role: string;
  company: string;
  hue: number;
}

export const TESTIMONIALS: Testimonial[] = [
  {
    quote:
      'We replaced a week of scaffolding with an afternoon of stitching. The browser sandbox is the demo killer — investors see the product, not a slide.',
    name: 'Maya Chen',
    role: 'Staff Engineer',
    company: 'Acme Labs',
    hue: 258,
  },
  {
    quote:
      'The design tokens and living style guide are the part I did not expect from an OSS tool. Our fork still looks and feels like RepoStitch.',
    name: 'Sofia Ramos',
    role: 'Design Systems Lead',
    company: 'Northwind',
    hue: 189,
  },
  {
    quote:
      'Self-hosting with SSO and audit logs took one Docker Compose file. That is the enterprise story most open-source tools forget to ship.',
    name: 'Noah Patel',
    role: 'Platform Lead',
    company: 'Globex',
    hue: 142,
  },
  {
    quote:
      'Pasting three repos and getting a running Vite app still feels like cheating. The exported zip dropped straight into our monorepo.',
    name: 'Liam Okafor',
    role: 'Founding Engineer',
    company: 'Initech',
    hue: 32,
  },
  {
    quote:
      'We use RepoStitch to prototype client concepts. Pro pays for itself the first time we skip a scoping sprint.',
    name: 'Priya Nair',
    role: 'Product Designer',
    company: 'Umbrella Studio',
    hue: 320,
  },
  {
    quote:
      'The audit log and RBAC made security review painless. Our CISO signed off in a single call.',
    name: 'Ethan Brooks',
    role: 'CTO',
    company: 'Vertex Health',
    hue: 210,
  },
];

export interface FaqItem {
  question: string;
  answer: string;
  category: 'Product' | 'Pricing' | 'Security' | 'Enterprise';
}

export const FAQS: FaqItem[] = [
  {
    question: 'Do I need a backend to use RepoStitch?',
    answer:
      'No. Stitching happens entirely in your browser with WebContainers. There is no RepoStitch server in the loop, which is why private repos and AI keys stay on your device.',
    category: 'Product',
  },
  {
    question: 'Which repositories work best?',
    answer:
      'React, Next.js, Vite, and Tailwind component libraries give the richest results, because RepoStitch inspects `.tsx`/`.jsx` components. Any public GitHub repo can be linked; unsupported code is sandboxed gracefully.',
    category: 'Product',
  },
  {
    question: 'Can I export what I build?',
    answer:
      'Yes. Every project can be exported as a standalone zip, shared as a live preview link, or opened directly in the stitch canvas for further remixing.',
    category: 'Product',
  },
  {
    question: 'How does the free plan differ from Pro?',
    answer:
      'Free includes 3 projects, 3 repos per stitch, and 25 AI generations a month. Pro unlocks unlimited projects, 10 repos per stitch, 500 generations, and private repos. Team adds seats, RBAC, and audit logs.',
    category: 'Pricing',
  },
  {
    question: 'Can I switch between monthly and annual billing?',
    answer:
      'Yes. Annual billing saves roughly two months. You can switch cycles from Billing settings; the change is prorated on paid plans.',
    category: 'Pricing',
  },
  {
    question: 'Is there a discount for open source or education?',
    answer:
      'Public open-source maintainers and accredited students get Pro free. Email hello@repostitch.dev with a link to your repo or institution.',
    category: 'Pricing',
  },
  {
    question: 'Where are my GitHub token and AI keys stored?',
    answer:
      'Entirely in your browser localStorage. They are sent only to api.github.com or your chosen AI provider, never to a RepoStitch server. Clearing site data removes them.',
    category: 'Security',
  },
  {
    question: 'Do you support SSO and SCIM?',
    answer:
      'Enterprise supports SAML 2.0 and OIDC single sign-on plus SCIM 2.0 provisioning. Both are configurable from the SSO & SCIM settings page and can be enforced org-wide.',
    category: 'Enterprise',
  },
  {
    question: 'Can we self-host RepoStitch?',
    answer:
      'Yes. Enterprise ships a containerized, air-gap-friendly deployment with Docker Compose or Kubernetes. See the self-hosting guide for requirements.',
    category: 'Enterprise',
  },
  {
    question: 'What is the uptime SLA for Enterprise?',
    answer:
      'Enterprise includes a 99.95% uptime SLA, priority support, and a named success manager. Team includes 99.9% and priority support.',
    category: 'Enterprise',
  },
];

export interface Stat {
  value: string;
  label: string;
}

export const STATS: Stat[] = [
  { value: '12k+', label: 'repos stitched' },
  { value: '38ms', label: 'median HMR latency' },
  { value: '100%', label: 'browser-native runtime' },
  { value: 'MIT', label: 'open-source license' },
];

export interface ChangelogEntry {
  version: string;
  date: string;
  kind: 'major' | 'minor' | 'patch' | 'security';
  title: string;
  items: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.0.0',
    date: '2026-12-10',
    kind: 'major',
    title: 'RepoStitch 1.0 — from idea to shipped product',
    items: [
      'New open design system with tokens, primitives, and a living style guide at /design.',
      'Redesigned landing page with multi-repo studio, live preview, and templates.',
      'Team, billing, SSO/SCIM, audit log, and API key management.',
      'Self-hosted deployment with Docker Compose and nginx.',
      'Open-source governance: CONTRIBUTING, SECURITY, CODE_OF_CONDUCT, and CI.',
    ],
  },
  {
    version: '0.9.0',
    date: '2026-11-18',
    kind: 'minor',
    title: 'Collaboration & a shared canvas',
    items: [
      'Shared team workspace with role-based access control.',
      'Audit log with 90-day retention on Team.',
      'Project duplication and archived projects.',
    ],
  },
  {
    version: '0.8.2',
    date: '2026-10-30',
    kind: 'patch',
    title: 'WebContainer stability',
    items: [
      'Fixed StrictMode double-boot of the WebContainer singleton.',
      'Improved error boundaries around stitched modules.',
      'Faster cold start by pre-warming the Vite template.',
    ],
  },
  {
    version: '0.8.0',
    date: '2026-10-02',
    kind: 'security',
    title: 'Hardened local secret storage',
    items: [
      'GitHub PATs and AI keys are never proxied.',
      'Added Content Security Policy and COOP/COEP headers.',
      'Added secret scanning and CodeQL to CI.',
    ],
  },
];

export interface TeamMember {
  name: string;
  role: string;
  bio: string;
  hue: number;
}

export const TEAM: TeamMember[] = [
  {
    name: 'Ava Sterling',
    role: 'Co-founder & CEO',
    bio: 'Previously platform at two developer-tools startups. Believes the best demo is the product.',
    hue: 258,
  },
  {
    name: 'Marcus Lee',
    role: 'Co-founder & CTO',
    bio: 'Compiler and runtime nerd. Built the first WebContainer stitching prototype in a weekend.',
    hue: 189,
  },
  {
    name: 'Sofia Ramos',
    role: 'Head of Design',
    bio: 'Design systems for humans. Author of the Obsidian token set.',
    hue: 142,
  },
  {
    name: 'Noah Patel',
    role: 'Head of Platform',
    bio: 'Ships self-hosted and enterprise infrastructure. Allergic to vendor lock-in.',
    hue: 32,
  },
];

export const VALUES = [
  {
    title: 'Open by default',
    description:
      'MIT licensed code, public roadmap, and an in-repo design system you can fork — not just read.',
  },
  {
    title: 'Local-first',
    description:
      'Your repos and keys stay in your browser. No hidden proxy, no surprise data collection.',
  },
  {
    title: 'Ship, don’t promise',
    description:
      'Every feature lands with a working demo. We would rather cut scope than ship a screenshot.',
  },
  {
    title: 'Enterprise is not an afterthought',
    description:
      'SSO, SCIM, audit logs, and self-hosting are core, not a paid add-on bolted on later.',
  },
];

export const CAREERS = [
  {
    title: 'Senior Frontend Engineer',
    team: 'Product',
    location: 'Remote (US/EU)',
    type: 'Full-time',
  },
  { title: 'Developer Advocate', team: 'Growth', location: 'Remote', type: 'Full-time' },
  {
    title: 'Platform Engineer',
    team: 'Infrastructure',
    location: 'Remote (US)',
    type: 'Full-time',
  },
  { title: 'Design Systems Engineer', team: 'Design', location: 'Remote', type: 'Contract' },
];

export interface BlogSection {
  heading?: string;
  paragraphs: string[];
}

export interface BlogPost {
  slug: string;
  title: string;
  excerpt: string;
  date: string;
  tag: string;
  readMinutes: number;
  content: BlogSection[];
}

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: 'stitching-repos-in-the-browser',
    title: 'Stitching repos in the browser with WebContainers',
    excerpt:
      'How RepoStitch boots Vite + React + Tailwind without a server, and the COOP/COEP details that make it work.',
    date: '2026-12-02',
    tag: 'Engineering',
    readMinutes: 6,
    content: [
      {
        paragraphs: [
          'Most “combine these repositories” tools run a build server. RepoStitch does not. The entire stitch — cloning file trees, adapting imports, running npm install, and starting Vite — happens inside the browser tab using WebContainers. That choice is why private repositories never leave your device and why the hosted product can stay a static bundle.',
          'This post walks through the boot sequence, the parts of Next.js that need shims, and the cross-origin isolation headers that make SharedArrayBuffer available.',
        ],
      },
      {
        heading: 'One container, booted once',
        paragraphs: [
          'WebContainer.boot() is expensive, so we treat it as a singleton. React StrictMode mounts effects twice in development; without a module-level promise, the second mount would try to boot a second container and fail. The service keeps a cached promise and every caller awaits the same instance.',
          'Once booted, we mount a minimal Vite + React + Tailwind project. Dependencies are installed through the container’s virtual filesystem, not through a server. The first install is the slowest step; later stitches reuse the container and feel close to instant.',
        ],
      },
      {
        heading: 'Adapting real-world imports',
        paragraphs: [
          'Stitched components come from repositories that assume a full framework. A component may import next/link, next/image, next/navigation, or an API route that does not exist in our sandbox. We rewrite those imports to small local shims: links become anchors, images become img tags, navigation becomes a history shim, and API calls go to mocked handlers that return deterministic data.',
          'Every stitched module is wrapped in an error boundary. If one repository assumes an environment we cannot provide, the rest of the canvas still renders and the failure is visible in the preview console instead of taking down the page.',
        ],
      },
      {
        heading: 'The headers you cannot skip',
        paragraphs: [
          'WebContainers need SharedArrayBuffer. Browsers expose it only when the page is cross-origin isolated, which requires Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Embedder-Policy: credentialless. We set both in Vite, nginx, Netlify, and Vercel configurations.',
          'If a blank preview ever confuses you, check the headers first. A missing COEP is almost always the cause, and the browser console will say SharedArrayBuffer is not defined.',
        ],
      },
    ],
  },
  {
    slug: 'from-tokens-to-product',
    title: 'From tokens to product: our open design system',
    excerpt:
      'Why we treat design tokens as the single source of truth and render a living style guide from them.',
    date: '2026-11-21',
    tag: 'Design',
    readMinutes: 5,
    content: [
      {
        paragraphs: [
          'A design system fails when the documentation and the product drift apart. We avoid that by making tokens the only place colors, spacing, radii, and type are defined, and by rendering the style guide from the same primitives the product uses.',
        ],
      },
      {
        heading: 'One source, three consumers',
        paragraphs: [
          'design-tokens.json is the canonical source. It is consumed by a typed tokens module for components, by Tailwind’s theme for utilities, and by the /design page for documentation. Adding a color means editing the token file and regenerating the two derived views — never hardcoding a hex value in a component.',
          'The duplication is deliberate. TypeScript gets literal types, Tailwind gets utilities, and the docs get a rendered swatch. A single generated artifact would save lines but lose the ergonomics that keep people using the system.',
        ],
      },
      {
        heading: 'Primitives, not screens',
        paragraphs: [
          'Buttons, inputs, dialogs, badges, chips, and layout primitives own their accessibility behavior. Dialog handles focus trapping, Escape, scroll lock, and focus restoration. Chip exposes aria-pressed and keyboard activation. Input wires labels, aria-invalid, and aria-describedby.',
          'Screens compose those primitives and add product logic. When a screen needs something new, the primitive gets the capability so every future screen inherits it.',
        ],
      },
      {
        heading: 'The style guide is a test',
        paragraphs: [
          'The /design route renders every token and every component state, including error, disabled, and focus states. It is the fastest way to spot a regression and the most honest documentation we can ship: if it looks wrong there, it looks wrong in the product.',
        ],
      },
    ],
  },
  {
    slug: 'enterprise-open-core',
    title: 'An open-core enterprise story that respects self-hosting',
    excerpt:
      'SSO, SCIM, audit logs, and air-gapped deployments — without a proprietary fork of the core.',
    date: '2026-11-09',
    tag: 'Company',
    readMinutes: 5,
    content: [
      {
        paragraphs: [
          'Open core has a bad reputation for a reason: companies take an open project, move the useful parts behind a paywall, and leave the community with a demo. We are trying to do the opposite. The canvas, runtime wrappers, design system, CLI, and templates are MIT and stay MIT.',
        ],
      },
      {
        heading: 'What we actually sell',
        paragraphs: [
          'Enterprise buys operations, not permission. That means SAML/OIDC single sign-on, SCIM provisioning, audit retention, a 99.95% SLA, a named success manager, and a hardened self-hosted image. The code that stitches repositories remains available to everyone.',
          'Self-hosting is a first-class path. The production artifact is a static bundle behind nginx; there is no phone-home requirement and no database to operate. An air-gapped team can run the same image and keep repository data inside its network.',
        ],
      },
      {
        heading: 'Identity without lock-in',
        paragraphs: [
          'SSO and SCIM are configured in the product and enforced at the organization boundary. Groups from the identity provider map to owner, admin, member, and viewer roles. API keys are scoped and revocable, and every security or billing change lands in an append-only audit log.',
          'The demo adapter in this repository stores state locally so the flows are clickable without a backend. A production deployment swaps those action bodies for a real API while keeping the component surface unchanged.',
        ],
      },
      {
        heading: 'The governance promise',
        paragraphs: [
          'Code that is MIT today stays MIT. We publish the roadmap, the RFC process, and the commercial boundary in the repository. If we ever want to change that, the change has to happen in public — which is exactly the point.',
        ],
      },
    ],
  },
];

export function getBlogPost(slug: string): BlogPost | undefined {
  return BLOG_POSTS.find((post) => post.slug === slug);
}
