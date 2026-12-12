import { describe, expect, it } from 'vitest';
import {
  buildReplayFrames,
  formatStyleGuideName,
  getAiProviderLabel,
  getBuildStageDisplayName,
  getUserInitials,
  HEADER_COPY,
  IMPORT_MODAL_COPY,
  PREVIEW_COPY,
  sanitizeBuildLogText,
  SETTINGS_COPY,
  SIDEBAR_COPY,
} from './uiCopy';

const FORBIDDEN_CODENAME_PATTERN =
  /\b(Tom|Jerry|Retaker|Swarm|4-Zone|OpenDesign|SLASH|OIDC)\b/i;

describe('uiCopy plain-language labels and helpers', () => {
  it('contains zero internal codenames or developer notes across exported copy constants', () => {
    const allStrings = [
      ...Object.values(PREVIEW_COPY.toolbar),
      ...Object.values(PREVIEW_COPY.actions),
      ...Object.values(PREVIEW_COPY.drawers),
      PREVIEW_COPY.replayOverlayAriaLabel,
      ...Object.values(SIDEBAR_COPY),
      ...Object.values(IMPORT_MODAL_COPY),
      ...Object.values(SETTINGS_COPY),
      ...Object.values(HEADER_COPY.aiProviderLabels),
      HEADER_COPY.aiProviderAriaLabel,
      HEADER_COPY.aiProviderTitle,
      HEADER_COPY.connectGitHub,
      HEADER_COPY.githubShort,
      HEADER_COPY.accountMenuAriaLabel,
      ...Object.values(HEADER_COPY.menuItems),
    ];

    for (const value of allStrings) {
      expect(value).not.toMatch(FORBIDDEN_CODENAME_PATTERN);
    }
  });

  it('builds replay frames free of internal codenames for desktop and mobile', () => {
    for (const surface of ['landing', 'mobile'] as const) {
      const frames = buildReplayFrames(surface, 'repostitch', 3);
      expect(frames).toHaveLength(4);
      expect(frames[3].stageLabel).toContain('Review pass complete');

      for (const frame of frames) {
        expect(frame.stageLabel).not.toMatch(FORBIDDEN_CODENAME_PATTERN);
        for (const cursor of frame.cursors) {
          expect(cursor.name).not.toMatch(FORBIDDEN_CODENAME_PATTERN);
          expect(cursor.note).not.toMatch(FORBIDDEN_CODENAME_PATTERN);
        }
      }
    }
  });

  it('formats style guide names and sanitizes legacy build log strings', () => {
    expect(formatStyleGuideName('Linear Dark OpenDesign Contract')).toBe(
      'Linear Dark Style Guide'
    );
    expect(
      sanitizeBuildLogText(
        'Locked 4-Zone Architecture + Linear Dark OpenDesign Contract via Tom/Jerry Retaker'
      )
    ).toBe('Locked App Architecture + Linear Dark Style Guide via Reviewer');
    expect(sanitizeBuildLogText('Goal-Retaker Audit')).toBe('Quality Review');
    expect(getBuildStageDisplayName('retaker', 'Tom/Jerry Retaker')).toBe('Reviewer');
    expect(getBuildStageDisplayName('inventor', 'Inventor')).toBe('Builder');
  });

  it('resolves AI provider labels cleanly for Gemini, OpenRouter, and Setup states', () => {
    expect(getAiProviderLabel('gemini', false)).toBe('AI: Setup');
    expect(getAiProviderLabel('openrouter', false)).toBe('AI: Setup');
    expect(getAiProviderLabel('gemini', true)).toBe('AI: Gemini');
    expect(getAiProviderLabel('openrouter', true)).toBe('AI: OpenRouter');
  });

  it('computes real user initials without hardcoded fallbacks', () => {
    expect(getUserInitials('Demo Builder')).toBe('DB');
    expect(getUserInitials('Ada Lovelace')).toBe('AL');
    expect(getUserInitials('Linus')).toBe('LI');
    expect(getUserInitials(null, '@octocat')).toBe('OC');
    expect(getUserInitials('', '')).toBe('U');
  });
});
