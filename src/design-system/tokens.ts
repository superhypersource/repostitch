/**
 * RepoStitch Design Tokens
 * Single source of truth for all design decisions, backed by @superhypersource/tokens.
 */
import dtcgTokens from '@superhypersource/tokens/tokens.dtcg.json';

const repostitchAccent = dtcgTokens.$extensions['org.superhypersource.products'].repostitch.accent;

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

// Color tokens mapped from @superhypersource/tokens (zero hardcoded hex literals)
export const colors = {
  background: { value: dtcgTokens.color.surface.void.$value, type: 'color' as const, description: 'Deep obsidian ground' },
  onBackground: { value: dtcgTokens.color.text.primary.$value, type: 'color' as const, description: 'Primary text on background' },
  surface: { value: dtcgTokens.color.surface.card.$value, type: 'color' as const, description: 'Dark slate cards' },
  onSurface: { value: dtcgTokens.color.text.onSurface.$value, type: 'color' as const, description: 'Primary text on surface' },
  surfaceElevated: { value: dtcgTokens.color.surface.elevated.$value, type: 'color' as const, description: 'Elevated slate for interactive elements' },
  onSurfaceElevated: { value: dtcgTokens.color.text.primary.$value, type: 'color' as const, description: 'Primary text on elevated surface' },
  surfaceMuted: { value: dtcgTokens.color.surface.muted.$value, type: 'color' as const, description: 'Subtle surface for inputs and muted areas' },
  onSurfaceMuted: { value: dtcgTokens.color.text.secondary.$value, type: 'color' as const, description: 'Muted text on surface' },
  primary: { value: repostitchAccent.primary, type: 'color' as const, description: 'Electric violet for primary actions' },
  onPrimary: { value: repostitchAccent.onPrimary, type: 'color' as const, description: 'Text on primary' },
  primarySoft: { value: repostitchAccent.primarySoft, type: 'color' as const, description: 'Soft violet background for active states' },
  onPrimarySoft: { value: repostitchAccent.onPrimarySoft, type: 'color' as const, description: 'Text on soft violet' },
  secondary: { value: repostitchAccent.secondary, type: 'color' as const, description: 'Cyan glow accent for live preview' },
  onSecondary: { value: repostitchAccent.onSecondary, type: 'color' as const, description: 'Text on secondary' },
  secondarySoft: { value: repostitchAccent.secondarySoft, type: 'color' as const, description: 'Soft cyan background' },
  onSecondarySoft: { value: repostitchAccent.onSecondarySoft, type: 'color' as const, description: 'Text on soft cyan' },
  electricViolet: { value: repostitchAccent.primary, type: 'color' as const, description: 'Alias for primary' },
  cyanGlow: { value: repostitchAccent.secondary, type: 'color' as const, description: 'Alias for secondary' },
  outline: { value: dtcgTokens.color.border.default.$value, type: 'color' as const, description: 'Hairline 1px borders' },
  outlineStrong: { value: dtcgTokens.color.border.strong.$value, type: 'color' as const, description: 'Stronger borders for interactive elements' },
  success: { value: dtcgTokens.color.status.success.$value, type: 'color' as const, description: 'Success states' },
  onSuccess: { value: dtcgTokens.color.status.onSuccess.$value, type: 'color' as const, description: 'Text on success' },
  warning: { value: dtcgTokens.color.status.warning.$value, type: 'color' as const, description: 'Warning states, star badges' },
  onWarning: { value: dtcgTokens.color.status.onWarning.$value, type: 'color' as const, description: 'Text on warning' },
  error: { value: dtcgTokens.color.status.error.$value, type: 'color' as const, description: 'Error states' },
  onError: { value: dtcgTokens.color.status.onError.$value, type: 'color' as const, description: 'Text on error' },
} as const;

// Border radius tokens
export const borderRadius = {
  sm: { value: '6px', type: 'dimension' as const, description: 'Small radius for badges, compact chips' },
  DEFAULT: { value: '8px', type: 'dimension' as const, description: 'Default radius for buttons, repo chips' },
  md: { value: '12px', type: 'dimension' as const, description: 'Medium radius for input bars, compact template cards' },
  lg: { value: '16px', type: 'dimension' as const, description: 'Large radius for framed node-canvas preview window' },
  xl: { value: '20px', type: 'dimension' as const, description: 'Extra large radius' },
  full: { value: '9999px', type: 'dimension' as const, description: 'Pill radius for status badges, star counts' },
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
  display: { value: ['Inter', 'sans-serif'], type: 'fontFamily' as const, description: 'Display headlines' },
  headline: { value: ['Inter', 'sans-serif'], type: 'fontFamily' as const, description: 'Headlines' },
  title: { value: ['Inter', 'sans-serif'], type: 'fontFamily' as const, description: 'Titles' },
  body: { value: ['Inter', 'sans-serif'], type: 'fontFamily' as const, description: 'Body copy' },
  label: { value: ['Inter', 'sans-serif'], type: 'fontFamily' as const, description: 'Labels, buttons' },
  mono: { value: ['JetBrains Mono', 'monospace'], type: 'fontFamily' as const, description: 'Repository slugs, branch badges, star counts, technical metadata' },
} as const;

