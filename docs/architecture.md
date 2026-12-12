# Architecture

RepoStitch is a fully client-side application. There is no required backend:
GitHub is read directly from the browser, the combined app runs in a
WebContainer, and state persists to `localStorage`.

## High-level flow

```text
Landing (/)
  └─ studio: repos + prompt + aesthetic
        ↓
Canvas (/workspace)
  ├─ React Flow nodes (per repo + master)
  ├─ Inspector (branch, components, mock data)
  └─ Live preview
        ↓
WebContainer (Vite + React + Tailwind)
        ↓
Preview URL · Export zip · Share link
```

## Modules

| Path                                 | Responsibility                                                                                                               |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `src/services/github.ts`             | Parse `owner/repo` and URLs; fetch metadata, branches, trees, component source; optional PAT.                                |
| `src/services/webcontainer.ts`       | Singleton `WebContainer.boot()`, mount the virtual Vite project, adapt Next.js imports, stream logs, expose the preview URL. |
| `src/services/productSynthesizer.ts` | Turn repos + prompt into a product blueprint.                                                                                |
| `src/services/generativeUiEngine.ts` | Render bespoke HTML surfaces from the blueprint.                                                                             |
| `src/services/designPresets.ts`      | Aesthetic presets (Framer Kinetic, Webflow Editorial, Obsidian, Dark-Ops, Tactile, Crisp SaaS).                              |
| `src/store/useStitchStore.ts`        | Single source of truth for the workspace.                                                                                    |
| `src/org/orgStore.ts`                | Org, members, roles, billing plan, SSO/SCIM, API keys, audit log.                                                            |
| `src/auth/authStore.ts`              | Local-first auth adapter (email hash + OAuth-shaped demo).                                                                   |
| `src/design-system/`                 | Tokens and accessible primitives.                                                                                            |
| `src/business/plans.ts`              | Plans, entitlements and limit checks.                                                                                        |

## State model

The workspace store owns:

- Linked repos and detected components.
- Canvas node positions and edges.
- Prompt, preset, and generated blueprint.
- Preview mode (`WebContainer Live` vs instant mock).
- Console logs, HMR latency, and boot status.

Auth and org state are separate persisted stores:

- `repostitch.auth.v1` — current user and local accounts.
- `repostitch.org.v1` — org, members, keys, projects, audit.

Both use Zustand `persist`. Replacing them with a real backend means swapping
the action bodies; the component API stays the same.

## WebContainer boot sequence

1. `WebContainer.boot()` once (StrictMode-safe singleton).
2. Mount a minimal Vite + React + Tailwind project.
3. Fetch selected component sources and adapt imports:
   - `next/link` → anchor wrapper
   - `next/image` → `<img>`
   - `next/navigation` → local shim
   - `/api/*` → mock handlers
4. Wrap each stitched module in an error boundary.
5. Run `npm install`, start `vite`, and wait for `server-ready`.
6. Stream logs to the preview console and expose the preview URL.

## Cross-origin isolation

WebContainers need `SharedArrayBuffer`, which browsers expose only under
cross-origin isolation:

```http
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: credentialless
```

These are set by the Vite dev/preview servers, `nginx.conf`, `netlify.toml` and
`vercel.json`. If you deploy behind another proxy, you must add them there too.

## Security and privacy

- GitHub PATs and AI keys are stored in `localStorage` and sent only to the
  provider (`api.github.com`, Gemini, OpenRouter).
- No repository contents are proxied through a RepoStitch server.
- Hosted deployments add an optional account layer; self-hosted deployments can
  be fully air-gapped.
- A CSP in the deployment configs restricts script, frame, worker and connect
  sources to the minimum needed by the runtime.

## Extension points

- **Repo adapters** — normalize another host (GitLab, Bitbucket) behind the same
  component interface.
- **Renderers** — render the blueprint to HTML, React, or a canvas.
- **Auth/org adapters** — replace the local stores with OIDC and a database.
- **Billing adapters** — map `PlanId` to Stripe (or another provider) products.
- **Export targets** — emit Next.js or Astro scaffolds in addition to Vite.

## Build and bundle

- Vite 6 + TypeScript 5.6.
- Heavy routes are lazy-loaded: workspace (React Flow + WebContainers), design
  system, app, marketing, docs, legal.
- The landing page ships the smallest initial bundle.
