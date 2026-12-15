import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterEach, describe, expect, it } from 'vitest';
import { apiRequest, extractZipBuffer, validateApiUrl, writeConfig } from './repostitch.mjs';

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

      const manifest = await extractZipBuffer(buf, outDir, { workspaceRoot: baseDir });

      expect(fs.readFileSync(path.join(outDir, 'README.md'), 'utf8')).toBe('# Hello RepoStitch\n');
      expect(fs.readFileSync(path.join(outDir, 'src', 'components', 'Button.tsx'), 'utf8')).toBe(
        'export const Button = () => null;\n'
      );
      expect(manifest.fileCount).toBe(2);
      expect(manifest.totalBytes).toBe(
        Buffer.byteLength('# Hello RepoStitch\n') +
          Buffer.byteLength('export const Button = () => null;\n')
      );
      expect(manifest.files).toEqual(['README.md', 'src/components/Button.tsx']);
    });

    it('rejects sibling prefix traversal (../out-canary/test.txt)', async () => {
      const baseDir = createTempDir('repostitch-zip-sibling-');
      const outDir = path.join(baseDir, 'out');
      const siblingPath = path.join(baseDir, 'out-canary', 'test.txt');

      const zip = new JSZip();
      zip.file('valid.txt', 'ok');
      zip.file('../out-canary/test.txt', 'escaped');
      const buf = await zip.generateAsync({ type: 'nodebuffer' });

      await expect(extractZipBuffer(buf, outDir, { workspaceRoot: baseDir })).rejects.toThrow(
        /escapes output directory/i
      );
      expect(fs.existsSync(siblingPath)).toBe(false);
      expect(fs.existsSync(path.join(outDir, 'valid.txt'))).toBe(false);
    });

    it('rejects parent directory traversal (../../etc/passwd)', async () => {
      const baseDir = createTempDir('repostitch-zip-parent-');
      const outDir = path.join(baseDir, 'nested', 'out');

      const zip = new JSZip();
      zip.file('../../etc/passwd', 'root:x:0:0:');
      const buf = await zip.generateAsync({ type: 'nodebuffer' });

      await expect(extractZipBuffer(buf, outDir, { workspaceRoot: baseDir })).rejects.toThrow(
        /escapes output directory/i
      );
      expect(fs.existsSync(path.join(baseDir, 'etc', 'passwd'))).toBe(false);
    });

    it('rejects absolute paths and null bytes in entry names', async () => {
      const baseDir = createTempDir('repostitch-zip-unsafe-');
      const outDir = path.join(baseDir, 'out');

      const absZip = new JSZip();
      absZip.file('/tmp/repostitch-abs-escape.txt', 'escaped');
      const absBuf = await absZip.generateAsync({ type: 'nodebuffer' });
      await expect(extractZipBuffer(absBuf, outDir, { workspaceRoot: baseDir })).rejects.toThrow(
        /escapes output directory/i
      );

      const nullZip = new JSZip();
      nullZip.file('safe\0.txt', 'bad');
      const nullBuf = await nullZip.generateAsync({ type: 'nodebuffer' });
      await expect(extractZipBuffer(nullBuf, outDir, { workspaceRoot: baseDir })).rejects.toThrow(
        /unsafe archive entry path/i
      );
    });

    it('rejects sibling-prefix absolute entries (<outDir>-sibling/canary.txt)', async () => {
      const baseDir = createTempDir('repostitch-zip-abs-sibling-');
      const outDir = path.join(baseDir, 'out');
      const siblingEntry = `${outDir}-sibling/canary.txt`;

      const zip = new JSZip();
      zip.file('safe.txt', 'safe-marker\n');
      zip.file(siblingEntry, 'zip-slip-marker\n');
      const buf = await zip.generateAsync({ type: 'nodebuffer' });

      await expect(extractZipBuffer(buf, outDir, { workspaceRoot: baseDir })).rejects.toThrow(
        /escapes output directory/i
      );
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

      await expect(extractZipBuffer(buf, outDir, { workspaceRoot: baseDir })).rejects.toThrow(
        /escapes output directory/i
      );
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
        await expect(extractZipBuffer(unsafeBuf, outDir, { workspaceRoot: baseDir })).rejects.toThrow(
          /escapes output directory/i
        );
      }

      expect(fs.existsSync(path.join(baseDir, 'out-sibling', 'canary.txt'))).toBe(false);

      const safeZip = new JSZip();
      safeZip.file('sub\\nested\\file.txt', 'nested-ok\n');
      const safeBuf = await safeZip.generateAsync({ type: 'nodebuffer' });
      await extractZipBuffer(safeBuf, outDir, { workspaceRoot: baseDir });
      expect(fs.readFileSync(path.join(outDir, 'sub', 'nested', 'file.txt'), 'utf8')).toBe(
        'nested-ok\n'
      );
    });

    it('enforces workspace-root containment and rejects paths outside workspaceRoot', async () => {
      const workspaceDir = createTempDir('repostitch-ws-root-');
      const outsideDir = createTempDir('repostitch-outside-');
      const targetOutside = path.join(outsideDir, 'export-target');

      const zip = new JSZip();
      zip.file('index.ts', 'export const ok = true;\n');
      const buf = await zip.generateAsync({ type: 'nodebuffer' });

      await expect(
        extractZipBuffer(buf, targetOutside, { workspaceRoot: workspaceDir })
      ).rejects.toThrow(/escapes workspace root/i);
      expect(fs.existsSync(targetOutside)).toBe(false);

      await expect(
        extractZipBuffer(buf, '../outside-relative', { workspaceRoot: workspaceDir })
      ).rejects.toThrow(/escapes workspace root/i);
    });

    it('rejects pre-existing symlinks on outDir, subdirectories, and target files with zero writes', async () => {
      const workspaceDir = createTempDir('repostitch-symlink-ws-');
      const outsideDir = createTempDir('repostitch-symlink-outside-');

      // 1. Symlinked outDir pointing outside workspace
      const linkedOut = path.join(workspaceDir, 'linked-out');
      fs.symlinkSync(outsideDir, linkedOut);

      const zip = new JSZip();
      zip.file('a.txt', 'hello');
      const buf = await zip.generateAsync({ type: 'nodebuffer' });

      await expect(
        extractZipBuffer(buf, linkedOut, { workspaceRoot: workspaceDir })
      ).rejects.toThrow(/symbolic link/i);
      expect(fs.existsSync(path.join(outsideDir, 'a.txt'))).toBe(false);

      // 2. Symlinked intermediate subdirectory inside outDir
      const outWithSubLink = path.join(workspaceDir, 'sub-link-out');
      fs.mkdirSync(outWithSubLink, { recursive: true });
      fs.symlinkSync(outsideDir, path.join(outWithSubLink, 'src'));

      const subZip = new JSZip();
      subZip.file('first.txt', 'should-not-be-written');
      subZip.file('src/nested.txt', 'escaped');
      const subBuf = await subZip.generateAsync({ type: 'nodebuffer' });

      await expect(
        extractZipBuffer(subBuf, outWithSubLink, { workspaceRoot: workspaceDir })
      ).rejects.toThrow(/symbolic link/i);
      expect(fs.existsSync(path.join(outWithSubLink, 'first.txt'))).toBe(false);
      expect(fs.existsSync(path.join(outsideDir, 'nested.txt'))).toBe(false);

      // 3. Symlinked target file inside outDir
      const outWithFileLink = path.join(workspaceDir, 'file-link-out');
      fs.mkdirSync(outWithFileLink, { recursive: true });
      const targetRealFile = path.join(outsideDir, 'secret.txt');
      fs.writeFileSync(targetRealFile, 'original');
      fs.symlinkSync(targetRealFile, path.join(outWithFileLink, 'README.md'));

      const fileZip = new JSZip();
      fileZip.file('README.md', 'overwritten');
      const fileBuf = await fileZip.generateAsync({ type: 'nodebuffer' });

      await expect(
        extractZipBuffer(fileBuf, outWithFileLink, {
          workspaceRoot: workspaceDir,
          allowOverwrite: true,
        })
      ).rejects.toThrow(/symbolic link/i);
      expect(fs.readFileSync(targetRealFile, 'utf8')).toBe('original');
    });

    it('enforces maxFiles and maxBytes caps with zero partial writes', async () => {
      const workspaceDir = createTempDir('repostitch-caps-ws-');

      // Exceeds maxFiles
      const manyOut = path.join(workspaceDir, 'many-out');
      const manyZip = new JSZip();
      manyZip.file('a.txt', '1');
      manyZip.file('b.txt', '2');
      manyZip.file('c.txt', '3');
      const manyBuf = await manyZip.generateAsync({ type: 'nodebuffer' });

      await expect(
        extractZipBuffer(manyBuf, manyOut, { workspaceRoot: workspaceDir, maxFiles: 2 })
      ).rejects.toThrow(/maximum file count limit/i);
      expect(fs.existsSync(manyOut)).toBe(false);

      // Exceeds maxBytes
      const bigOut = path.join(workspaceDir, 'big-out');
      const bigZip = new JSZip();
      bigZip.file('small.txt', '1234');
      bigZip.file('large.txt', 'x'.repeat(200));
      const bigBuf = await bigZip.generateAsync({ type: 'nodebuffer' });

      await expect(
        extractZipBuffer(bigBuf, bigOut, { workspaceRoot: workspaceDir, maxBytes: 100 })
      ).rejects.toThrow(/maximum uncompressed size limit/i);
      expect(fs.existsSync(bigOut)).toBe(false);
    });

    it('blocks overwriting existing files unless allowOverwrite is true', async () => {
      const workspaceDir = createTempDir('repostitch-overwrite-ws-');
      const outDir = path.join(workspaceDir, 'app');
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'existing.txt'), 'original-content');

      const zip = new JSZip();
      zip.file('new-file.txt', 'should-not-write-on-conflict');
      zip.file('existing.txt', 'updated-content');
      const buf = await zip.generateAsync({ type: 'nodebuffer' });

      await expect(
        extractZipBuffer(buf, outDir, { workspaceRoot: workspaceDir })
      ).rejects.toThrow(/refusing to overwrite/i);
      expect(fs.readFileSync(path.join(outDir, 'existing.txt'), 'utf8')).toBe('original-content');
      expect(fs.existsSync(path.join(outDir, 'new-file.txt'))).toBe(false);

      const manifest = await extractZipBuffer(buf, outDir, {
        workspaceRoot: workspaceDir,
        allowOverwrite: true,
      });
      expect(fs.readFileSync(path.join(outDir, 'existing.txt'), 'utf8')).toBe('updated-content');
      expect(fs.readFileSync(path.join(outDir, 'new-file.txt'), 'utf8')).toBe(
        'should-not-write-on-conflict'
      );
      expect(manifest.fileCount).toBe(2);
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

  describe('apiRequest security & resilience', () => {
    it('validates apiUrl scheme and loopback allowlist before issuing requests', async () => {
      expect(validateApiUrl('https://api.repostitch.dev').origin).toBe('https://api.repostitch.dev');
      expect(validateApiUrl('http://127.0.0.1:8787').origin).toBe('http://127.0.0.1:8787');
      expect(validateApiUrl('http://localhost:8787').origin).toBe('http://localhost:8787');
      expect(validateApiUrl('http://[::1]:8787').origin).toBe('http://[::1]:8787');

      let fetchCalled = 0;
      const spyFetch = async () => {
        fetchCalled += 1;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      };

      for (const badUrl of [
        'http://evil.example.com',
        'file:///etc/passwd',
        'ftp://files.example.com',
        'https://user:pass@api.example.com',
      ]) {
        await expect(
          apiRequest(badUrl, 'tok', '/api/v1/auth/me', { fetchImpl: spyFetch })
        ).rejects.toThrow();
      }
      expect(fetchCalled).toBe(0);
    });

    it('strips Authorization header on cross-origin redirects and preserves it on same-origin redirects', async () => {
      const seenRequests: Array<{ url: string; auth: string | undefined }> = [];
      const mockFetch = async (url: string, init?: RequestInit) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        seenRequests.push({ url, auth: headers.Authorization });
        if (url === 'https://api.repostitch.dev/api/v1/export') {
          return new Response(null, {
            status: 302,
            headers: { location: 'https://cdn.other-host.dev/archive.json' },
          });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      };

      const res = await apiRequest('https://api.repostitch.dev', 'bearer-tok', '/api/v1/export', {
        fetchImpl: mockFetch,
      });
      expect(res).toEqual({ ok: true });
      expect(seenRequests).toEqual([
        { url: 'https://api.repostitch.dev/api/v1/export', auth: 'Bearer bearer-tok' },
        { url: 'https://cdn.other-host.dev/archive.json', auth: undefined },
      ]);

      // Same-origin redirect keeps Authorization
      const sameOriginSeen: Array<{ url: string; auth: string | undefined }> = [];
      const sameOriginFetch = async (url: string, init?: RequestInit) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        sameOriginSeen.push({ url, auth: headers.Authorization });
        if (url === 'https://api.repostitch.dev/api/v1/old') {
          return new Response(null, {
            status: 302,
            headers: { location: '/api/v1/new' },
          });
        }
        return new Response(JSON.stringify({ moved: true }), { status: 200 });
      };

      const moved = await apiRequest('https://api.repostitch.dev', 'bearer-tok', '/api/v1/old', {
        fetchImpl: sameOriginFetch,
      });
      expect(moved).toEqual({ moved: true });
      expect(sameOriginSeen).toEqual([
        { url: 'https://api.repostitch.dev/api/v1/old', auth: 'Bearer bearer-tok' },
        { url: 'https://api.repostitch.dev/api/v1/new', auth: 'Bearer bearer-tok' },
      ]);

      // Redirect to disallowed non-loopback HTTP scheme is blocked
      const badRedirectFetch = async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'http://insecure.example.com/steal' },
        });
      await expect(
        apiRequest('https://api.repostitch.dev', 'bearer-tok', '/api/v1/auth/me', {
          fetchImpl: badRedirectFetch,
        })
      ).rejects.toThrow(/insecure HTTP/i);
    });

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
});
