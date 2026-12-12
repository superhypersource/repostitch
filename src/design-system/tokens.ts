/**
 * RepoStitch Design Tokens
 * Single source of truth for all design decisions.
 * Generated from design-tokens.json - do not edit directly.
 */

export interface DesignToken<T> {
  value: T;
  type: string;
  description?: string;
}

export interface ColorToken extends DesignToken<string> {
  type: 'color';
}

export interface DimensionToken extends DesignToken<string> {
  type: 'dimension';
}

export interface FontFamilyToken extends DesignToken<string[]> {
  type: 'fontFamily';
}

export interface FontSizeToken extends DesignToken<string> {
  type: 'fontSize';
  lineHeight: string;
  letterSpacing: string;
  fontWeight: string;
}

export interface ShadowToken extends DesignToken<string> {
  type: 'shadow';
}

export interface MotionToken extends DesignToken<{
  duration: string;
  delay: string;
  timingFunction: string;
}> {
  type: 'motion';
}

export interface NumberToken extends DesignToken<number> {
  type: 'number';
}

export interface BreakpointToken extends DesignToken<string> {
  type: 'dimension';
}

// Color tokens (Dark default; Light theme defined via CSS custom properties in tokens.css)
export const colors = {
  background: { value: '#000000', type: 'color' as const, description: 'Dark canvas ground (Light: #FFFFFF)' },
  onBackground: { value: '#FFFFFF', type: 'color' as const, description: 'Primary headline & ink on background (Light: #000000)' },
  surface: { value: '#0F1511', type: 'color' as const, description: 'Raised dark surface / footer band (Light: #F9FBF9)' },
  onSurface: { value: '#F0F6FC', type: 'color' as const, description: 'Body copy on surface (Light: #1F2328)' },
  surfaceElevated: { value: '#1F1F1F', type: 'color' as const, description: 'Secondary control fill (Light: #F0F0F0)' },
  onSurfaceElevated: { value: '#FFFFFF', type: 'color' as const, description: 'Text on secondary control fill (Light: #000000)' },
  surfaceMuted: { value: '#0F1511', type: 'color' as const, description: 'Graph-paper band surface (Light: #F2F5F3)' },
  onSurfaceMuted: { value: '#A4AEA6', type: 'color' as const, description: 'Muted grey-green copy (Light: #58635B)' },
  primary: { value: '#08872B', type: 'color' as const, description: 'GitHub Green for primary CTAs and key stats' },
  onPrimary: { value: '#FFFFFF', type: 'color' as const, description: 'High-contrast white ink on GitHub Green' },
  primarySoft: { value: '#0D3024', type: 'color' as const, description: 'Dark green wash for active states (Light: #EBF9F4)' },
  onPrimarySoft: { value: '#5FED83', type: 'color' as const, description: 'Bright green text on primary wash (Light: #0D6731)' },
  secondary: { value: '#5FED83', type: 'color' as const, description: 'Bright Green for dark 2px rule, glyphs & cursor (Light: #0D6731)' },
  onSecondary: { value: '#000000', type: 'color' as const, description: 'Text on secondary green (Light: #FFFFFF)' },
  secondarySoft: { value: '#0D3024', type: 'color' as const, description: 'Secondary green wash (Light info-wash: #DEEBF4)' },
  onSecondarySoft: { value: '#5FED83', type: 'color' as const, description: 'Text on secondary wash (Light: #0055D5)' },
  electricViolet: { value: '#08872B', type: 'color' as const, description: 'Legacy alias for GitHub Green primary' },
  cyanGlow: { value: '#5FED83', type: 'color' as const, description: 'Legacy alias for Bright Green secondary' },
  outline: { value: '#191F1B', type: 'color' as const, description: '1px hairline frame borders (Light: #D2D9D4)' },
  outlineStrong: { value: '#353D37', type: 'color' as const, description: 'Strong 1px hairline for interactive controls (Light: #B6BFB8)' },
  success: { value: '#5FED83', type: 'color' as const, description: 'Success & checkmark green (Light: #0D6731)' },
  onSuccess: { value: '#000000', type: 'color' as const, description: 'Text on success (Light: #FFFFFF)' },
  warning: { value: '#E3B341', type: 'color' as const, description: 'Warning states (Light: #9A6700)' },
  onWarning: { value: '#000000', type: 'color' as const, description: 'Text on warning (Light: #FFFFFF)' },
  error: { value: '#F85149', type: 'color' as const, description: 'Error states (Light: #CF222E)' },
  onError: { value: '#FFFFFF', type: 'color' as const, description: 'Text on error' },
} as const;

