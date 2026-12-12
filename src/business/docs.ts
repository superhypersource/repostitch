export interface DocSection {
  heading: string;
  body?: string;
  bullets?: string[];
  code?: { lang: string; content: string };
  note?: string;
}

export interface Doc {
  slug: string;
  title: string;
  description: string;
  category: 'Start' | 'Product' | 'Self-host' | 'Platform';
  readMinutes: number;
  updated: string;
  sections: DocSection[];
}

export const DOCS: Doc[] = [
  {
    slug: 'getting-started',
    title: 'Getting started',
    description: 'Stitch your first multi-repo frontend in under five minutes.',
    category: 'Start',
    readMinutes: 4,
    updated: '2026-12-10',
    sections: [
      {
        heading: '1. Open the studio',
        body: 'From the landing page, paste one or more `github.com/owner/repo` URLs into the studio bar, or pick a starter prompt. You can also import a list of repos from a spreadsheet.',
        bullets: [
          'Paste a repo and press Enter to add a chip.',
          'Pick a visual aesthetic (Framer Kinetic, Webflow Editorial, Obsidian, Dark-Ops, Tactile, Crisp SaaS).',
          'Click “Generate & preview” to open the canvas with a live preview.',
        ],
      },
      {
        heading: '2. Inspect and wire components',
        body: 'On the canvas, each repository becomes a node. Open a node to inspect detected `.tsx`/`.jsx` components, switch branches, and toggle which components are stitched into the master app.',
        code: {
          lang: 'bash',
          content:
            '# A typical stitch links React component libraries\ngithub.com/shadcn/ui\ngithub.com/vercel/ai-chatbot\ngithub.com/tldraw/tldraw',
        },
      },
      {
        heading: '3. Run, export, share',
        body: 'Click “Run Stitch” to boot the combined Vite + React + Tailwind app inside a WebContainer. When it is ready you can share a live link or export a standalone zip.',
        note: 'WebContainers require a Chromium-based or Firefox browser with cross-origin isolation (COOP/COEP). The dev server and self-hosted nginx config set these headers for you.',
      },
    ],
  },
  {
    slug: 'architecture',
    title: 'Architecture',
    description: 'How repositories, the canvas, and the browser runtime fit together.',
    category: 'Product',
    readMinutes: 6,
    updated: '2026-12-10',
    sections: [
      {
        heading: 'High-level flow',
        body: 'RepoStitch is a fully client-side application. GitHub’s REST API provides repository metadata and component source; `@webcontainer/api` provides the runtime; Zustand coordinates state; React Flow renders the canvas.',
        code: {
          lang: 'text',
          content:
            'Landing → Studio (repos + prompt) → Canvas (React Flow)\n                                   ↓\n                         WebContainer (Vite + React + Tailwind)\n                                   ↓\n                         Live preview + export',
        },
      },
      {
        heading: 'Key modules',
        bullets: [
          '`src/services/github.ts` — parses slugs, fetches trees, components, branches, private repos.',
          '`src/services/webcontainer.ts` — boots the sandbox, mounts the virtual Vite project, streams logs.',
          '`src/services/productSynthesizer.ts` — turns repos into a product blueprint.',
          '`src/services/generativeUiEngine.ts` — renders bespoke HTML surfaces from the blueprint.',
          '`src/store/useStitchStore.ts` — single source of truth for the workspace.',
        ],
      },
      {
        heading: 'Design system',
        body: 'The UI is built on an open, token-first design system. Tokens live in `design-tokens.json`, are mirrored in `src/design-system/tokens.ts` and `tailwind.config.js`, and documented live at `/design`.',
      },
      {
        heading: 'Data & privacy',
        body: 'There is no RepoStitch backend in the default deployment. GitHub tokens and AI keys are stored in localStorage and sent only to the respective providers.',
      },
    ],
  },
  {
    slug: 'self-hosting',
    title: 'Self-hosting',
    description: 'Run RepoStitch on your own infrastructure with Docker or Kubernetes.',
    category: 'Self-host',
    readMinutes: 5,
    updated: '2026-12-10',
    sections: [
      {
        heading: 'Requirements',
        bullets: [
          'Docker 24+ and Docker Compose v2 (or a Kubernetes cluster).',
          'A host with HTTPS termination (nginx, Caddy, or a load balancer).',
          'Cross-origin isolation headers enabled at the edge.',
        ],
      },
      {
        heading: 'Docker Compose',
        code: {
          lang: 'bash',
          content:
            'git clone https://github.com/your-org/repostitch.git\ncd repostitch\ndocker compose up -d --build\n# → http://localhost:8080',
        },
      },
      {
        heading: 'Required headers',
        body: 'WebContainers need SharedArrayBuffer, which browsers expose only under cross-origin isolation. The bundled nginx config sets both headers.',
        code: {
          lang: 'nginx',
          content:
            'add_header Cross-Origin-Opener-Policy same-origin always;\nadd_header Cross-Origin-Embedder-Policy require-corp always;',
        },
      },
      {
        heading: 'Air-gapped deployments',
        body: 'The container serves a static build and makes no outbound calls at rest. GitHub and AI providers are contacted directly from the user’s browser, so air-gapped installs can disable them via feature flags.',
        note: 'See `docs/self-hosting.md` for a full reference, including Kubernetes manifests and a hardened nginx config.',
      },
    ],
  },
  {
    slug: 'api',
    title: 'API reference',
    description: 'Automate projects and stitches with the RepoStitch HTTP API.',
    category: 'Platform',
    readMinutes: 5,
    updated: '2026-12-10',
    sections: [
      {
        heading: 'Authentication',
        body: 'Create an API key in Settings → API keys. Send it as a bearer token. Keys are scoped to projects, stitching, and org resources.',
        code: {
          lang: 'bash',
          content:
            'curl https://api.repostitch.dev/v1/projects \\\n  -H "Authorization: Bearer $REPOSTITCH_TOKEN"',
        },
      },
      {
        heading: 'Create a project',
        code: {
          lang: 'bash',
          content:
            'curl -X POST https://api.repostitch.dev/v1/projects \\\n  -H "Authorization: Bearer $REPOSTITCH_TOKEN" \\\n  -H "Content-Type: application/json" \\\n  -d \'{"name":"AI Agent Studio","repos":["shadcn/ui","open-webui"]}\'',
        },
      },
      {
        heading: 'Endpoints',
        bullets: [
          '`GET /v1/projects` — list projects.',
          '`POST /v1/projects` — create a project from repos.',
          '`POST /v1/projects/:id/stitch` — queue a stitch and return a build id.',
          '`GET /v1/projects/:id` — project, stitch status, and preview URL.',
          '`GET /v1/audit` — audit log (Team and Enterprise).',
        ],
      },
      {
        heading: 'Rate limits',
        body: 'Keys are limited to 120 requests/minute by default. Enterprise keys can be raised per contract.',
      },
    ],
  },
  {
    slug: 'cli',
    title: 'CLI',
    description: 'Stitch and export from your terminal or CI pipeline.',
    category: 'Platform',
    readMinutes: 3,
    updated: '2026-12-10',
    sections: [
      {
        heading: 'Install',
        code: { lang: 'bash', content: 'npm install -g @repostitch/cli\nrepostitch login' },
      },
      {
        heading: 'Stitch a project',
        code: {
          lang: 'bash',
          content:
            'repostitch stitch \\\n  --repo shadcn/ui \\\n  --repo open-webui \\\n  --preset framer \\\n  --out ./my-app',
        },
      },
      {
        heading: 'CI usage',
        body: 'Use `repostitch export --project <id> --output out/` to produce a deterministic zip in CI. The CLI reads `REPOSTITCH_TOKEN` from the environment.',
        note: 'The CLI is open source and mirrors the HTTP API. See the repository’s `packages/cli` folder.',
      },
    ],
  },
  {
    slug: 'enterprise',
    title: 'Enterprise',
    description: 'SSO, SCIM, audit logs, RBAC, and self-hosted operations.',
    category: 'Self-host',
    readMinutes: 4,
    updated: '2026-12-10',
    sections: [
      {
        heading: 'Single sign-on',
        body: 'Enterprise supports SAML 2.0 and OIDC. Configure it in Settings → SSO & SCIM, then optionally enforce SSO org-wide so password login is disabled for members.',
        bullets: [
          'SAML 2.0 via Okta, Entra ID, Google Workspace, or any IdP.',
          'OIDC via your identity provider’s discovery URL.',
          'Domain-based routing and enforced SSO.',
        ],
      },
      {
        heading: 'Provisioning (SCIM 2.0)',
        body: 'Enable SCIM to sync users and groups from your IdP. Deactivating a user in the IdP suspends their RepoStitch session immediately.',
      },
      {
        heading: 'Audit & RBAC',
        body: 'Owners and admins can review an immutable audit log of membership, billing, security, and project events. Four roles are available: owner, admin, member, viewer.',
      },
      {
        heading: 'SLA & support',
        body: 'Enterprise includes a 99.95% uptime SLA, priority support, a named success manager, and security review support.',
      },
    ],
  },
  {
    slug: 'faq',
    title: 'FAQ',
    description: 'Product, pricing, security, and troubleshooting answers.',
    category: 'Start',
    readMinutes: 5,
    updated: '2026-12-10',
    sections: [
      {
        heading: 'Do I need a backend?',
        body: 'No. Stitching runs entirely in your browser with WebContainers. GitHub is read directly from the browser and the combined app runs locally, so there is no RepoStitch server in the loop.',
      },
      {
        heading: 'Which repositories work best?',
        body: 'React, Next.js, Vite, and Tailwind component libraries give the richest results because RepoStitch inspects `.tsx`/`.jsx` components. Any public GitHub repo can be linked; unsupported code is sandboxed gracefully.',
      },
      {
        heading: 'Can I export what I build?',
        body: 'Yes. Export a standalone zip, share a live preview link, or reopen the project on the canvas for more remixing.',
      },
      {
        heading: 'Where are my GitHub token and AI keys stored?',
        body: 'In browser `localStorage`. They are sent only to the provider you chose — `api.github.com`, Gemini, or OpenRouter. Clearing site data removes them and they are never proxied through a RepoStitch server.',
        note: 'Never commit keys or paste them into a shared machine. Rotate immediately if a token leaks.',
      },
      {
        heading: 'What happens when I hit a plan limit?',
        body: 'The action is blocked with the exact limit and an upgrade path. Nothing is deleted; upgrade or remove projects to continue.',
      },
      {
        heading: 'Do you support SSO and SCIM?',
        body: 'Enterprise supports SAML 2.0 and OIDC plus SCIM 2.0 provisioning. Configure both in Settings → SSO & SCIM and optionally enforce SSO org-wide.',
      },
      {
        heading: 'The preview is blank or refreshing 404s',
        body: 'A blank preview almost always means the COOP/COEP headers are missing, so the page is not cross-origin isolated. A 404 on refresh means the SPA fallback is missing. Both are covered in the self-hosting guide.',
      },
      {
        heading: 'How do I report a vulnerability?',
        body: 'Email security@repostitch.dev. Do not open a public issue. See SECURITY.md for scope and our disclosure window.',
      },
    ],
  },
];

export const DOC_CATEGORIES: Array<Doc['category']> = ['Start', 'Product', 'Self-host', 'Platform'];

export function getDoc(slug: string): Doc | undefined {
  return DOCS.find((d) => d.slug === slug);
}

export const DOCS_BY_CATEGORY = DOC_CATEGORIES.map((category) => ({
  category,
  docs: DOCS.filter((d) => d.category === category),
}));
