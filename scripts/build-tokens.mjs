#!/usr/bin/env node
/**
 * RepoStitch Design Token Generator
 *
 * Reads design-tokens.json as the single source of truth and deterministically
 * generates:
 *   - src/design-system/tokens.ts
 *   - src/design-system/tokens.css
 *   - src/design-system/tailwind.preset.mjs
 *
 * Usage:
 *   node scripts/build-tokens.mjs         # Generate / update all token artifacts
 *   node scripts/build-tokens.mjs --check # Verify generated artifacts are up to date
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const SOURCE_PATH = path.join(ROOT_DIR, 'design-tokens.json');
const OUTPUT_TS_PATH = path.join(ROOT_DIR, 'src/design-system/tokens.ts');
const OUTPUT_CSS_PATH = path.join(ROOT_DIR, 'src/design-system/tokens.css');
const OUTPUT_PRESET_PATH = path.join(ROOT_DIR, 'src/design-system/tailwind.preset.mjs');

/**
 * Convert a camelCase or PascalCase identifier to kebab-case.
 * Preserves numeric prefixes such as "2xl" and maps "DEFAULT" -> "default".
 */
function toKebabCase(key) {
  if (key === 'DEFAULT') return 'default';
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
}

/**
 * Parse a 6-digit (or 3-digit) hex color string into space-separated RGB channels.
 */