// Border radius tokens
export const borderRadius = {
  sm: { value: '6px', type: 'dimension' as const, description: 'Buttons, inputs, and selects' },
  DEFAULT: { value: '8px', type: 'dimension' as const, description: 'Forms and feature cards' },
  md: { value: '12px', type: 'dimension' as const, description: 'Icon and quote tiles' },
  lg: { value: '12px', type: 'dimension' as const, description: 'Large tile radius' },
  xl: { value: '12px', type: 'dimension' as const, description: 'Extra large tile radius' },
  full: { value: '9999px', type: 'dimension' as const, description: 'Pills, avatars, and circular icon buttons' },
} as const;

// Spacing tokens
export const spacing = {
  gutterXs: { value: '4px', type: 'dimension' as const, description: 'Half-step for compact chip and badge interiors' },
  gutterSm: { value: '8px', type: 'dimension' as const, description: 'Base unit' },
  gutterMd: { value: '16px', type: 'dimension' as const, description: 'Standard spacing' },
  gutterLg: { value: '24px', type: 'dimension' as const, description: 'Large spacing' },
  gutterXl: { value: '32px', type: 'dimension' as const, description: 'Extra large spacing' },
  section: { value: '64px', type: 'dimension' as const, description: 'Section vertical rhythm' },
  pageMargin: { value: '24px', type: 'dimension' as const, description: 'Page horizontal margin' },
} as const;

// Typography tokens
export const fontFamily = {
  display: { value: ['Mona Sans', 'sans-serif'], type: 'fontFamily' as const, description: 'Display headlines' },
  headline: { value: ['Mona Sans', 'sans-serif'], type: 'fontFamily' as const, description: 'Headlines' },
  title: { value: ['Mona Sans', 'sans-serif'], type: 'fontFamily' as const, description: 'Titles' },
  body: { value: ['Mona Sans', 'sans-serif'], type: 'fontFamily' as const, description: 'Body copy' },
  label: { value: ['Mona Sans', 'sans-serif'], type: 'fontFamily' as const, description: 'Labels, buttons' },
  mono: { value: ['Mona Sans Mono', 'JetBrains Mono', 'monospace'], type: 'fontFamily' as const, description: 'Stats, eyebrow labels, badges, code, and footer headings' },
} as const;

export const fontSize = {
  displayLg: { value: '56px', type: 'fontSize' as const, lineHeight: '62px', letterSpacing: '-1.5px', fontWeight: '500' },
  displayLgMobile: { value: '34px', type: 'fontSize' as const, lineHeight: '40px', letterSpacing: '-0.75px', fontWeight: '500' },
  headlineLg: { value: '36px', type: 'fontSize' as const, lineHeight: '44px', letterSpacing: '-0.75px', fontWeight: '500' },
  headlineLgMobile: { value: '28px', type: 'fontSize' as const, lineHeight: '34px', letterSpacing: '-0.5px', fontWeight: '500' },
  headlineMd: { value: '24px', type: 'fontSize' as const, lineHeight: '32px', letterSpacing: '-0.35px', fontWeight: '500' },
  titleMd: { value: '18px', type: 'fontSize' as const, lineHeight: '26px', letterSpacing: '-0.2px', fontWeight: '500' },
  bodyLg: { value: '18px', type: 'fontSize' as const, lineHeight: '28px', letterSpacing: '0px', fontWeight: '400' },
  bodyMd: { value: '15px', type: 'fontSize' as const, lineHeight: '24px', letterSpacing: '0px', fontWeight: '400' },
  labelLg: { value: '14px', type: 'fontSize' as const, lineHeight: '20px', letterSpacing: '0px', fontWeight: '500' },
  labelMd: { value: '13px', type: 'fontSize' as const, lineHeight: '18px', letterSpacing: '0px', fontWeight: '500' },
  monoMd: { value: '13px', type: 'fontSize' as const, lineHeight: '18px', letterSpacing: '-0.1px', fontWeight: '500' },
  monoSm: { value: '12px', type: 'fontSize' as const, lineHeight: '16px', letterSpacing: '0px', fontWeight: '500' },
} as const;

