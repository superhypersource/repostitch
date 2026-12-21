# RepoStitch Design System

An open, token-first design system for the RepoStitch landing page and workspace.
Everything here is meant to be inspected, forked, and extended.

- **Shared design tokens (`@superhypersource/tokens`):**
  - `design/tokens/tokens.css` (canonical `--shs-*` CSS custom properties)
  - `design/tokens/repostitch.css` (RepoStitch accent overrides, `--color-*` aliases, and `--shadow-*` custom properties)
  - `design/tokens/tailwind.preset.js` (Tailwind preset with colors, spacing, radius, typography, `boxShadow`, and motion utilities)
- **Type-safe runtime mirror:** `src/design-system/tokens.ts`
- **Primitives:** `src/design-system/components/*`
- **Public API:** `src/design-system/index.ts`
- **Living style guide:** route `/design`
- **Tailwind config:** `tailwind.config.js` (loads `design/tokens/tailwind.preset.js`)

## Open design principles

1. **Tokens are the single source of truth.**
   Colors, spacing, radius, type, motion, shadow, z-index, and opacity are distributed via `@superhypersource/tokens` into `design/tokens/` and mirrored in `src/design-system/tokens.ts`.
   Components consume tokens via Tailwind classes and CSS custom properties — they never hard-code raw hex/RGBA literals or arbitrary pixel font sizes below 12px.
2. **Documented in the product.**
   `/design` renders every token and component from the same source files, so docs can't drift.
3. **Accessible by default.**
   Focus-visible rings, ARIA roles, `aria-pressed`/`aria-selected`, keyboard-operable chips, a focus-trapping dialog, and `prefers-reduced-motion` support ship in the primitives.
4. **Composable, not prescriptive.**
   Small primitives (`Button`, `Card`, `Chip`, `Input`, `Badge`, `Dialog`) combine into any layout.
5. **Transparent API.**
   Props are typed and commented; variants are enumerations, not stringly-typed config.

## Token pipeline

```
@superhypersource/tokens (.github/design/tokens.dtcg.json)
        │
        ├── ▶ design/tokens/tokens.css          (base --shs-* CSS custom properties)
        ├── ▶ design/tokens/repostitch.css      (RepoStitch accent overrides, aliases & --shadow-*)
        └── ▶ design/tokens/tailwind.preset.js  (Tailwind preset: colors, fontSize, boxShadow, motion)
                        │
                        ├── ▶ tailwind.config.js + src/index.css
                        └── ▶ src/design-system/tokens.ts (typed runtime mirror)
                                        │
                                        ▼
                              Components + pages
```

> `design/tokens/tokens.css`, `design/tokens/repostitch.css`, and `design/tokens/tailwind.preset.js`
> are synced from `@superhypersource/tokens`. Keep RepoStitch-specific additions (such as `--shadow-*`
> and `label-sm`) cleanly grouped and mirrored in `src/design-system/tokens.ts` so runtime consumers
> and Tailwind utilities stay aligned.

## Foundations

### Color

| Token | Value | Role |
| --- | --- | --- |
| `background` | `#09090B` | Deep obsidian ground |
| `surface` | `#18181B` | Dark slate cards |
| `surface-elevated` | `#202026` | Interactive/elevated slate |
| `surface-muted` | `#121215` | Inputs & muted areas |
| `primary` | `#8B5CF6` | Electric violet — primary actions |
| `secondary` | `#06B6D4` | Cyan — live state & secondary actions |
| `outline` | `#27272A` | Hairline borders |
| `outline-strong` | `#3F3F46` | Interactive borders |
| `success` / `warning` / `error` | `#22C55E` / `#F59E0B` / `#EF4444` | Status |

### Typography

- **Inter** — display, headline, title, body, label.
- **JetBrains Mono** — repo slugs, branches, star counts, metadata.
- Display sizes use tight negative tracking (`-1.5px` at 56px) for authority.
- Mobile display is 32px / 38px; desktop is 56px / 64px.
- **12px minimum floor:** UI labels bottom out at `text-label-sm` (`12px / 16px`) and monospace metadata bottoms out at `text-mono-sm` (`12px / 16px`). Avoid sub-12px pixel overrides (`text-[9px]`, `text-[10px]`, `text-[11px]`).

### Elevation & shadows

