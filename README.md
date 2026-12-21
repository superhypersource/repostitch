# RepoStitch

[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-8B5CF6?style=flat-square&logo=github)](https://superhypersource.github.io/repostitch/)
[![Vite](https://img.shields.io/badge/Vite-6.x-8B5CF6?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![React](https://img.shields.io/badge/React-18-06B6D4?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![WebContainers](https://img.shields.io/badge/WebContainers-Enabled-22C55E?style=flat-square)](https://webcontainers.io/)
[![License: MIT](https://img.shields.io/badge/License-MIT-A1A1AA?style=flat-square)](LICENSE)

**Stitch open-source GitHub repositories into one live, playable frontend in the browser—zero backend setup.**

RepoStitch lets frontend engineers, OSS maintainers, and AI builders paste any GitHub repository URLs, inspect detected `.tsx`/`.jsx` components, wire them onto an interactive node canvas, and run the combined Vite + React + Tailwind app directly inside the browser via [`@webcontainer/api`](https://webcontainers.io/).

**Canonical repository:** [`superhypersource/repostitch`](https://github.com/superhypersource/repostitch)  
**Live studio:** [superhypersource.github.io/repostitch](https://superhypersource.github.io/repostitch/)

<div align="center">
  <img src="./docs/stitch-studio-preview.png" alt="RepoStitch v2 — Obsidian Studio & Canvas Stitch Preview" width="900" />
</div>

---

## Architecture Overview

```
┌────────────────────┐     ┌──────────────────────────────┐     ┌──────────────────────────────┐
│  Landing Page (/)  │────▶│    3-Pane Workspace          │────▶│  WebContainer Live Sandbox   │
│  Multi-Repo Input  │     │  1. Repo Library Sidebar     │     │  - Vite + React + Tailwind   │
│  Template Remixes  │     │  2. @xyflow/react Canvas     │     │  - Raw GitHub .tsx Fetching  │
│  GitHub PAT Auth   │     │  3. Live Preview + Console   │     │  - Auto-Mocked Next & /api/* │
└────────────────────┘     └──────────────────────────────┘     └──────────────────────────────┘
```

### Key Modules

- **`src/services/github.ts`** — Parses `owner/repo` and GitHub URLs, fetches repository metadata, branches, recursive file trees (`src/components/*.tsx|jsx`), private repositories, and raw component source via the GitHub REST API with optional Bearer PAT authentication (`localStorage`).
- **`src/services/webcontainer.ts`** — Singleton `WebContainer.boot()` runtime (StrictMode-safe) that mounts a virtual Vite + React + Tailwind + Lucide-React project, adapts or sandboxes fetched components with `next/navigation`, `next/link`, `next/image`, and `/api/*` mocks, wraps every stitched module in an isolated `ComponentErrorBoundary`, streams `npm install` + `vite` logs, and serves the live `server-ready` preview URL.
- **`src/store/useStitchStore.ts`** — Zustand store synchronizing linked repos, component selections, React Flow node positions/edges, GitHub session state, preview modes (`WebContainer Live` vs `Instant Mock Preview`), and WebContainer console logs.
- **`src/components/workspace/`** — Custom `@xyflow/react` Repo Nodes, central `Stitched Frontend` master node, animated violet/cyan Bezier edges, draggable Repo Library sidebar, and split Live Preview pane.
- **`src/components/modals/`** — `InspectorModal` (branch switcher, component filter, props contract, Mock Data Mode), `ExportShareModal` (live share link, Open Graph launch card, standalone `.zip` export via `jszip`), and `ConnectGitHubModal` (PAT auth for private repos and 5,000 req/hr quota).

---

## Open Design System

The UI is built on a token-first, open design system:

- **Tokens** — `design-tokens.json` (canonical), `src/design-system/tokens.ts` (typed runtime), and `tailwind.config.js` (utilities).
- **Primitives** — `src/design-system/components/*` (`Button`, `Card`, `Chip`, `Input`, `Badge`, `Dialog`, layout + typography).
- **Public API** — import from `src/design-system`.
- **Living style guide** — open [`/design`](https://superhypersource.github.io/repostitch/design) (or `http://localhost:5173/design` locally) to inspect every token and component.
- **Stitch Design System** — synced with Google Stitch (`Obsidian DevTool Studio` / `repostitch_design_system.md`).
- **Documentation** — [`docs/design-system.md`](./docs/design-system.md).

The landing page and workspace consume the same primitives, so the visual language stays consistent and accessible (focus rings, ARIA roles, keyboard-operable chips, focus-trapped dialogs, reduced-motion support).

---

## Local Development

### Prerequisites

- **Node.js** `>= 20`
- **npm** `>= 10`

### Setup

```bash
# 1. Install dependencies
npm install

# 2. Start the development server (COOP/COEP headers pre-configured)
npm run dev
```

Open `http://localhost:5173` in a modern Chromium/Firefox browser.

### Building for Production

```bash
npm run build
npm run preview
```

### Cross-Origin Isolation Headers (WebContainers)

`@webcontainer/api` requires `SharedArrayBuffer`, which browsers enable only when both headers are present:

- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Embedder-Policy: credentialless`

They are configured in [`vite.config.ts`](./vite.config.ts) for local dev/preview, and in [`nginx.conf`](./nginx.conf), [`netlify.toml`](./netlify.toml) and [`vercel.json`](./vercel.json) for production.

---

## Connecting Private Repositories (Optional)

1. Click **Connect GitHub** in the Landing Page or Workspace navbar.
2. Paste a GitHub Personal Access Token (`repo` scope for private repositories, or fine-grained read-only Contents + Metadata).
3. Your token is stored locally in `localStorage` and sent only to `api.github.com` via `Authorization: Bearer <token>`, unlocking **My Private** repos and raising the API rate limit from `60/hr` to `5,000/hr`.

---

## Product surfaces

The app is a complete product, not just a landing page:

| Route                                         | Surface                                                        |
| --------------------------------------------- | -------------------------------------------------------------- |
| `/`                                           | Landing page with multi-repo studio and live preview           |
| `/workspace`                                  | Stitch canvas, inspector, live preview, export                 |
| `/templates`                                  | Template gallery with search, filters and remix                |
| `/pricing`                                    | Plan comparison, billing toggle, feature matrix                |
| `/enterprise`                                 | Enterprise capabilities, deployment, compliance                |
| `/docs` + `/docs/:slug`                       | Guides for getting started, self-hosting, API, CLI, enterprise |
| `/changelog`                                  | Release history                                                |
| `/about`, `/careers`, `/blog`, `/contact`     | Company surfaces (blog posts at `/blog/:slug`)                 |
| `/security`, `/status`, `/roadmap`            | Trust, reliability and direction                               |
| `/open-source`, `/contributing`, `/licensing` | Governance and licensing                                       |
| `/terms`, `/privacy`                          | Legal                                                          |
| `/login`, `/signup`                           | Email and OAuth-shaped demo auth                               |
| `/dashboard`                                  | Projects, KPIs, recent activity (protected)                    |
| `/settings`                                   | Account, team, billing, SSO/SCIM, audit, API keys (protected)  |
| `/design`                                     | Living design-system style guide                               |

## Business model (open core)

Plans are defined in [`src/business/plans.ts`](./src/business/plans.ts) and
enforced through entitlements:

| Plan           | Price            | Highlights                                         |
| -------------- | ---------------- | -------------------------------------------------- |
| **Free**       | $0               | 3 projects, 3 repos/stitch, 25 AI generations      |
| **Pro**        | $19/mo · $190/yr | Unlimited projects, 10 repos, private repos        |
| **Team**       | $39/mo · $390/yr | 25 seats, RBAC, audit logs, priority support       |
| **Enterprise** | Custom           | Unlimited seats, SSO/SCIM, self-hosted, 99.95% SLA |

Open-core boundary: the canvas, runtime wrappers, design system, CLI and
templates are MIT and stay MIT. Enterprise sells operations, support and SLAs.
See [`docs/enterprise.md`](./docs/enterprise.md) and
[`GOVERNANCE.md`](./GOVERNANCE.md).

## Open source

- [`LICENSE`](./LICENSE) — MIT
- [`CONTRIBUTING.md`](./CONTRIBUTING.md) — setup, standards, DCO, PR checklist
- [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md) — Contributor Covenant 2.1
- [`SECURITY.md`](./SECURITY.md) — disclosure policy and scope
- [`SUPPORT.md`](./SUPPORT.md) — where to get help
- [`GOVERNANCE.md`](./GOVERNANCE.md) — roles, RFCs, decision making
- [`ROADMAP.md`](./ROADMAP.md) — now / next / later
- [`CHANGELOG.md`](./CHANGELOG.md) — Keep a Changelog
- `.github/` — CI, CodeQL, Dependabot, issue and PR templates

## Documentation

| Doc                                                | Contents                                       |
| -------------------------------------------------- | ---------------------------------------------- |
| [`docs/design-system.md`](./docs/design-system.md) | Tokens, primitives, accessibility rules        |
| [`docs/architecture.md`](./docs/architecture.md)   | Modules, state, WebContainer boot, security    |
| [`docs/self-hosting.md`](./docs/self-hosting.md)   | Docker, Compose, Kubernetes, headers, upgrades |
| [`docs/enterprise.md`](./docs/enterprise.md)       | SSO, SCIM, RBAC, audit, security review        |
| [`docs/api.md`](./docs/api.md)                     | HTTP API reference                             |
| [`docs/cli.md`](./docs/cli.md)                     | CLI commands and CI usage                      |
| [`docs/faq.md`](./docs/faq.md)                     | Product, pricing, security and troubleshooting |

## Deployment

**Docker (self-hosted):**

```bash
docker compose up -d --build
# → http://localhost:8080
```

The image is a multi-stage build: Node 20 compiles the app, nginx serves the
static bundle with COOP/COEP, CSP, SPA fallback and immutable asset caching. The
Compose service runs read-only with dropped capabilities and a healthcheck.

**Managed hosts:** [`vercel.json`](./vercel.json) and [`netlify.toml`](./netlify.toml)
include SPA rewrites, security headers and asset caching.

## Testing & quality

```bash
npm run typecheck   # tsc -b
npm run test        # vitest run
npm run build       # typecheck + production build
npm run check       # typecheck + tests + build in one shot
npm run assets      # rasterize og/icon PNGs from public/*.svg
npm run licenses    # generate THIRD_PARTY_NOTICES.md
```

CI runs typecheck, 60 unit tests across 11 suites, the production build, a license-notice check,
and a container build on every push and pull request. CodeQL and dependency
review run alongside.

## Privacy & security

- GitHub tokens and AI keys stay in browser `localStorage` and are sent only to
  the chosen provider — never proxied through a RepoStitch server.
- Default deployment has no backend and no server-side repository storage.
- Hosted configs ship CSP, COOP/COEP, `X-Content-Type-Options`,
  `X-Frame-Options`, `Referrer-Policy` and `Permissions-Policy`.
- Report vulnerabilities to **security@repostitch.dev** (see
  [`SECURITY.md`](./SECURITY.md)).

## License

MIT License — Copyright (c) 2026 RepoStitch Contributors.