function hexToRgbChannels(hex) {
  const cleaned = hex.trim().replace(/^#/, '');
  let normalized = cleaned;
  if (cleaned.length === 3) {
    normalized = cleaned
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    throw new Error(`Invalid hex color "${hex}" in design-tokens.json`);
  }
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

/**
 * Format an object property key for JS/TS object literals.
 */
function formatObjectKey(key) {
  return /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : `'${key}'`;
}

/**
 * Escape a string for single-quoted JS/TS literals.
 */
function quoteSingle(str) {
  return `'${String(str).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/**
 * Format a CSS font-family stack from a token value array.
 */
function formatCssFontFamily(families) {
  const generic = new Set([
    'serif',
    'sans-serif',
    'monospace',
    'cursive',
    'fantasy',
    'system-ui',
    'ui-sans-serif',
    'ui-serif',
    'ui-monospace',
  ]);
  return families
    .map((family) => (generic.has(family) ? family : `"${family}"`))
    .join(', ');
}

/**
 * Format a Tailwind font-family array literal (quoting non-generic family names).
 */
function formatTailwindFontFamily(families) {
  const generic = new Set([
    'serif',
    'sans-serif',
    'monospace',
    'cursive',
    'fantasy',
    'system-ui',
    'ui-sans-serif',
    'ui-serif',
    'ui-monospace',
  ]);
  const items = families.map((family) =>
    generic.has(family) ? quoteSingle(family) : quoteSingle(`"${family}"`)
  );
  return `[${items.join(', ')}]`;
}

/**
 * Generate src/design-system/tokens.ts
 */
function generateTokensTs(tokens) {
  const lines = [];

  lines.push('/**');
  lines.push(' * RepoStitch Design Tokens');
  lines.push(' * Single source of truth for all design decisions.');
  lines.push(' * Generated from design-tokens.json - do not edit directly.');
  lines.push(' */');
  lines.push('');
  lines.push('export interface DesignToken<T> {');
  lines.push('  value: T;');
  lines.push('  type: string;');
  lines.push('  description?: string;');
  lines.push('}');
  lines.push('');
  lines.push('export interface ColorToken extends DesignToken<string> {');
  lines.push("  type: 'color';");
  lines.push('}');
  lines.push('');
  lines.push('export interface DimensionToken extends DesignToken<string> {');
  lines.push("  type: 'dimension';");
  lines.push('}');
  lines.push('');
  lines.push('export interface FontFamilyToken extends DesignToken<string[]> {');
  lines.push("  type: 'fontFamily';");
  lines.push('}');
  lines.push('');
  lines.push('export interface FontSizeToken extends DesignToken<string> {');
  lines.push("  type: 'fontSize';");
  lines.push('  lineHeight: string;');
  lines.push('  letterSpacing: string;');
  lines.push('  fontWeight: string;');
  lines.push('}');
  lines.push('');
  lines.push('export interface ShadowToken extends DesignToken<string> {');
  lines.push("  type: 'shadow';");
  lines.push('}');
  lines.push('');
  lines.push('export interface MotionToken extends DesignToken<{');
  lines.push('  duration: string;');
  lines.push('  delay: string;');
  lines.push('  timingFunction: string;');
  lines.push('}> {');
  lines.push("  type: 'motion';");
  lines.push('}');
  lines.push('');
  lines.push('export interface NumberToken extends DesignToken<number> {');
  lines.push("  type: 'number';");
  lines.push('}');
  lines.push('');
  lines.push('export interface BreakpointToken extends DesignToken<string> {');
  lines.push("  type: 'dimension';");
  lines.push('}');
  lines.push('');

  // Color tokens
  lines.push('// Color tokens');
  lines.push('export const colors = {');
  for (const [key, token] of Object.entries(tokens.color)) {
    const desc = token.description ? `, description: ${quoteSingle(token.description)}` : '';
    lines.push(
      `  ${formatObjectKey(key)}: { value: ${quoteSingle(token.value)}, type: 'color' as const${desc} },`
    );
  }
  lines.push('} as const;');
  lines.push('');

  // Border radius tokens
  lines.push('// Border radius tokens');
  lines.push('export const borderRadius = {');
  for (const [key, token] of Object.entries(tokens.borderRadius)) {
    const desc = token.description ? `, description: ${quoteSingle(token.description)}` : '';
    lines.push(
      `  ${formatObjectKey(key)}: { value: ${quoteSingle(token.value)}, type: 'dimension' as const${desc} },`
    );
  }
  lines.push('} as const;');
  lines.push('');

  // Spacing tokens
  lines.push('// Spacing tokens');
  lines.push('export const spacing = {');
  for (const [key, token] of Object.entries(tokens.spacing)) {
    const desc = token.description ? `, description: ${quoteSingle(token.description)}` : '';
    lines.push(
      `  ${formatObjectKey(key)}: { value: ${quoteSingle(token.value)}, type: 'dimension' as const${desc} },`
    );
  }
  lines.push('} as const;');
  lines.push('');

  // Typography tokens
  lines.push('// Typography tokens');
  lines.push('export const fontFamily = {');
  for (const [key, token] of Object.entries(tokens.typography.fontFamily)) {
    const val = `[${token.value.map((f) => quoteSingle(f)).join(', ')}]`;
    const desc = token.description ? `, description: ${quoteSingle(token.description)}` : '';
    lines.push(
      `  ${formatObjectKey(key)}: { value: ${val}, type: 'fontFamily' as const${desc} },`
    );
  }
  lines.push('} as const;');
  lines.push('');

  lines.push('export const fontSize = {');
  for (const [key, token] of Object.entries(tokens.typography.fontSize)) {
    lines.push(
      `  ${formatObjectKey(key)}: { value: ${quoteSingle(token.value)}, type: 'fontSize' as const, lineHeight: ${quoteSingle(token.lineHeight)}, letterSpacing: ${quoteSingle(token.letterSpacing)}, fontWeight: ${quoteSingle(token.fontWeight)} },`
    );
  }
  lines.push('} as const;');
  lines.push('');

  // Motion tokens
  lines.push('// Motion tokens');
  lines.push('export const motion = {');
  for (const [key, token] of Object.entries(tokens.motion)) {
    const desc = token.description ? `, description: ${quoteSingle(token.description)}` : '';
    lines.push(
      `  ${formatObjectKey(key)}: { value: { duration: ${quoteSingle(token.duration)}, delay: ${quoteSingle(token.delay)}, timingFunction: ${quoteSingle(token.timingFunction)} }, type: 'motion' as const${desc} },`
    );
  }
  lines.push('} as const;');
  lines.push('');

  // Shadow tokens
  lines.push('// Shadow tokens');
  lines.push('export const shadows = {');
  for (const [key, token] of Object.entries(tokens.shadow)) {
    const desc = token.description ? `, description: ${quoteSingle(token.description)}` : '';
    lines.push(
      `  ${formatObjectKey(key)}: { value: ${quoteSingle(token.value)}, type: 'shadow' as const${desc} },`
    );
  }
  lines.push('} as const;');
  lines.push('');

  // Breakpoint tokens
  lines.push('// Breakpoint tokens');
  lines.push('export const breakpoints = {');
  for (const [key, token] of Object.entries(tokens.breakpoints)) {
    const desc = token.description ? `, description: ${quoteSingle(token.description)}` : '';
    lines.push(
      `  ${formatObjectKey(key)}: { value: ${quoteSingle(token.value)}, type: 'dimension' as const${desc} },`
    );
  }
  lines.push('} as const;');
  lines.push('');

  // Container
  lines.push('// Container');
  lines.push('export const container = {');
  for (const [key, token] of Object.entries(tokens.container)) {
    const desc = token.description ? `, description: ${quoteSingle(token.description)}` : '';
    lines.push(
      `  ${formatObjectKey(key)}: { value: ${quoteSingle(token.value)}, type: 'dimension' as const${desc} },`
    );
  }
  lines.push('} as const;');
  lines.push('');

  // Z-index tokens (normalized to numeric values)
  lines.push('// Z-index tokens');
  lines.push('export const zIndex = {');
  for (const [key, token] of Object.entries(tokens.zIndex)) {
    const num = Number(token.value);
    if (Number.isNaN(num)) {
      throw new Error(`Invalid numeric zIndex value "${token.value}" for "${key}"`);
    }
    const desc = token.description ? `, description: ${quoteSingle(token.description)}` : '';
    lines.push(
      `  ${formatObjectKey(key)}: { value: ${num}, type: 'number' as const${desc} },`
    );
  }
  lines.push('} as const;');
  lines.push('');

  // Opacity tokens (normalized to numeric values)
  lines.push('// Opacity tokens');
  lines.push('export const opacity = {');
  for (const [key, token] of Object.entries(tokens.opacity)) {
    const num = Number(token.value);
    if (Number.isNaN(num)) {
      throw new Error(`Invalid numeric opacity value "${token.value}" for "${key}"`);
    }
    const desc = token.description ? `, description: ${quoteSingle(token.description)}` : '';
    lines.push(
      `  ${formatObjectKey(key)}: { value: ${num}, type: 'number' as const${desc} },`
    );
  }
  lines.push('} as const;');
  lines.push('');

  // Composite object
  lines.push('// Composite design system object for easy access');
  lines.push('export const designTokens = {');
  lines.push('  colors,');
  lines.push('  borderRadius,');
  lines.push('  spacing,');
  lines.push('  fontFamily,');
  lines.push('  fontSize,');
  lines.push('  motion,');
  lines.push('  shadows,');
  lines.push('  breakpoints,');
  lines.push('  container,');
  lines.push('  zIndex,');
  lines.push('  opacity,');
  lines.push('} as const;');
  lines.push('');

  // Type helpers
  lines.push('// Type helpers');
  lines.push('export type ColorKey = keyof typeof colors;');
  lines.push('export type BorderRadiusKey = keyof typeof borderRadius;');
  lines.push('export type SpacingKey = keyof typeof spacing;');
  lines.push('export type FontFamilyKey = keyof typeof fontFamily;');
  lines.push('export type FontSizeKey = keyof typeof fontSize;');
  lines.push('export type MotionKey = keyof typeof motion;');
  lines.push('export type ShadowKey = keyof typeof shadows;');
  lines.push('export type BreakpointKey = keyof typeof breakpoints;');
  lines.push('export type ZIndexKey = keyof typeof zIndex;');
  lines.push('export type OpacityKey = keyof typeof opacity;');
  lines.push('');

  // Utility
  lines.push('// Utility to get token value');
  lines.push("export function getTokenValue<T extends DesignToken<any>>(token: T): T['value'] {");
  lines.push('  return token.value;');
  lines.push('}');
  lines.push('');

  // CSS custom property names
  lines.push('// CSS custom property names');
  lines.push('export const cssVars = {');
  lines.push('  colors: Object.fromEntries(');
  lines.push('    Object.entries(colors).map(([key, token]) => [`--color-${key}`, token.value])');
  lines.push('  ),');
  lines.push('  borderRadius: Object.fromEntries(');
  lines.push('    Object.entries(borderRadius).map(([key, token]) => [`--radius-${key}`, token.value])');
  lines.push('  ),');
  lines.push('  spacing: Object.fromEntries(');
  lines.push('    Object.entries(spacing).map(([key, token]) => [`--spacing-${key}`, token.value])');
  lines.push('  ),');
  lines.push('  fontFamily: Object.fromEntries(');
  lines.push("    Object.entries(fontFamily).map(([key, token]) => [`--font-${key}`, token.value.join(', ')])");
  lines.push('  ),');
  lines.push('  shadows: Object.fromEntries(');
  lines.push('    Object.entries(shadows).map(([key, token]) => [`--shadow-${key}`, token.value])');
  lines.push('  ),');
  lines.push('  zIndex: Object.fromEntries(');
  lines.push('    Object.entries(zIndex).map(([key, token]) => [`--z-${key}`, String(token.value)])');
  lines.push('  ),');
  lines.push('  opacity: Object.fromEntries(');
  lines.push('    Object.entries(opacity).map(([key, token]) => [`--opacity-${key}`, String(token.value)])');
  lines.push('  ),');
  lines.push('} as const;');
  lines.push('');

  return lines.join('\n');
}

/**
 * Generate src/design-system/tokens.css
 */
function generateTokensCss(tokens) {
  const lines = [];

  lines.push('/*');
  lines.push(' * RepoStitch Design Tokens — CSS Custom Properties');
  lines.push(' * Generated from design-tokens.json - do not edit directly.');
  lines.push(' */');
  lines.push('');
  lines.push(':root {');

  lines.push('  /* Colors (hex & space-separated RGB channels for alpha modifiers) */');
  for (const [key, token] of Object.entries(tokens.color)) {
    const kebab = toKebabCase(key);
    const rgb = hexToRgbChannels(token.value);
    lines.push(`  --color-${kebab}: ${token.value};`);
    lines.push(`  --color-${kebab}-rgb: ${rgb};`);
  }
  lines.push('');

  lines.push('  /* Border radius */');
  for (const [key, token] of Object.entries(tokens.borderRadius)) {
    const kebab = toKebabCase(key);
    lines.push(`  --radius-${kebab}: ${token.value};`);
  }
  lines.push('');

  lines.push('  /* Spacing */');
  for (const [key, token] of Object.entries(tokens.spacing)) {
    const kebab = toKebabCase(key);
    lines.push(`  --spacing-${kebab}: ${token.value};`);
  }
  lines.push('');

  lines.push('  /* Font families */');
  for (const [key, token] of Object.entries(tokens.typography.fontFamily)) {
    const kebab = toKebabCase(key);
    lines.push(`  --font-${kebab}: ${formatCssFontFamily(token.value)};`);
  }
  lines.push('');

  lines.push('  /* Shadows */');
  for (const [key, token] of Object.entries(tokens.shadow)) {
    const kebab = toKebabCase(key);
    lines.push(`  --shadow-${kebab}: ${token.value};`);
  }
  lines.push('');

  lines.push('  /* Z-index */');
  for (const [key, token] of Object.entries(tokens.zIndex)) {
    const kebab = toKebabCase(key);
    lines.push(`  --z-${kebab}: ${Number(token.value)};`);
  }
  lines.push('');

  lines.push('  /* Opacity */');
  for (const [key, token] of Object.entries(tokens.opacity)) {
    const kebab = toKebabCase(key);
    lines.push(`  --opacity-${kebab}: ${Number(token.value)};`);
  }

  lines.push('}');
  lines.push('');

  return lines.join('\n');
}

/**
 * Generate src/design-system/tailwind.preset.mjs
 */
function generateTailwindPreset(tokens) {
  const lines = [];

  lines.push('/**');
  lines.push(' * RepoStitch Tailwind Design Token Preset');
  lines.push(' * Generated from design-tokens.json - do not edit directly.');
  lines.push(' */');
  lines.push('');
  lines.push('/** @type {import("tailwindcss").Config} */');
  lines.push('export default {');
  lines.push('  theme: {');
  lines.push('    extend: {');

  // Colors mapped to CSS custom properties with alpha-value support
  lines.push('      colors: {');
  for (const key of Object.keys(tokens.color)) {
    const kebab = toKebabCase(key);
    lines.push(
      `        ${formatObjectKey(kebab)}: 'rgb(var(--color-${kebab}-rgb) / <alpha-value>)',`
    );
  }
  lines.push('      },');

  // Border radius
  lines.push('      borderRadius: {');
  for (const [key, token] of Object.entries(tokens.borderRadius)) {
    lines.push(`        ${formatObjectKey(key)}: ${quoteSingle(token.value)},`);
  }
  lines.push('      },');

  // Spacing
  lines.push('      spacing: {');
  for (const [key, token] of Object.entries(tokens.spacing)) {
    const kebab = toKebabCase(key);
    lines.push(`        ${formatObjectKey(kebab)}: ${quoteSingle(token.value)},`);
  }
  lines.push('      },');

  // Font family
  lines.push('      fontFamily: {');
  for (const [key, token] of Object.entries(tokens.typography.fontFamily)) {
    const kebab = toKebabCase(key);
    lines.push(
      `        ${formatObjectKey(kebab)}: ${formatTailwindFontFamily(token.value)},`
    );
  }
  lines.push('      },');

  // Font size
  lines.push('      fontSize: {');
  for (const [key, token] of Object.entries(tokens.typography.fontSize)) {
    const kebab = toKebabCase(key);
    lines.push(
      `        ${formatObjectKey(kebab)}: [${quoteSingle(token.value)}, { lineHeight: ${quoteSingle(token.lineHeight)}, letterSpacing: ${quoteSingle(token.letterSpacing)}, fontWeight: ${quoteSingle(token.fontWeight)} }],`
    );
  }
  lines.push('      },');

  // Motion: transitionDuration, transitionDelay, transitionTimingFunction
  lines.push('      transitionDuration: {');
  for (const [key, token] of Object.entries(tokens.motion)) {
    const kebab = toKebabCase(key);
    lines.push(`        ${formatObjectKey(kebab)}: ${quoteSingle(token.duration)},`);
  }
  lines.push('      },');

  lines.push('      transitionDelay: {');
  for (const [key, token] of Object.entries(tokens.motion)) {
    const kebab = toKebabCase(key);
    lines.push(`        ${formatObjectKey(kebab)}: ${quoteSingle(token.delay)},`);
  }
  lines.push('      },');

  lines.push('      transitionTimingFunction: {');
  for (const [key, token] of Object.entries(tokens.motion)) {
    const kebab = toKebabCase(key);
    lines.push(`        ${formatObjectKey(kebab)}: ${quoteSingle(token.timingFunction)},`);
  }
  lines.push('      },');

  // Box shadows (resolved via CSS custom properties)
  lines.push('      boxShadow: {');
  for (const key of Object.keys(tokens.shadow)) {
    const kebab = toKebabCase(key);
    lines.push(`        ${formatObjectKey(kebab)}: 'var(--shadow-${kebab})',`);
  }
  lines.push('      },');

  // Breakpoints -> screens
  lines.push('      screens: {');
  for (const [key, token] of Object.entries(tokens.breakpoints)) {
    lines.push(`        ${formatObjectKey(key)}: ${quoteSingle(token.value)},`);
  }
  lines.push('      },');

  // Container maxWidth -> maxWidth
  lines.push('      maxWidth: {');
  lines.push(`        container: ${quoteSingle(tokens.container.maxWidth.value)},`);
  lines.push('      },');

  // Z-index
  lines.push('      zIndex: {');
  for (const [key, token] of Object.entries(tokens.zIndex)) {
    const kebab = toKebabCase(key);
    lines.push(`        ${formatObjectKey(kebab)}: ${quoteSingle(String(Number(token.value)))},`);
  }
  lines.push('      },');

  // Opacity
  lines.push('      opacity: {');
  for (const [key, token] of Object.entries(tokens.opacity)) {
    const kebab = toKebabCase(key);
    lines.push(`        ${formatObjectKey(kebab)}: ${quoteSingle(String(Number(token.value)))},`);
  }
  lines.push('      },');

  lines.push('    },');
  lines.push('  },');
  lines.push('};');
  lines.push('');

  return lines.join('\n');
}

function main() {
  const isCheck = process.argv.includes('--check');
  const raw = fs.readFileSync(SOURCE_PATH, 'utf8');
  const tokens = JSON.parse(raw);

  const outputs = [
    { path: OUTPUT_TS_PATH, content: generateTokensTs(tokens) },
    { path: OUTPUT_CSS_PATH, content: generateTokensCss(tokens) },
    { path: OUTPUT_PRESET_PATH, content: generateTailwindPreset(tokens) },
  ];

  if (isCheck) {
    const drifted = [];
    for (const file of outputs) {
      const rel = path.relative(ROOT_DIR, file.path);
      if (!fs.existsSync(file.path)) {
        drifted.push(`${rel} (missing)`);
        continue;
      }
      const existing = fs.readFileSync(file.path, 'utf8');
      if (existing !== file.content) {
        drifted.push(`${rel} (out of sync with design-tokens.json)`);
      }
    }

    if (drifted.length > 0) {
      console.error('[build-tokens] Token artifacts are out of sync:');
      for (const item of drifted) {
        console.error(`  - ${item}`);
      }
      console.error('[build-tokens] Run `npm run tokens` to regenerate.');
      process.exit(1);
    }

    console.log('[build-tokens] OK — all generated token artifacts match design-tokens.json.');
    return;
  }

  for (const file of outputs) {
    fs.mkdirSync(path.dirname(file.path), { recursive: true });
    fs.writeFileSync(file.path, file.content, 'utf8');
    console.log(`[build-tokens] Wrote ${path.relative(ROOT_DIR, file.path)}`);
  }
}

main();