export const fontSize = {
  displayLg: { value: '56px', type: 'fontSize' as const, lineHeight: '64px', letterSpacing: '-1.5px', fontWeight: '700' },
  displayLgMobile: { value: '32px', type: 'fontSize' as const, lineHeight: '38px', letterSpacing: '-0.75px', fontWeight: '700' },
  headlineLg: { value: '36px', type: 'fontSize' as const, lineHeight: '44px', letterSpacing: '-0.75px', fontWeight: '700' },
  headlineLgMobile: { value: '28px', type: 'fontSize' as const, lineHeight: '34px', letterSpacing: '-0.5px', fontWeight: '700' },
  headlineMd: { value: '24px', type: 'fontSize' as const, lineHeight: '32px', letterSpacing: '-0.4px', fontWeight: '600' },
  titleMd: { value: '18px', type: 'fontSize' as const, lineHeight: '26px', letterSpacing: '-0.2px', fontWeight: '600' },
  bodyLg: { value: '18px', type: 'fontSize' as const, lineHeight: '28px', letterSpacing: '0px', fontWeight: '400' },
  bodyMd: { value: '15px', type: 'fontSize' as const, lineHeight: '24px', letterSpacing: '0px', fontWeight: '400' },
  labelLg: { value: '14px', type: 'fontSize' as const, lineHeight: '20px', letterSpacing: '0px', fontWeight: '600' },
  labelMd: { value: '13px', type: 'fontSize' as const, lineHeight: '18px', letterSpacing: '0px', fontWeight: '500' },
  monoMd: { value: '13px', type: 'fontSize' as const, lineHeight: '18px', letterSpacing: '-0.1px', fontWeight: '500' },
  monoSm: { value: '12px', type: 'fontSize' as const, lineHeight: '16px', letterSpacing: '0px', fontWeight: '500' },
} as const;

// Motion tokens
export const motion = {
  stateChange: { value: { duration: '150ms', delay: '0ms', timingFunction: 'ease-out' }, type: 'motion' as const, description: 'Button hovers, chip removals, border highlights' },
  surfaceEnter: { value: { duration: '250ms', delay: '0ms', timingFunction: 'cubic-bezier(0.2, 0, 0, 1)' }, type: 'motion' as const, description: 'Surface enter transitions' },
  surfaceExit: { value: { duration: '150ms', delay: '0ms', timingFunction: 'cubic-bezier(0.3, 0, 1, 1)' }, type: 'motion' as const, description: 'Surface exit transitions' },
} as const;

// Shadow tokens
export const shadows = {
  glowPrimary: { value: '0 0 24px rgba(139, 92, 246, 0.5)', type: 'shadow' as const, description: 'Primary CTA glow' },
  glowPrimarySubtle: { value: '0 0 16px rgba(139, 92, 246, 0.28)', type: 'shadow' as const, description: 'Subtle primary glow for logo' },
  glowSecondary: { value: '0 0 8px rgba(6, 182, 212, 0.8)', type: 'shadow' as const, description: 'Secondary glow for live indicators' },
  cardPrimary: { value: '0 0 20px rgba(139, 92, 246, 0.1)', type: 'shadow' as const, description: 'Card shadow with primary tint' },
  cardSecondary: { value: '0 0 20px rgba(6, 182, 212, 0.1)', type: 'shadow' as const, description: 'Card shadow with secondary tint' },
  preview: { value: '0 24px 80px rgba(0,0,0,0.65), 0 0 48px rgba(6,182,212,0.12)', type: 'shadow' as const, description: 'Preview card shadow' },
  ambientTop: { value: '0 0 120px rgba(139, 92, 246, 0.15)', type: 'shadow' as const, description: 'Ambient top glow' },
  ambientTopSecondary: { value: '0 0 110px rgba(6, 182, 212, 0.1)', type: 'shadow' as const, description: 'Ambient top secondary glow' },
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