import { describe, expect, it } from 'vitest';
import { formatStarCount, parseGitHubRepoUrl } from './github';

describe('parseGitHubRepoUrl', () => {
  it('resolves known aliases and full GitHub URLs', () => {
    expect(parseGitHubRepoUrl('shadcn/ui')).toEqual({
      owner: 'shadcn-ui',
      repo: 'ui',
      displaySlug: 'shadcn/ui',
    });
    expect(parseGitHubRepoUrl('https://github.com/vercel/ai-chatbot.git')).toEqual({
      owner: 'vercel',
      repo: 'ai-chatbot',
      displaySlug: 'vercel/ai-chatbot',
    });
    expect(parseGitHubRepoUrl('excalidraw')).toEqual({
      owner: 'excalidraw',
      repo: 'excalidraw',
      displaySlug: 'excalidraw',
    });
  });

  it('returns null for empty or single unknown tokens', () => {
    expect(parseGitHubRepoUrl('')).toBeNull();
    expect(parseGitHubRepoUrl('not-a-repo')).toBeNull();
  });
});

describe('formatStarCount', () => {
  it('formats star counts under and over 1000', () => {
    expect(formatStarCount(420)).toBe('420');
    expect(formatStarCount(4250)).toBe('4.3k');
  });
});
