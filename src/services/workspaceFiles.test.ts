import { describe, expect, it } from 'vitest';
import {
  buildFileTreeNodes,
  mergeManualFileEdits,
  normalizeWorkspacePath,
  parseSurfaceFromFilePath,
  shouldSkipWorkspaceEntry,
} from './workspaceFiles';

describe('workspaceFiles helpers', () => {
  describe('normalizeWorkspacePath', () => {
    it('normalizes valid relative paths', () => {
      expect(normalizeWorkspacePath('src/App.tsx')).toBe('src/App.tsx');
      expect(normalizeWorkspacePath('./src/stitched/Button.tsx')).toBe('src/stitched/Button.tsx');
      expect(normalizeWorkspacePath('src//components///Header.tsx')).toBe(
        'src/components/Header.tsx'
      );
      expect(normalizeWorkspacePath('  screens/landing.html  ')).toBe('screens/landing.html');
    });

    it('rejects traversal, absolute paths, drive prefixes, and empty paths', () => {
      expect(() => normalizeWorkspacePath('')).toThrow();
      expect(() => normalizeWorkspacePath('   ')).toThrow();
      expect(() => normalizeWorkspacePath('../secret.txt')).toThrow(/traversal/i);
      expect(() => normalizeWorkspacePath('src/../../etc/passwd')).toThrow(/traversal/i);
      expect(() => normalizeWorkspacePath('/etc/passwd')).toThrow(/relative/i);
      expect(() => normalizeWorkspacePath('\\windows\\system32')).toThrow(/relative/i);
      expect(() => normalizeWorkspacePath('C:/Users/dev/app.tsx')).toThrow(/relative/i);
      expect(() => normalizeWorkspacePath('src/file\0.ts')).toThrow(/null/i);
    });
  });

  describe('shouldSkipWorkspaceEntry', () => {
    it('skips node_modules, dist, and hidden directories while keeping normal files and dotfiles', () => {
      expect(shouldSkipWorkspaceEntry('node_modules', true)).toBe(true);
      expect(shouldSkipWorkspaceEntry('dist', true)).toBe(true);
      expect(shouldSkipWorkspaceEntry('.vite', true)).toBe(true);
      expect(shouldSkipWorkspaceEntry('.git', true)).toBe(true);
      expect(shouldSkipWorkspaceEntry('src', true)).toBe(false);
      expect(shouldSkipWorkspaceEntry('.env.example', false)).toBe(false);
      expect(shouldSkipWorkspaceEntry('App.tsx', false)).toBe(false);
    });
  });

  describe('parseSurfaceFromFilePath', () => {
    it('extracts valid surface modes from screens/<surface>.html', () => {
      expect(parseSurfaceFromFilePath('screens/landing.html')).toBe('landing');
      expect(parseSurfaceFromFilePath('screens/dashboard.html')).toBe('dashboard');
      expect(parseSurfaceFromFilePath('screens/pricing.html')).toBe('pricing');
      expect(parseSurfaceFromFilePath('src/App.tsx')).toBeNull();
      expect(parseSurfaceFromFilePath('screens/unknown.html')).toBeNull();
    });
  });

  describe('mergeManualFileEdits', () => {
    it('overwrites existing files, appends new edited files, and updates stitched-design.html for active surface', () => {
      const baseFiles = [
        { path: 'src/App.tsx', content: 'export default function App() { return null; }' },
        { path: 'stitched-design.html', content: '<html>old landing</html>' },
        { path: 'screens/landing.html', content: '<html>old landing</html>' },
      ];

      const merged = mergeManualFileEdits(
        baseFiles,
        {
          'src/App.tsx': 'export default function App() { return <h1>Edited</h1>; }',
          'screens/landing.html': '<html>edited landing</html>',
          'src/stitched/CustomWidget.tsx': 'export const CustomWidget = () => <div />;',
        },
        'landing'
      );

      expect(merged.find((f) => f.path === 'src/App.tsx')?.content).toContain('<h1>Edited</h1>');
      expect(merged.find((f) => f.path === 'screens/landing.html')?.content).toBe(
        '<html>edited landing</html>'
      );
      expect(merged.find((f) => f.path === 'stitched-design.html')?.content).toBe(
        '<html>edited landing</html>'
      );
      expect(merged.find((f) => f.path === 'src/stitched/CustomWidget.tsx')?.content).toContain(
        'CustomWidget'
      );
    });
  });

  describe('buildFileTreeNodes', () => {
    it('builds a folder-first sorted tree from flat paths', () => {
      const tree = buildFileTreeNodes([
        'package.json',
        'src/stitched/Widget.tsx',
        'src/App.tsx',
        'screens/landing.html',
      ]);

      expect(tree.map((n) => `${n.kind}:${n.name}`)).toEqual([
        'folder:screens',
        'folder:src',
        'file:package.json',
      ]);
      const srcNode = tree.find((n) => n.name === 'src');
      expect(srcNode?.children?.map((n) => `${n.kind}:${n.name}`)).toEqual([
        'folder:stitched',
        'file:App.tsx',
      ]);
    });
  });
});
