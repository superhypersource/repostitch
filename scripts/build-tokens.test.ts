import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  breakpoints,
  colors,
  container,
  cssVars,
  designTokens,
  fontSize,
  getTokenValue,
  opacity,
  shadows,
  zIndex,
} from '../src/design-system/tokens';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const rawTokens = JSON.parse(
  fs.readFileSync(path.join(ROOT_DIR, 'design-tokens.json'), 'utf8')
);

describe('design token artifacts', () => {
  it('normalizes fontSize type and numeric zIndex/opacity values in tokens.ts', () => {
    for (const key of Object.keys(rawTokens.typography.fontSize)) {
      expect(fontSize[key as keyof typeof fontSize].type).toBe('fontSize');
    }

    for (const [key, entry] of Object.entries(rawTokens.zIndex)) {
      const token = zIndex[key as keyof typeof zIndex];
      expect(typeof token.value).toBe('number');
      expect(token.value).toBe(Number((entry as { value: string }).value));
    }

    for (const [key, entry] of Object.entries(rawTokens.opacity)) {
      const token = opacity[key as keyof typeof opacity];
      expect(typeof token.value).toBe('number');
      expect(token.value).toBe(Number((entry as { value: string }).value));
    }

    expect(getTokenValue(colors.primary)).toBe('#8B5CF6');
    expect(cssVars.colors['--color-primary']).toBe('#8B5CF6');
    expect(designTokens.container.maxWidth.value).toBe(container.maxWidth.value);
    expect(Object.keys(shadows)).toHaveLength(8);
    expect(Object.keys(breakpoints)).toHaveLength(5);
  });

  it('declares :root hex and RGB channel CSS custom properties in tokens.css', () => {
    const css = fs.readFileSync(
      path.join(ROOT_DIR, 'src/design-system/tokens.css'),
      'utf8'
    );

    expect(css).toContain(':root {');
    expect(css).toContain('--color-background: #09090B;');
    expect(css).toContain('--color-background-rgb: 9 9 11;');
    expect(css).toContain('--color-on-surface-muted: #A1A1AA;');
    expect(css).toContain('--color-on-surface-muted-rgb: 161 161 170;');
    expect(css).toContain('--color-error: #EF4444;');
    expect(css).toContain('--color-error-rgb: 239 68 68;');
    expect(css).toContain('--shadow-glow-primary: 0 0 24px rgba(139, 92, 246, 0.5);');
    expect(css).toContain('--z-modal: 50;');
    expect(css).toContain('--opacity-disabled: 0.5;');
  });

  it('exposes all token groups and alpha-aware colors in tailwind.preset.mjs', async () => {
    const presetModule = await import('../src/design-system/tailwind.preset.mjs');
    const extend = presetModule.default.theme.extend;

    expect(extend.colors.error).toBe('rgb(var(--color-error-rgb) / <alpha-value>)');
    expect(extend.colors['on-surface-muted']).toBe(
      'rgb(var(--color-on-surface-muted-rgb) / <alpha-value>)'
    );
    expect(Object.keys(extend.boxShadow)).toHaveLength(8);
    expect(extend.boxShadow['glow-primary']).toBe('var(--shadow-glow-primary)');
    expect(Object.keys(extend.zIndex)).toHaveLength(4);
    expect(Object.keys(extend.opacity)).toHaveLength(4);
    expect(Object.keys(extend.screens)).toHaveLength(5);
    expect(extend.maxWidth.container).toBe('1200px');
  });

  it('passes scripts/build-tokens.mjs --check when artifacts are in sync', () => {
    const output = execFileSync('node', ['scripts/build-tokens.mjs', '--check'], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
    });
    expect(output).toContain('OK');
  });
});
