import { describe, expect, it } from 'vitest';
import designTokensJson from '../../design-tokens.json';
import tailwindPresetSource from '../../design/tokens/tailwind.preset.js?raw';
import { colors } from './tokens';

const nodeFsModule = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ nodeFsModule)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const repostitchTokensCss = readFileSync(
  new URL('../../design/tokens/repostitch.css', import.meta.url),
  'utf8'
);

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function blendHex(fgHex: string, bgHex: string, alpha: number): string {
  const [fr, fg, fb] = hexToRgb(fgHex);
  const [br, bg, bb] = hexToRgb(bgHex);
  const r = Math.round(fr * alpha + br * (1 - alpha));
  const g = Math.round(fg * alpha + bg * (1 - alpha));
  const b = Math.round(fb * alpha + bb * (1 - alpha));
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

describe('error color token accessibility', () => {
  it('keeps error token synchronized as #F87171 across token sources', () => {
    const cssHexMatch = repostitchTokensCss.match(/--shs-color-status-error:\s*([^;]+);/);
    const cssRgbMatch = repostitchTokensCss.match(/--shs-color-status-error-rgb:\s*([^;]+);/);
    const tailwindErrorMatch = tailwindPresetSource.match(/error:\s*'([^']+)'/);

    expect(designTokensJson.color.error.value).toBe('#F87171');
    expect(colors.error.value).toBe('#F87171');
    expect(cssHexMatch?.[1]?.trim()).toBe('#F87171');
    expect(cssRgbMatch?.[1]?.trim()).toBe('248 113 113');
    expect(tailwindErrorMatch?.[1]).toContain('--shs-color-status-error-rgb');
  });

  it('meets WCAG 2.2 AA 4.5:1 contrast across RepoStitch surfaces and hover tints', () => {
    const errorHex = colors.error.value;
    const surfaces = [
      { name: 'surfaceElevated', bg: colors.surfaceElevated.value, minRatio: 5.8 },
      { name: 'surface', bg: colors.surface.value, minRatio: 6.3 },
      { name: 'surfaceMuted', bg: colors.surfaceMuted.value, minRatio: 6.7 },
      { name: 'background', bg: colors.background.value, minRatio: 7.1 },
      { name: 'onError', bg: colors.onError.value, minRatio: 6.1 },
      {
        name: '10% error tint over surfaceElevated',
        bg: blendHex(errorHex, colors.surfaceElevated.value, 0.1),
        minRatio: 5.0,
      },
      {
        name: '10% error tint over surface',
        bg: blendHex(errorHex, colors.surface.value, 0.1),
        minRatio: 5.5,
      },
    ];

    for (const { bg, minRatio } of surfaces) {
      const ratio = contrastRatio(errorHex, bg);
      expect(ratio).toBeGreaterThanOrEqual(4.5);
      expect(ratio).toBeGreaterThanOrEqual(minRatio);
    }
  });
});
