import { describe, expect, it } from 'vitest';
import { analyzeRepoStack } from './stackAnalyzer';

describe('analyzeRepoStack', () => {
  it('detects Next.js, React, Tailwind, and UI modules', () => {
    const result = analyzeRepoStack({
      repoName: 'ai-chatbot',
      repoSlug: 'vercel/ai-chatbot',
      language: 'TypeScript',
      description: 'Next.js AI chatbot starter',
      packageJsonText: JSON.stringify({
        dependencies: { next: '15.0.0', react: '18.3.1' },
        devDependencies: { tailwindcss: '3.4.0' },
      }),
      blobs: [
        { path: 'next.config.mjs', size: 420 },
        { path: 'src/components/ChatMessage.tsx', size: 4096 },
        { path: 'src/components/PromptInput.tsx', size: 2048 },
        { path: 'src/components/ChatMessage.test.tsx', size: 1024 },
      ],
    });

    expect(result.framework).toBe('Next.js');
    expect(result.detectedStacks).toContain('Next.js');
    expect(result.detectedStacks).toContain('React');
    expect(result.detectedStacks).toContain('Tailwind CSS');
    expect(result.modules.map((m) => m.filePath)).toEqual([
      'src/components/ChatMessage.tsx',
      'src/components/PromptInput.tsx',
    ]);
  });

  it('detects Python MCP servers and extracts README capability headings', () => {
    const result = analyzeRepoStack({
      repoName: 'fastmcp-tools',
      repoSlug: 'acme/fastmcp-tools',
      language: 'Python',
      description: 'FastMCP server with agent tools',
      pyprojectText: '[project]\ndependencies = ["fastmcp", "fastapi"]',
      blobs: [{ path: 'src/server.py', size: 3000 }],
      readmeText: [
        '# FastMCP Tools',
        '## Installation',
        'pip install fastmcp-tools',
        '## Semantic Search Tool',
        'Runs vector search.',
        '## Webhook Router',
        'Dispatches events.',
      ].join('\n'),
    });

    expect(result.framework).toBe('MCP');
    expect(result.architectureLayer).toBe('Tools / MCP');
    expect(result.modules.some((m) => m.name === 'Semantic Search Tool')).toBe(true);
    expect(result.modules.some((m) => m.name === 'Webhook Router')).toBe(true);
  });
});
