# Governance

RepoStitch is open-core. The MIT-licensed core and the hosted/enterprise
operations share a codebase, and decisions about the core are made in public.

## Principles

1. **Open by default.** Roadmap, issues, RFCs, and design discussions live in
   the open. Private channels exist only for security and conduct reports.
2. **Consensus with a deadline.** We seek agreement, but a decision is never
   blocked indefinitely. If consensus fails, maintainers decide and publish the
   rationale.
3. **Small, reviewable changes.** Large changes start as an RFC; small changes
   start as a PR.
4. **Enterprise needs are input, not privilege.** Customer requirements inform
   priorities, but the core must remain useful to individuals and small teams.
5. **No rug pulls.** Code that is MIT today stays MIT. We will not relicense the
   core to a non-open license.

## Roles

| Role            | Responsibilities                                                        |
| --------------- | ----------------------------------------------------------------------- |
| **Contributor** | Opens issues/PRs, signs off commits, follows the Code of Conduct.       |
| **Reviewer**    | Reviews PRs in an area, triages issues, mentors contributors.           |
| **Maintainer**  | Merges PRs, cuts releases, owns a package or subsystem, sets direction. |
| **Admin**       | Manages infrastructure, billing, security advisories, and legal.        |

New reviewers are nominated by maintainers after sustained, high-quality
contributions. Reviewers become maintainers after demonstrating ownership of a
subsystem.

## Decision making

- **Routine changes** (bug fixes, docs, small features): lazy consensus on the
  PR. One maintainer approval plus green CI merges.
- **Substantial changes** (new subsystem, breaking API, pricing affecting the
  core): an RFC issue with problem, options, decision, and consequences. Open
  for at least 5 business days, then decided by maintainers.
- **Security fixes**: handled privately by admins and released as soon as a fix
  is validated. Details are published after users can update.

## Releases

- `main` is always releasable.
- We use semantic versioning for the core packages.
- A release requires: green CI, updated `CHANGELOG.md`, a signed tag, and a
  published container image.
- Breaking changes ship only in a major release and include a migration note.

## RFC process

1. Open an issue titled `RFC: <proposal>`.
2. Fill in: problem, constraints, options, recommendation, drawbacks, rollout.
3. Discuss for 5+ business days.
4. Maintainers mark it `accepted`, `rejected`, or `deferred`, with a rationale.
5. Implement behind the smallest sensible surface; update docs in the same PR.

## Conflict resolution

Technical disagreements are resolved by evidence: benchmarks, user research,
accessibility audits, or a time-boxed spike. Interpersonal conflicts follow the
[Code of Conduct](./CODE_OF_CONDUCT.md) process.

## Commercial boundary

The following are commercial and may live in a separate repository or service:

- Hosted billing and invoicing infrastructure.
- Managed SSO/SCIM operations and support SLAs.
- Enterprise support, onboarding, and custom contracts.

The following must remain in the open core:

- The stitch canvas, browser runtime wrappers, and export.
- The design system and tokens.
- Authentication/org primitives sufficient for self-hosting.
- CLI and template manifests.

## Amendments

Governance changes are proposed as RFCs and require approval from two-thirds of
maintainers. Changes are announced in the changelog.
