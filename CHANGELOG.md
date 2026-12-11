# Changelog

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Guided onboarding wizard for first-time stitchers (in progress).
- CLI `stitch` and `export` commands (in progress).

## [1.0.0] - 2026-12-10

### Added

- **Open design system** — canonical `design-tokens.json`, typed token module,
  Tailwind mapping, and accessible primitives (`Button`, `Card`, `Badge`,
  `Chip`, `Input`, `Dialog`, layout/typography).
- **Living style guide** at `/design` rendering every token and component state.
- **Redesigned landing page** with multi-repo studio, live preview, principles,
  how-it-works, templates, and CTA/footer.
- **Templates gallery** at `/templates` with category filters, search, and remix.
- **Auth surfaces** — login, signup, OAuth-shaped demo adapter, protected routes.
- **Dashboard** — KPIs, project grid, recent audit activity, create-project flow.
- **Settings** — account, team invites/roles/status, billing and plan changes,
  invoices, SSO & SCIM, audit log, and scoped API keys.
- **Marketing suite** — pricing, enterprise, docs (index + article), changelog,
  about, careers, blog, contact, security, status, roadmap, license,
  contributing, open source, terms, privacy, and a designed 404.
- **Self-hosted deployment** — multi-stage `Dockerfile`, `docker-compose.yml`,
  `nginx.conf` with COOP/COEP and SPA fallback, `netlify.toml`, updated
  `vercel.json`.
- **SEO & PWA assets** — `robots.txt`, `sitemap.xml`, `manifest.webmanifest`,
  1200×630 `og.png`, PNG app icons, favicon, Open Graph and Twitter meta, plus a
  reproducible `npm run assets` generator.
- **Open governance** — `LICENSE` (MIT), `CONTRIBUTING`, `CODE_OF_CONDUCT`,
  `SECURITY`, `SUPPORT`, `GOVERNANCE`, `ROADMAP`, `CODEOWNERS`, issue/PR
  templates, Dependabot, CI and CodeQL workflows.
- **Docs** — design system, architecture, self-hosting, enterprise, API, CLI,
  and FAQ.
- **Tests** - 60 unit tests covering plans and entitlements, marketing content,
  authentication, and the organization store (seats, keys, SSO/SCIM, audit).

### Changed

- Landing and workspace now share the same design primitives and tokens.
- Heavy routes are code-split; the landing bundle dropped from ~884 KB to
  ~483 KB.
- Replaced `overflow-x-hidden` with `overflow-x-clip` to fix the sticky header.
- Introduced a dependency-free `cn()` utility, removing `classcat`.

### Fixed

- Restored focus to the trigger when a dialog closes, and let inputs that use
  `autoFocus` keep focus instead of being overridden.
- React Flow canvas now fills its pane (previously measured 0 px tall on some
  layouts); the required attribution stays visible.
- SCIM enablement now reveals the bearer token once, matching the copy.

### Security

- GitHub tokens and AI keys remain in browser localStorage and are never proxied.
- Added COOP/COEP headers to dev, preview, nginx, Netlify, and Vercel configs.
- Added secret scanning, dependency review, and CodeQL to CI.

## [0.9.0] - 2026-11-18

### Added

- Shared team workspace with role-based access control.
- Audit log with 90-day retention on Team.
- Project duplication and archived projects.
- Billing plan switcher with monthly/annual cycles.

## [0.8.2] - 2026-10-30

### Fixed

- StrictMode double-boot of the WebContainer singleton.
- Error boundaries around stitched modules.
- Faster cold start by pre-warming the Vite template.

## [0.8.0] - 2026-10-02

### Added

- Local secret storage for GitHub PATs and AI provider keys.
- Content Security Policy and COOP/COEP headers.

### Security

- Secret scanning and CodeQL in CI.
- Dependency review on pull requests.

## [0.7.0] - 2026-09-15

### Added

- Multi-repo canvas with React Flow nodes and animated edges.
- Inspector modal with branch switching and component selection.
- Export/share modal with zip export and live preview links.

[Unreleased]: https://github.com/repostitch/repostitch/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/repostitch/repostitch/releases/tag/v1.0.0
[0.9.0]: https://github.com/repostitch/repostitch/releases/tag/v0.9.0
[0.8.2]: https://github.com/repostitch/repostitch/releases/tag/v0.8.2
[0.8.0]: https://github.com/repostitch/repostitch/releases/tag/v0.8.0
[0.7.0]: https://github.com/repostitch/repostitch/releases/tag/v0.7.0
