# Contributing to RepoStitch

Thanks for taking the time to contribute. This guide is intentionally short:
issue → branch → test → sign-off → PR.

By participating you agree to our [Code of Conduct](./CODE_OF_CONDUCT.md) and
to license your contribution under the MIT license via the
[Developer Certificate of Origin](https://developercertificate.org/).

## Ways to contribute

- **Bugs** — open an issue with reproduction steps and environment details.
- **Features** — open an issue first so we can agree on scope.
- **Docs** — fixes to `/docs`, the README, and inline JSDoc are always welcome.
- **Templates** — add a manifest under `src/business/content.ts` with real repos.
- **Accessibility** — keyboard, screen-reader, contrast, and reduced-motion checks.
- **Security** — never open a public issue; see [SECURITY.md](./SECURITY.md).

## Development setup

Requirements: Node.js >= 20 and npm >= 10.

```bash
git clone https://github.com/<your-fork>/repostitch.git
cd repostitch
npm install
npm run dev        # http://localhost:5173
```

Useful scripts:

| Command             | Purpose                                 |
| ------------------- | --------------------------------------- |
| `npm run dev`       | Start Vite with COOP/COEP headers       |
| `npm run build`     | Typecheck (`tsc -b`) + production build |
| `npm run preview`   | Serve the production build              |
| `npm run test`      | Run the unit tests                      |
| `npm run typecheck` | Typecheck only                          |

WebContainers require cross-origin isolation. The dev and preview servers set
`Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: credentialless`. If you run behind a proxy,
mirror the headers from [`nginx.conf`](./nginx.conf).

## Branching and commits

Use a descriptive branch prefix:

```text
feat/canvas-keyboard-nav
fix/dialog-focus-restore
docs/self-hosting-headers
chore/bump-vite
```

Write imperative commit messages in the conventional-commit style:

```text
feat(canvas): add keyboard branch switcher
fix(a11y): restore focus after dialog close
docs(self-host): clarify COOP/COEP headers
```

Sign every commit off:

```bash
git commit -s -m "feat(canvas): add keyboard branch switcher"
```

## Code standards

- **TypeScript** — no `any` unless justified in a comment. Keep `tsc -b` green.
- **Design system** — consume primitives from `src/design-system`; do not
  re-implement buttons, inputs, dialogs or badges ad hoc.
- **Tokens** — add colors/spacing to `design-tokens.json`, `tokens.ts`, and
  `tailwind.config.js` together. Never hardcode a new hex value in a component.
- **Accessibility** — every interactive control has an accessible name, visible
  focus, and keyboard behavior. Images that convey meaning need alt text.
- **Performance** — keep heavy routes lazy-loaded; avoid new dependencies when a
  small local utility will do.
- **Privacy** — never log tokens, keys, or repository contents. Secrets stay in
  localStorage and go only to the provider the user chose.

## Tests

Add tests for business logic (pricing, entitlements, validation) and for any
new pure utility. UI changes need a manual keyboard check and, where practical,
a component test.

```bash
npm run test
npm run build
```

## Pull request checklist

- [ ] Linked issue and a short problem statement.
- [ ] The change is focused; unrelated refactors are split out.
- [ ] `npm run build` and `npm run test` pass locally.
- [ ] UI changes include a screenshot or short recording.
- [ ] Accessibility checked: labels, focus order, contrast, reduced motion.
- [ ] Docs updated when behavior changes.
- [ ] No secrets, tokens, or build artifacts committed.
- [ ] Commits are signed off (`git commit -s`).

Maintainers review within two business days. If a PR goes quiet, comment and
we will re-queue it.

## Project structure

```text
src/
  auth/          client-side auth adapter
  business/      plans, entitlements, marketing/docs content
  components/    layout, marketing, workspace, modals, ui
  design-system/ tokens + accessible primitives
  org/           org, members, billing, SSO, audit, API keys
  pages/         landing, workspace, app, marketing, docs, legal
  services/      GitHub, WebContainers, synthesis, presets
  store/         Zustand workspace store
```

## Releasing

Maintainers cut releases from `main`:

1. Update `CHANGELOG.md` and `package.json` version.
2. Tag `vX.Y.Z` and push the tag.
3. CI builds, tests, and publishes the container image.
4. Announce in the changelog and on the repo.

Thanks for helping make RepoStitch better.
