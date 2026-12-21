# AGENTS.md — Agent & Contributor Guide for `superhypersource/repostitch`

**Organization:** [`superhypersource`](https://github.com/superhypersource)  
**Project:** `repostitch` — Built in public & Co-architected with Gemini.

Welcome, coding agents and human contributors. Keep changes crisp, typed under strict TypeScript, and free of secrets or personal machine paths.

## Architecture Map

- `src/pages/` — Application routes (`LandingPage`, `WorkspacePage`, `DashboardPage`, `SettingsPage`, `TemplatesPage`, `PricingPage`, `DocsPage`, `DesignSystemPage`, auth/marketing/legal routes).
- `src/components/workspace/` — Interactive `@xyflow/react` stitch canvas (`StitchCanvas`, `RepoNode`, `MasterNode`, `GlowingEdge`), `RepoLibrarySidebar`, and `LivePreviewPane`.
- `src/components/modals/` — `InspectorModal`, `ImportSheetModal`, `ProductBriefModal`, `ConnectGitHubModal`, `GeminiKeyModal`, and `ExportShareModal`.
- `src/services/` — Client-side intelligence & runtime engines:
  - `github.ts` & `stackAnalyzer.ts` — Polyglot stack detection, license classification, and raw component fetching.
  - `slashGraphDossier.ts` — Dense architecture dossiers (`routes`, `schemas`, `envVars`, and 4-Zone Architecture).
  - `llmProvider.ts` — Multi-provider browser LLM bridge (Google Gemini fallback cascade + OpenRouter Nemotron presets).
  - `productSynthesizer.ts` & `generativeUiEngine.ts` — Blueprint invention, Tom/Jerry retake audit, Framer/Webflow presets (`designPresets.ts`), and 5-surface HTML synthesis.
  - `webcontainer.ts` — StrictMode-safe `@webcontainer/api` runtime and Vite/Tailwind/Next-mocked bundler.
  - `shareState.ts` & `sheetImporter.ts` — Zero-DB `localStorage` persistence, `#s=` URL snapshot state, and Google Sheet/CSV/URL extraction.
- `src/store/useStitchStore.ts` — Unified Zustand workspace store.
- `src/design-system/` — Canonical Open Design tokens (`design-tokens.json`, `tokens.ts`) and UI primitives.
- `bin/repostitch.mjs` & `server/` — CLI entrypoint and optional self-hosted backend (`app.mjs`, `db.mjs`).

## Engineering Invariants

1. **Strict TypeScript:** `tsconfig.app.json` enforces `strict`, `noUnusedLocals`, and `noUnusedParameters`. Always pass `npm run typecheck`.
2. **Cross-Origin Isolation (WebContainers):** Preserve `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless` headers in `vite.config.ts`, `vercel.json`, `netlify.toml`, and `nginx.conf`.
3. **Browser-First Privacy & Zero Secrets:** GitHub PATs and LLM keys stay exclusively in browser `localStorage` on the user's device. Never commit `.env` files, API tokens, credentials, or personal machine paths.
4. **In-Iframe Styling Reliability:** Always keep `generativeUiEngine.ts` self-contained with `injectGuaranteedBaseStyles` so iframe previews never render unstyled if external CDNs are blocked.
5. **Run Strict Verification Before Pushing:** Check typecheck, tests, build, and secret scan cleanly.

## Verification Commands

Activate the versioned pre-commit hook once per clone:

```bash
git config core.hooksPath .githooks
# or: npm run hooks:install
```

Run the exact checks enforced by CI before pushing:

```bash
npm run lint                # biome lint .
npm run format:check        # biome format .
npm run format              # biome format --write .
npm run secret-check        # repository secret scan
npm run secret-check:staged # staged diff secret scan
npm run typecheck           # tsc -b
npm run test                # vitest run
npm run build               # tsc -b && vite build && verify:bundle
npm run check               # typecheck + test + build
npm run licenses            # regenerate THIRD_PARTY_NOTICES.md
```
