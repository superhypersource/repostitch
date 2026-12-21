# Security Policy

RepoStitch is browser-native: repositories, GitHub tokens, and AI provider keys
stay in the user's browser. That shapes our threat model, but it does not make
the project exempt from security review.

## Supported versions

| Version | Supported              |
| ------- | ---------------------- |
| `1.x`   | ✅ Active              |
| `0.x`   | ⚠️ Security fixes only |

Self-hosted operators are responsible for patching their own deployments. We
publish container images and a changelog for every release.

## Reporting a vulnerability

**Do not open a public issue.** Email **security@repostitch.dev** with:

- A description of the issue and its impact.
- Reproduction steps or a proof of concept.
- Affected version, deployment (hosted or self-hosted), and browser.
- Any suggested mitigation.

We acknowledge within **48 hours** and aim to ship a fix within **7 days** for
critical issues, and **30 days** for lower-severity issues.

## What to expect

1. We confirm receipt and open a private advisory.
2. We investigate and keep you updated on a reasonable cadence.
3. We ship a fix, credit you in the changelog (unless you prefer otherwise), and
   publish an advisory.

## Safe harbor

We will not pursue legal action for good-faith research that:

- Stays within your own account and data.
- Avoids privacy violations, data destruction, and service disruption.
- Does not use automated scanners against shared infrastructure.
- Gives us a reasonable window before public disclosure.

## Scope

In scope:

- The web app, stitch canvas, and browser runtime wrappers.
- Authentication, organization, billing, and audit surfaces.
- API keys, entitlement checks, and permission boundaries.
- Hosted service headers, CSP, and cross-origin isolation.
- Container images and deployment configuration.

Out of scope:

- Vulnerabilities in third-party providers (GitHub, AI vendors) — report them
  upstream.
- Findings that require a compromised device or browser extension.
- Social engineering, physical attacks, or denial-of-service via volumetric
  traffic.
- Missing security headers on self-hosted deployments you control.
- Reports generated solely by automated tools without a demonstrated impact.

## Hardening checklist (self-hosters)

- Serve over HTTPS and terminate TLS at a trusted proxy.
- Keep the COOP/COEP headers from `nginx.conf`.
- Set a strict Content-Security-Policy for your deployment.
- Rotate API keys and SSO/SCIM secrets on a schedule.
- Restrict egress if you run air-gapped; the static app needs no backend.
- Enable dependency and image scanning in your own pipeline.

## Contact

- Security: security@repostitch.dev
- Conduct: conduct@repostitch.dev
- General: hello@repostitch.dev
