---

name: "RepoStitch Obsidian"
description: "A dark-mode developer tool design system built on deep obsidian surfaces, crisp 1px zinc borders, electric violet and cyan accents, and geometric-plus-monospace typography."
---

## Overview

RepoStitch is an open-source developer tool that stitches multiple GitHub repositories into one live, playable frontend in the browser with zero backend setup. The interface speaks to frontend engineers, open-source maintainers, and AI builders who value speed, precision, and technical clarity.

The aesthetic combines **Minimalism** with **High-Contrast Technical Precision**: deep obsidian canvases (`#09090B`) textured with a subtle dot grid, translucent dark slate cards (`#18181B`) framed by crisp 1px borders (`#27272A`), and focused electric violet (`#8B5CF6`) and cyan (`#06B6D4`) accents that highlight active node connections and primary actions without visual noise.

## Colors

RepoStitch is a dark-first interface. Surface elevation steps outward from deep obsidian (`#09090B`) to translucent dark slate (`#18181B`) and elevated slate (`#202026`), separated by hairline 1px borders (`#27272A`). Brand accents—electric violet (`#8B5CF6`) and cyan (`#06B6D4`)—are preserved verbatim for primary CTAs, node connectors, and interactive focus states.

- **Primary (`#8B5CF6`):** Electric violet for primary actions, active repo chips, and primary node connection paths.
- **Secondary (`#06B6D4`):** Cyan glow accent for live preview indicators, secondary node edges, and status highlights.
- **Surfaces (`#09090B` / `#18181B`):** Deep obsidian ground and dark slate cards that keep long coding and remixing sessions comfortable.

```yaml
colors:
  background: "#09090B"
  on-background: "#FAFAFA"
  surface: "#18181B"
  on-surface: "#F4F4F5"
  surface-elevated: "#202026"
  on-surface-elevated: "#FAFAFA"
  surface-muted: "#121215"
  on-surface-muted: "#A1A1AA"
  primary: "#8B5CF6"
  on-primary: "#09090B"
  primary-soft: "#23005C"
  on-primary-soft: "#E9DDFF"
  secondary: "#06B6D4"
  on-secondary: "#09090B"
  secondary-soft: "#003640"
  on-secondary-soft: "#ACEDFF"
  electric-violet: "#8B5CF6"
  cyan-glow: "#06B6D4"
  outline: "#27272A"
  outline-strong: "#3F3F46"
  success: "#22C55E"
  on-success: "#09090B"
  warning: "#F59E0B"
  on-warning: "#09090B"
  error: "#EF4444"
  on-error: "#1C1C1C"
```

## Typography

Typography pairs **Inter** for UI headlines, navigation, and body copy with **JetBrains Mono** for repository slugs, branch badges, star counts, and technical metadata. Display and headline levels use tight negative tracking for authority; monospace labels stay crisp with tabular numerals.

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 56px
    fontWeight: 700
    lineHeight: 64px
    letterSpacing: -1.5px
  display-lg-mobile:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.75px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.75px
  headline-lg-mobile:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-md:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.4px
  title-md:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.2px
  body-lg:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 400
    lineHeight: 28px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: -0.1px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

The landing page uses a **Fixed-Max-Width Grid** (`1200px` max container) on desktop and a single-column **Fluid Grid** on mobile, centered over a full-bleed obsidian dot-grid canvas. Spacing follows an `8px` base unit (`4px` half-step for compact chip and badge interiors) so cards, inputs, and section rhythms align cleanly.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 64px
  page-margin: 24px
```

## Elevation & Depth

Depth is achieved through **Low-Contrast Outlines** and **Tonal Surface Layering** rather than heavy drop shadows. Cards sit on `#18181B` with a crisp `1px` `#27272A` border over the `#09090B` dot-grid ground. Interactive hero elements—such as the multi-repo input bar and primary CTA—use subtle, diffused radial glow halos in electric violet (`#8B5CF6`) and cyan (`#06B6D4`) to draw focus without washing out text legibility.

## Shapes

Corners are crisp and technical: `8px` for buttons and repo chips, `12px` for input bars and compact template cards, and `16px` for the framed node-canvas preview window. Pill radii (`9999px`) are reserved for status badges and star counts.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Interactions feel immediate and mechanical. Button hovers, chip removals, and border highlights resolve within `150ms` using `ease-out`, while canvas preview transitions settle smoothly over `250ms`. Animations are restricted to `transform`, `opacity`, and color properties, honoring `prefers-reduced-motion`.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 250ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Direct, technical, and confident—written by engineers for engineers. Avoid marketing fluff ("revolutionize", "seamlessly", "unlock").
- **Capitalisation:** Title case for primary headlines and CTA buttons (`Launch Canvas`, `Connect GitHub`, `Explore Remixes`); sentence case for subheadlines and descriptions.
- **Terminology:** Always say "stitch" or "remix" for combined repositories, "canvas" for the visual node workspace, and `owner/repo` slugs in monospace for repository references.
- **Button and action labels:** Action-oriented verb phrases (`Launch Canvas →`, `Connect GitHub`, `Remix`).
- **Numbers & badges:** Tabular numerals for star counts (`4.2k`) and repo metrics.

## Components

Component primitives live in `src/design-system/components/` and are re-exported
from the public barrel `src/design-system/index.ts`. Every primitive is also
rendered live in the `/design` style guide (see `docs/design-system.md` for full
usage and accessibility details):

- **Badge / StatusDot** → `src/design-system/components/Badge.tsx` — `numeric`, `dot`, `soft`, `outline`
- **Button / IconButton** → `src/design-system/components/Button.tsx` — `primary`, `secondary`, `outline`, `ghost`, `danger` · `sm`/`md`/`lg`
- **Card** (`Card`, `CardHeader`, `CardTitle`, `CardSubtitle`, `CardDescription`, `CardFooter`) → `src/design-system/components/Card.tsx` — `elevated`, `interactive`, `action`, `preview`, `minimal`
- **Chip** → `src/design-system/components/Chip.tsx` — `repo`, `filter` (`aria-pressed`), `action`
- **Input / InputBar / BareInput** → `src/design-system/components/Input.tsx` — labeled inputs, hint/error states, compound repo bar
- **Dialog / DialogSection** → `src/design-system/components/Dialog.tsx` — WAI-ARIA `role="dialog"`, focus trap, Escape-to-close, scroll lock
- **Layout & Typography** (`Container`, `Section`, `SectionHeader`, `Display`, `Headline`, `Title`, `Body`, `Mono`) → `src/design-system/components/Layout.tsx`
