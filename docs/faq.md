# FAQ

## Product

### Do I need a backend to use RepoStitch?

No backend is required for AI Stitch Design instant previews or static-site deployments.
For full Vite + React live previews in self-hosted or air-gapped networks, RepoStitch
defaults to the open-source `LocalServerRunner` backed by `server/app.mjs` with zero
external runtime dependencies. Static-only hosts can optionally enable the opt-in
WebContainer adapter (`VITE_ENABLE_WEBCONTAINER=true`).

### Which repositories work best?

React, Next.js, Vite and Tailwind component libraries give the richest results
because RepoStitch inspects `.tsx`/`.jsx` components. Any public GitHub repo can
be linked; unsupported code is sandboxed gracefully.

### Can I export what I build?

Yes. Export a standalone zip, share a live preview link, or reopen the project
on the canvas for more remixing.

### Does it work offline?

Yes. Self-hosted deployments running `server/app.mjs` use the open-source local Vite
runner backed by a pre-warmed local `node_modules` cache, so live previews boot and
render completely offline with zero outbound calls to public npm registries or
StackBlitz hosts. Browser-only WebContainer mode is an explicit opt-in and requires
network access to `*.webcontainer-api.io` and `*.stackblitz.io`.

### Which browsers are supported?

Chromium-based browsers and Firefox with cross-origin isolation enabled. Safari
has partial WebContainer support; check the status page.

## Pricing

### How does Free differ from Pro?

Free includes 3 projects, 3 repos per stitch, 25 AI generations/month and public
repos. Pro adds unlimited projects, 10 repos, 500 generations and private repos.
Team adds seats, RBAC, audit logs and priority support.

### Can I switch billing cycles?

Yes. Annual saves roughly two months. Changes are prorated on paid plans.

### Is there an open-source or education discount?

Public OSS maintainers and accredited students get Pro free. Email
**hello@repostitch.dev** with a link to your repo or institution.

### What happens when I hit a limit?

The app blocks the action and shows the exact plan limit with an upgrade path.
Nothing is deleted; you can upgrade or remove projects to continue.

## Security

### Where are my GitHub token and AI keys stored?

In browser `localStorage`. They are sent only to the provider you chose —
`api.github.com`, Gemini, or OpenRouter. Clearing site data removes them.

### Is my repository content sent anywhere?

Only to GitHub (to read it) and into your local WebContainer. RepoStitch does not
proxy repository contents.

### Do you support SSO and SCIM?

Enterprise supports SAML 2.0 and OIDC plus SCIM 2.0 provisioning. Configure both
in Settings → SSO & SCIM and optionally enforce SSO org-wide.

### How do I report a vulnerability?

Email **security@repostitch.dev**. Do not open a public issue. See
[SECURITY.md](../SECURITY.md).

## Enterprise

### Can we self-host?

Yes. Enterprise ships a containerized, air-gap-friendly build with Docker Compose
or Kubernetes. See [self-hosting.md](./self-hosting.md).

### What is the SLA?

Enterprise includes 99.95% uptime, priority support, and a named success manager.
Team includes 99.9% and priority support.

### Is the core license at risk?

No. The core is MIT and will stay MIT. Enterprise sells operations and support,
not permission to use the product. See [GOVERNANCE.md](../GOVERNANCE.md).

## Contributing

### How do I get started?

Read [CONTRIBUTING.md](../CONTRIBUTING.md), pick a `good first issue`, and sign
off your commits. Maintainers review within two business days.

### Do I need to sign a CLA?

No. We use the Developer Certificate of Origin (`git commit -s`).

### How are features prioritized?

Security and data-loss fixes first, then self-hosted/enterprise blockers,
accessibility and performance, then community requests. See
[ROADMAP.md](../ROADMAP.md).

## Troubleshooting

### The preview is blank.

Confirm COOP/COEP headers are present and that the page is cross-origin
isolated. Check the browser console for `SharedArrayBuffer` errors.

### Refreshing a route returns 404.

Add the SPA fallback (`try_files $uri $uri/ /index.html`) to your host. See
[self-hosting.md](./self-hosting.md).

### Live preview fails in a corporate or air-gapped network.

Use the default open-source `LocalServerRunner` served by `server/app.mjs` (`npm run server`
or the Docker image). It runs Vite locally from a pre-warmed `node_modules` cache and
proxies previews on the same origin with **zero outbound calls** to `*.webcontainer-api.io`
or `*.stackblitz.io`, and does not require COOP/COEP headers or `unsafe-eval`.

Only if you explicitly opt into browser-only WebContainer mode (`VITE_ENABLE_WEBCONTAINER=true`)
does the browser need COOP/COEP cross-origin isolation headers plus CSP and egress rules
allowing `*.webcontainer-api.io` and `*.stackblitz.io`.

### My AI key stopped working.

Check quota with the provider, then re-enter the key from the header menu. Keys
are stored locally and are never recoverable from a server.