// Motion tokens
export const motion = {
  stateChange: { value: { duration: '150ms', delay: '0ms', timingFunction: 'ease-out' }, type: 'motion' as const, description: 'Button hovers, chip removals, hairline highlights' },
  surfaceEnter: { value: { duration: '220ms', delay: '0ms', timingFunction: 'cubic-bezier(0.2, 0, 0, 1)' }, type: 'motion' as const, description: 'Surface enter transitions' },
  surfaceExit: { value: { duration: '150ms', delay: '0ms', timingFunction: 'cubic-bezier(0.3, 0, 1, 1)' }, type: 'motion' as const, description: 'Surface exit transitions' },
} as const;

// Shadow tokens (Flat hairline elevation — no floating drop shadows)
export const shadows = {
  glowPrimary: { value: 'none', type: 'shadow' as const, description: 'Flat elevation — no floating CTA glow' },
  glowPrimarySubtle: { value: 'none', type: 'shadow' as const, description: 'Flat elevation — 1px hairline border' },
  glowSecondary: { value: 'none', type: 'shadow' as const, description: 'Flat elevation — crisp dot indicator' },
  cardPrimary: { value: 'none', type: 'shadow' as const, description: 'Flat elevation — 1px hairline frame' },
  cardSecondary: { value: 'none', type: 'shadow' as const, description: 'Flat elevation — 1px hairline frame' },
  preview: { value: 'none', type: 'shadow' as const, description: 'Flat elevation — 1px hairline window frame' },
  ambientTop: { value: 'none', type: 'shadow' as const, description: 'Flat elevation — no ambient blur' },
  ambientTopSecondary: { value: 'none', type: 'shadow' as const, description: 'Flat elevation — no ambient blur' },
} as const;

// Breakpoint tokens
export const breakpoints = {
  sm: { value: '640px', type: 'dimension' as const },
  md: { value: '768px', type: 'dimension' as const },
  lg: { value: '1024px', type: 'dimension' as const },
  xl: { value: '1280px', type: 'dimension' as const },
  '2xl': { value: '1536px', type: 'dimension' as const },
} as const;

// Container
export const container = {
  maxWidth: { value: '1200px', type: 'dimension' as const, description: 'Fixed max-width grid on desktop' },
} as const;

// Z-index tokens
export const zIndex = {
  sticky: { value: 30, type: 'number' as const, description: 'Sticky header' },
  modal: { value: 50, type: 'number' as const, description: 'Modal overlay' },
  tooltip: { value: 60, type: 'number' as const, description: 'Tooltip' },
  toast: { value: 70, type: 'number' as const, description: 'Toast notifications' },
} as const;

// Opacity tokens
export const opacity = {
  disabled: { value: 0.5, type: 'number' as const },
  hover: { value: 0.9, type: 'number' as const },
  overlay: { value: 0.8, type: 'number' as const },
  backdrop: { value: 0.95, type: 'number' as const },
} as const;

// Composite design system object for easy access
export const designTokens = {
  colors,
  borderRadius,
  spacing,
  fontFamily,
  fontSize,
  motion,
  shadows,
  breakpoints,
  container,
  zIndex,
  opacity,
} as const;

// Type helpers
export type ColorKey = keyof typeof colors;
export type BorderRadiusKey = keyof typeof borderRadius;
export type SpacingKey = keyof typeof spacing;
export type FontFamilyKey = keyof typeof fontFamily;
export type FontSizeKey = keyof typeof fontSize;
export type MotionKey = keyof typeof motion;
export type ShadowKey = keyof typeof shadows;
export type BreakpointKey = keyof typeof breakpoints;
export type ZIndexKey = keyof typeof zIndex;
export type OpacityKey = keyof typeof opacity;

