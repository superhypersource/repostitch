# Roadmap

This is the public roadmap for the open core. Items are outcomes, not dates.
The hosted/enterprise operations track the same priorities with additional
support commitments.

Legend: ✅ shipped · 🚧 in progress · 🗓 planned · 💡 exploring

## Now

- ✅ **Open design system v1** — tokens, primitives, accessible dialogs, living
  style guide at `/design`.
- ✅ **Multi-repo studio** — paste repos, pick an aesthetic, boot a live preview.
- ✅ **Team & billing surfaces** — seats, roles, plan entitlements, invoices.
- ✅ **Enterprise identity** — SAML/OIDC SSO and SCIM configuration UI, audit log,
  scoped API keys.
- ✅ **Self-hosted deployment** — Dockerfile, Compose, nginx with COOP/COEP.
- ✅ **Open governance** — CONTRIBUTING, SECURITY, CODE_OF_CONDUCT, CI, CodeQL.

## Next

- 🚧 **Realtime collaboration** — presence, cursors, shared canvas editing.
- 🚧 **CLI 1.0** — deterministic `stitch` and `export` for CI pipelines.
- 🚧 **Kubernetes manifests** — Helm chart and hardened production defaults.
- 🚧 **Template marketplace** — community submissions with review and versions.
- 🗓 **Guided onboarding** — a first-stitch wizard for new users.
- 🗓 **Export targets** — Next.js and Astro scaffolds in addition to Vite.

## Later

- 💡 **Visual diff & merge** — compare stitches across branches and resolve.
- 💡 **On-prem AI gateway** — pluggable local models for air-gapped orgs.
- 💡 **SOC 2 Type II report** — complete the audit and publish availability.
- 💡 **Mobile review** — preview and approve stitches from a phone.
- 💡 **Plugin API** — third-party repo adapters and renderers.

## How priorities are set

1. Security and data-loss bugs first.
2. Blockers for self-hosted and enterprise adoption.
3. Accessibility and performance regressions.
4. Community-requested features with clear demand.
5. Everything else.

Open an issue with the problem and the outcome you want. We publish the
rationale when we accept, defer, or reject a request. See
[GOVERNANCE.md](./GOVERNANCE.md) for the RFC process.
