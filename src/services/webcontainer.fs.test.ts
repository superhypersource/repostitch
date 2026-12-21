import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WebContainer } from '@webcontainer/api';
import {
  listWorkspaceFiles,
  readWorkspaceFile,
  writeWorkspaceFile,
} from './webcontainer';

function createMockWebContainer() {
  const files = new Map<string, string>([
    ['package.json', '{"name":"demo"}'],
    ['src/App.tsx', 'export default function App() { return <div>Hello</div>; }'],
    ['src/stitched/Card.tsx', 'export const Card = () => <section />;'],
    ['node_modules/react/index.js', 'module.exports = {};'],
    ['.vite/deps/chunk.js', 'console.log(1);'],
    ['.git/HEAD', 'ref: refs/heads/main'],
  ]);

  const mkdirCalls: string[] = [];

  const mockWc = {
    fs: {
      readdir: vi.fn(async (dir: string) => {
        const prefix = dir === '.' || dir === '' ? '' : `${dir}/`;
        const seenDirs = new Set<string>();
        const entries: Array<{ name: string; isDirectory: () => boolean; isFile: () => boolean }> = [];

        for (const fullPath of files.keys()) {
          if (prefix && !fullPath.startsWith(prefix)) continue;
          const rest = prefix ? fullPath.slice(prefix.length) : fullPath;
          const slashIdx = rest.indexOf('/');
          if (slashIdx === -1) {
            entries.push({
              name: rest,
              isDirectory: () => false,
              isFile: () => true,
            });
          } else {
            const subDir = rest.slice(0, slashIdx);
            if (!seenDirs.has(subDir)) {
              seenDirs.add(subDir);
              entries.push({
                name: subDir,
                isDirectory: () => true,
                isFile: () => false,
              });
            }
          }
        }
        return entries;
      }),
      readFile: vi.fn(async (filePath: string) => {
        const found = files.get(filePath);
        if (found === undefined) {
          throw new Error(`ENOENT: ${filePath}`);
        }
        return found;
      }),
      mkdir: vi.fn(async (dir: string) => {
        mkdirCalls.push(dir);
      }),
      writeFile: vi.fn(async (filePath: string, contents: string) => {
        files.set(filePath, contents);
      }),
    },
  };

  return { mockWc: mockWc as unknown as WebContainer, files, mkdirCalls };
}

describe('webcontainer workspace filesystem helpers', () => {
  afterEach(() => {
    delete globalThis.__REPOSTITCH_WC_INSTANCE__;
  });

  it('returns empty list when WebContainer is not booted', async () => {
    delete globalThis.__REPOSTITCH_WC_INSTANCE__;
    expect(await listWorkspaceFiles()).toEqual([]);
  });

  it('lists workspace files while skipping node_modules and hidden build directories', async () => {
    const { mockWc } = createMockWebContainer();
    globalThis.__REPOSTITCH_WC_INSTANCE__ = mockWc;

    const listed = await listWorkspaceFiles();
    expect(listed).toEqual(['package.json', 'src/App.tsx', 'src/stitched/Card.tsx']);
  });

  it('reads and writes relative files and creates parent directories', async () => {
    const { mockWc, files, mkdirCalls } = createMockWebContainer();
    globalThis.__REPOSTITCH_WC_INSTANCE__ = mockWc;

    expect(await readWorkspaceFile('src/App.tsx')).toContain('Hello');

    await writeWorkspaceFile('src/components/Badge.tsx', 'export const Badge = () => <span />;');
    expect(mkdirCalls).toContain('src/components');
    expect(files.get('src/components/Badge.tsx')).toContain('Badge');
  });

  it('rejects path traversal and absolute paths on read and write', async () => {
    const { mockWc } = createMockWebContainer();
    globalThis.__REPOSTITCH_WC_INSTANCE__ = mockWc;

    await expect(readWorkspaceFile('../etc/passwd')).rejects.toThrow(/traversal/i);
    await expect(writeWorkspaceFile('/abs/path.ts', 'x')).rejects.toThrow(/relative/i);
    await expect(writeWorkspaceFile('src/../../escape.ts', 'x')).rejects.toThrow(/traversal/i);
  });
});
