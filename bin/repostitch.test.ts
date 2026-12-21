import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterEach, describe, expect, it } from 'vitest';
import { apiRequest, createPullRequestFromBuild, extractZipBuffer, writeConfig } from './repostitch.mjs';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('repostitch CLI security helpers', () => {
  describe('extractZipBuffer', () => {
    it('extracts valid archives with nested subdirectories and trailing separators', async () => {
      const baseDir = createTempDir('repostitch-zip-valid-');
      const outDir = `${path.join(baseDir, 'out')}${path.sep}`;

      const zip = new JSZip();
      zip.file('README.md', '# Hello RepoStitch\n');
      zip.file('src/components/Button.tsx', 'export const Button = () => null;\n');
      const buf = await zip.generateAsync({ type: 'nodebuffer' });

      await extractZipBuffer(buf, outDir);

      expect(fs.readFileSync(path.join(outDir, 'README.md'), 'utf8')).toBe('# Hello RepoStitch\n');
      expect(fs.readFileSync(path.join(outDir, 'src', 'components', 'Button.tsx'), 'utf8')).toBe(
        'export const Button = () => null;\n'
      );
    });

    it('rejects sibling prefix traversal (../out-canary/test.txt)', async () => {
      const baseDir = createTempDir('repostitch-zip-sibling-');
      const outDir = path.join(baseDir, 'out');
      const siblingPath = path.join(baseDir, 'out-canary', 'test.txt');

      const zip = new JSZip();
      zip.file('valid.txt', 'ok');
      zip.file('../out-canary/test.txt', 'escaped');
      const buf = await zip.generateAsync({ type: 'nodebuffer' });

      await expect(extractZipBuffer(buf, outDir)).rejects.toThrow(/escapes output directory/i);
      expect(fs.existsSync(siblingPath)).toBe(false);
      expect(fs.existsSync(path.join(outDir, 'valid.txt'))).toBe(false);
    });

    it('rejects parent directory traversal (../../etc/passwd)', async () => {
      const baseDir = createTempDir('repostitch-zip-parent-');
      const outDir = path.join(baseDir, 'nested', 'out');

      const zip = new JSZip();
      zip.file('../../etc/passwd', 'root:x:0:0:');
      const buf = await zip.generateAsync({ type: 'nodebuffer' });

      await expect(extractZipBuffer(buf, outDir)).rejects.toThrow(/escapes output directory/i);
      expect(fs.existsSync(path.join(baseDir, 'etc', 'passwd'))).toBe(false);
    });

    it('rejects absolute paths and null bytes in entry names', async () => {
      const baseDir = createTempDir('repostitch-zip-unsafe-');
      const outDir = path.join(baseDir, 'out');

      const absZip = new JSZip();
      absZip.file('/tmp/repostitch-abs-escape.txt', 'escaped');
      const absBuf = await absZip.generateAsync({ type: 'nodebuffer' });
      await expect(extractZipBuffer(absBuf, outDir)).rejects.toThrow(/escapes output directory/i);

      const nullZip = new JSZip();
      nullZip.file('safe\0.txt', 'bad');
      const nullBuf = await nullZip.generateAsync({ type: 'nodebuffer' });
      await expect(extractZipBuffer(nullBuf, outDir)).rejects.toThrow(/unsafe archive entry path/i);
    });

    it('rejects sibling-prefix absolute entries (<outDir>-sibling/canary.txt)', async () => {
      const baseDir = createTempDir('repostitch-zip-abs-sibling-');
      const outDir = path.join(baseDir, 'out');
      const siblingEntry = `${outDir}-sibling/canary.txt`;

      const zip = new JSZip();
      zip.file('safe.txt', 'safe-marker\n');
      zip.file(siblingEntry, 'zip-slip-marker\n');
      const buf = await zip.generateAsync({ type: 'nodebuffer' });

      await expect(extractZipBuffer(buf, outDir)).rejects.toThrow(/escapes output directory/i);
      expect(fs.existsSync(siblingEntry)).toBe(false);
      expect(fs.existsSync(path.join(outDir, 'safe.txt'))).toBe(false);
    });

    it('rejects absolute entry paths even when prefixed with outDir', async () => {
      const baseDir = createTempDir('repostitch-zip-abs-inside-');
      const outDir = path.join(baseDir, 'out');
      const absInsideEntry = path.posix.join(path.resolve(outDir).replace(/\\/g, '/'), 'injected.txt');

      const zip = new JSZip();
      zip.file(absInsideEntry, 'injected');
      const buf = await zip.generateAsync({ type: 'nodebuffer' });

      await expect(extractZipBuffer(buf, outDir)).rejects.toThrow(/escapes output directory/i);
      expect(fs.existsSync(path.join(outDir, 'injected.txt'))).toBe(false);
    });

    it('rejects backslash absolute and traversal paths while normalizing safe relative backslash paths', async () => {
      const baseDir = createTempDir('repostitch-zip-backslash-');
      const outDir = path.join(baseDir, 'out');

      for (const unsafeEntry of [
        '\\evil.txt',
        '\\\\server\\share\\evil.txt',
        'C:\\Windows\\evil.txt',
        '..\\out-sibling\\canary.txt',
        'nested\\..\\..\\out-sibling\\canary.txt',
      ]) {
        const unsafeZip = new JSZip();
        unsafeZip.file(unsafeEntry, 'escaped');
        const unsafeBuf = await unsafeZip.generateAsync({ type: 'nodebuffer' });
        await expect(extractZipBuffer(unsafeBuf, outDir)).rejects.toThrow(
          /escapes output directory/i
        );
      }

      expect(fs.existsSync(path.join(baseDir, 'out-sibling', 'canary.txt'))).toBe(false);

      const safeZip = new JSZip();
      safeZip.file('sub\\nested\\file.txt', 'nested-ok\n');
      const safeBuf = await safeZip.generateAsync({ type: 'nodebuffer' });
      await extractZipBuffer(safeBuf, outDir);
      expect(fs.readFileSync(path.join(outDir, 'sub', 'nested', 'file.txt'), 'utf8')).toBe(
        'nested-ok\n'
      );
    });
  });

  describe('writeConfig', () => {
    it('writes config.json with 0o600 permissions and tightens pre-existing files', () => {
      const baseDir = createTempDir('repostitch-config-');
      const configDir = path.join(baseDir, '.config', 'repostitch');
      const configPath = path.join(configDir, 'config.json');

      writeConfig({ api_url: 'http://127.0.0.1:8787', token: 'secret-token' }, configPath);

      expect(JSON.parse(fs.readFileSync(configPath, 'utf8'))).toEqual({
        api_url: 'http://127.0.0.1:8787',
        token: 'secret-token',
      });

      if (process.platform !== 'win32') {
        expect(fs.statSync(configDir).mode & 0o777).toBe(0o700);
        expect(fs.statSync(configPath).mode & 0o777).toBe(0o600);

        // Simulate a pre-existing config file with overly permissive permissions.
        fs.chmodSync(configPath, 0o644);
        expect(fs.statSync(configPath).mode & 0o777).toBe(0o644);

        writeConfig({ api_url: 'http://127.0.0.1:8787', token: 'rotated-token' }, configPath);
        expect(fs.statSync(configPath).mode & 0o777).toBe(0o600);
      }
    });
  });

  describe('apiRequest resilience', () => {
    it('retries GET requests on transient 503 and recovers', async () => {
      let attempts = 0;
      const mockFetch = async (_url: string, init?: RequestInit) => {
        attempts += 1;
        expect(init?.signal).toBeDefined();
        if (attempts === 1) {
          return new Response(JSON.stringify({ error: { message: 'busy' } }), { status: 503 });
        }
        return new Response(JSON.stringify({ status: 'ok' }), { status: 200 });
      };

      const data = await apiRequest('http://127.0.0.1:8787', 'tok', '/api/v1/health', {
        fetchImpl: mockFetch,
        sleep: async () => {},
        random: () => 0.5,
      });
      expect(data).toEqual({ status: 'ok' });
      expect(attempts).toBe(2);
    });

    it('does not retry non-idempotent POST requests and fails fast on 404', async () => {
      let postAttempts = 0;
      const postFetch = async () => {
        postAttempts += 1;
        return new Response(JSON.stringify({ error: { message: 'server error' } }), { status: 503 });
      };
      await expect(
        apiRequest('http://127.0.0.1:8787', 'tok', '/api/v1/projects', {
          method: 'POST',
          body: { name: 'demo' },
          fetchImpl: postFetch,
          sleep: async () => {},
        })
      ).rejects.toThrow(/server error/i);
      expect(postAttempts).toBe(1);

      let getAttempts = 0;
      const notFoundFetch = async () => {
        getAttempts += 1;
        return new Response(JSON.stringify({ error: { message: 'not found' } }), { status: 404 });
      };
      await expect(
        apiRequest('http://127.0.0.1:8787', 'tok', '/api/v1/projects/missing', {
          fetchImpl: notFoundFetch,
          sleep: async () => {},
        })
      ).rejects.toThrow(/not found/i);
      expect(getAttempts).toBe(1);
    });
  });

  describe('createPullRequestFromBuild (repostitch pr)', () => {
    it('fails fast on hardcoded hex or --rs-* token violations without calling GitHub API', async () => {
      const zip = new JSZip();
      zip.file('index.html', '<!DOCTYPE html><html><body class="bg-[#09090B]">Bad</body></html>');
      zip.file('src/index.css', ':root { --rs-bg: #111111; }');
      const zipBuf = await zip.generateAsync({ type: 'nodebuffer' });

      const githubCalls: string[] = [];
      const mockFetch = async (url: string) => {
        if (url.includes('/api/v1/builds/bld_bad/export')) {
          return new Response(zipBuf, { status: 200, headers: { 'Content-Type': 'application/zip' } });
        }
        githubCalls.push(url);
        return new Response(JSON.stringify({}), { status: 200 });
      };

      await expect(
        createPullRequestFromBuild({
          apiUrl: 'http://127.0.0.1:8787',
          repostitchToken: 'rsk_test',
          githubToken: 'ghp_test',
          buildId: 'bld_bad',
          repo: 'superhypersource/demo-app',
          fetchImpl: mockFetch,
        })
      ).rejects.toThrow(/Token audit failed/i);

      expect(githubCalls).toEqual([]);
    });

    it('exports a token-compliant build and opens a GitHub PR via Git Data + Pulls API', async () => {
      const zip = new JSZip();
      zip.file('design/tokens/tokens.css', ':root { --shs-color-surface-void: #000000; }\n');
      zip.file('index.html', '<!DOCTYPE html><html><body class="bg-background text-on-background">OK</body></html>');
      zip.file('src/index.css', "@import '../design/tokens/tokens.css';\n");
      const zipBuf = await zip.generateAsync({ type: 'nodebuffer' });

      const calls: Array<{ method: string; url: string }> = [];
      const mockFetch = async (url: string, init?: RequestInit) => {
        const method = (init?.method || 'GET').toUpperCase();
        calls.push({ method, url });

        if (url.includes('/api/v1/builds/bld_ok/export')) {
          return new Response(zipBuf, { status: 200, headers: { 'Content-Type': 'application/zip' } });
        }
        if (url.endsWith('/repos/superhypersource/demo-app') && method === 'GET') {
          return new Response(JSON.stringify({ default_branch: 'main' }), { status: 200 });
        }
        if (url.endsWith('/git/ref/heads/main') && method === 'GET') {
          return new Response(JSON.stringify({ object: { sha: 'base-sha-1' } }), { status: 200 });
        }
        if (url.endsWith('/git/commits/base-sha-1') && method === 'GET') {
          return new Response(JSON.stringify({ tree: { sha: 'base-tree-1' } }), { status: 200 });
        }
        if (url.endsWith('/git/trees') && method === 'POST') {
          return new Response(JSON.stringify({ sha: 'new-tree-1' }), { status: 201 });
        }
        if (url.endsWith('/git/commits') && method === 'POST') {
          return new Response(JSON.stringify({ sha: 'new-commit-1' }), { status: 201 });
        }
        if (url.endsWith('/git/refs') && method === 'POST') {
          return new Response(JSON.stringify({ ref: 'refs/heads/repostitch/bld_ok' }), { status: 201 });
        }
        if (url.endsWith('/pulls') && method === 'POST') {
          return new Response(
            JSON.stringify({
              number: 42,
              html_url: 'https://github.com/superhypersource/demo-app/pull/42',
            }),
            { status: 201 }
          );
        }
        return new Response(JSON.stringify({ message: `Unexpected ${method} ${url}` }), { status: 404 });
      };

      const result = await createPullRequestFromBuild({
        apiUrl: 'http://127.0.0.1:8787',
        repostitchToken: 'rsk_test',
        githubToken: 'ghp_test',
        buildId: 'bld_ok',
        repo: 'superhypersource/demo-app',
        branchName: 'repostitch/bld_ok',
        fetchImpl: mockFetch,
      });

      expect(result.prNumber).toBe(42);
      expect(result.prUrl).toBe('https://github.com/superhypersource/demo-app/pull/42');
      expect(result.branchName).toBe('repostitch/bld_ok');
      expect(result.fileCount).toBe(3);
      expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/pulls'))).toBe(true);
    });
  });
});