// Utility to get token value
export function getTokenValue<T extends DesignToken<any>>(token: T): T['value'] {
  return token.value;
}

// Canonical --shs-* CSS custom property references mapped from @superhypersource/tokens
export const shsColorVarMap = {
  background: 'var(--shs-color-surface-void)',
  onBackground: 'var(--shs-color-text-primary)',
  surface: 'var(--shs-color-surface-card)',
  onSurface: 'var(--shs-color-text-on-surface)',
  surfaceElevated: 'var(--shs-color-surface-elevated)',
  onSurfaceElevated: 'var(--shs-color-text-primary)',
  surfaceMuted: 'var(--shs-color-surface-muted)',
  onSurfaceMuted: 'var(--shs-color-text-secondary)',
  primary: 'var(--shs-color-accent-primary)',
  onPrimary: 'var(--shs-color-accent-on-primary)',
  primarySoft: 'var(--shs-color-accent-primary-soft)',
  onPrimarySoft: 'var(--shs-color-accent-on-primary-soft)',
  secondary: 'var(--shs-color-accent-secondary)',
  onSecondary: 'var(--shs-color-accent-on-secondary)',
  secondarySoft: 'var(--shs-color-accent-secondary-soft)',
  onSecondarySoft: 'var(--shs-color-accent-on-secondary-soft)',
  electricViolet: 'var(--shs-color-accent-primary)',
  cyanGlow: 'var(--shs-color-accent-secondary)',
  outline: 'var(--shs-color-border-default)',
  outlineStrong: 'var(--shs-color-border-strong)',
  success: 'var(--shs-color-status-success)',
  onSuccess: 'var(--shs-color-status-on-success)',
  warning: 'var(--shs-color-status-warning)',
  onWarning: 'var(--shs-color-status-on-warning)',
  error: 'var(--shs-color-status-error)',
  onError: 'var(--shs-color-status-on-error)',
} as const satisfies Record<ColorKey, string>;

// CSS custom property names (backward-compatible aliases backed by --shs-* tokens)
export const cssVars = {
  colors: Object.fromEntries(
    Object.entries(shsColorVarMap).map(([key, shsVar]) => [`--color-${key}`, shsVar])
  ),
  borderRadius: Object.fromEntries(
    Object.entries(borderRadius).map(([key]) => [
      `--radius-${key}`,
      `var(--shs-radius-${key === 'DEFAULT' ? 'default' : key})`,
    ])
  ),
  spacing: {
    '--spacing-gutterXs': 'var(--shs-spacing-xs)',
    '--spacing-gutterSm': 'var(--shs-spacing-sm)',
    '--spacing-gutterMd': 'var(--shs-spacing-md)',
    '--spacing-gutterLg': 'var(--shs-spacing-lg)',
    '--spacing-gutterXl': 'var(--shs-spacing-xl)',
    '--spacing-section': 'var(--shs-spacing-section)',
    '--spacing-pageMargin': 'var(--shs-spacing-page-margin)',
  },
  fontFamily: {
    '--font-display': 'var(--shs-typography-font-family-sans)',
    '--font-headline': 'var(--shs-typography-font-family-sans)',
    '--font-title': 'var(--shs-typography-font-family-sans)',
    '--font-body': 'var(--shs-typography-font-family-sans)',
    '--font-label': 'var(--shs-typography-font-family-sans)',
    '--font-mono': 'var(--shs-typography-font-family-mono)',
  },
  shadows: Object.fromEntries(
    Object.entries(shadows).map(([key, token]) => [`--shadow-${key}`, token.value])
  ),
  zIndex: Object.fromEntries(
    Object.entries(zIndex).map(([key]) => [`--z-${key}`, `var(--shs-z-index-${key})`])
  ),
  opacity: Object.fromEntries(
    Object.entries(opacity).map(([key]) => [`--opacity-${key}`, `var(--shs-opacity-${key})`])
  ),
} as const;