Semantic `boxShadow` utilities backed by `--shadow-*` custom properties in `design/tokens/repostitch.css`:

| Utility | CSS Variable | Usage |
| --- | --- | --- |
| `shadow-glow-primary` | `--shadow-glow-primary` | Primary CTA glow (`Button` primary) |
| `shadow-glow-accent` | `--shadow-glow-accent` | Live cyan indicator glow (`Badge` dot, `StatusDot`) |
| `shadow-card` | `--shadow-card` | Elevated card tint (`Card` elevated) |
| `shadow-card-hover` | `--shadow-card-hover` | Interactive card hover & active filter `Chip` glow |
| `shadow-dialog` | `--shadow-dialog` | Modal panels (`Dialog`) and preview frames (`Card` preview) |

### Spacing & shape

- 8px base unit (`4px` half-step for compact interiors).
- Radius: `6px` badges → `8px` buttons → `12px` input bars → `16px` preview frame → `9999px` pills.

### Motion

- `state-change` · 150ms · ease-out — hovers, chip removal, borders.
- `surface-enter` · 250ms · `cubic-bezier(0.2, 0, 0, 1)`.
- `surface-exit` · 150ms · `cubic-bezier(0.3, 0, 1, 1)`.
- All animation is disabled under `prefers-reduced-motion: reduce`.

## Components

| Component | File | Variants |
| --- | --- | --- |
| `Button` / `IconButton` | `components/Button.tsx` | primary, secondary, outline, ghost, danger · sm/md/lg |
| `Card` / `InteractiveCard` + slots | `components/Card.tsx` | elevated, interactive, action, preview, minimal · native button trigger with sibling slots |
| `Badge` / `StatusDot` | `components/Badge.tsx` | numeric, dot, soft, outline |
| `Chip` | `components/Chip.tsx` | repo, filter, action (removable, keyboard-operable) |
| `Input` / `InputBar` / `BareInput` | `components/Input.tsx` | labeled, hint, error, icons |
| `Dialog` / `DialogSection` | `components/Dialog.tsx` | focus trap, Escape, scroll lock |
| `Container` / `Section` / `SectionHeader` | `components/Layout.tsx` | layout rhythm |
| `Display` / `Headline` / `Title` / `Body` / `Mono` | `components/Layout.tsx` | semantic typography |

### Example

```tsx
import { Button, Card, CardHeader, CardTitle, Badge } from '../design-system';

<Card
  variant="action"
  header={
    <CardHeader>
      <CardTitle>AI Chat + Docs</CardTitle>
      <Badge variant="soft" tone="secondary">2 repos</Badge>
    </CardHeader>
  }
>
  <p className="text-body-md text-on-surface-muted">Streaming chat with MDX docs.</p>
  <Button variant="primary" size="sm">Remix</Button>
</Card>
```

## Accessibility checklist

- [x] Visible `focus-visible` rings on every interactive element.
- [x] Icon-only buttons require `aria-label`.
- [x] Filter chips expose `aria-pressed`; tabs expose `aria-selected`.
- [x] Dialog traps focus, restores focus on close, closes on Escape, locks scroll.
- [x] A skip link moves keyboard focus straight to `main#main-content`.
- [x] Each page exposes exactly one `<h1>` and a `<main>` landmark.
- [x] Form inputs are labeled and announce `aria-invalid` + `aria-describedby` on error.
- [x] Status indicators use `role="status"`.
- [x] Motion respects `prefers-reduced-motion`.

## Performance

- Routes are code-split: the landing page does not download the workspace bundle
  (`@xyflow/react` + `@webcontainer/api`).
- Initial JS is ~537 kB minified (~158 kB gzip) after vendor splitting; the workspace chunk loads on demand.
- Fonts are loaded from Google Fonts with `display=swap`.

## Extending the system

1. Update upstream `@superhypersource/tokens` (or add cleanly grouped RepoStitch tokens to `design/tokens/repostitch.css` and `design/tokens/tailwind.preset.js`).
2. Mirror the token in `src/design-system/tokens.ts`.
3. Build the primitive in `src/design-system/components/` using semantic Tailwind utilities (`shadow-*`, `duration-state-change`, `text-label-sm`, `text-mono-sm`).
4. Export it from `src/design-system/index.ts`.
5. Add it to the `/design` style guide so it is documented.
