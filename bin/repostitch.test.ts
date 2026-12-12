import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterEach, describe, expect, it } from 'vitest';
import { createRequestListener } from '../server/app.mjs';
import { RepoStitchDb } from '../server/db.mjs';
import { apiRequest, extractZipBuffer, runStitchCommand, writeConfig } from './repostitch.mjs';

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

  describe('atomic staging and stitch rollback', () => {
    it('leaves pre-existing outDir untouched and cleans up staging dir on failed extraction', async () => {
      const baseDir = createTempDir('repostitch-stage-fail-');
      const outDir = path.join(baseDir, 'out');
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'keep.txt'), 'original-content', 'utf8');

      // Corrupt zip buffer should fail without modifying outDir or leaving staging dirs
      await expect(extractZipBuffer(Buffer.from('not-a-zip'), outDir)).rejects.toThrow();

      expect(fs.readFileSync(path.join(outDir, 'keep.txt'), 'utf8')).toBe('original-content');
      const leftover = fs.readdirSync(baseDir).filter((e) => e.startsWith('.repostitch-'));
      expect(leftover).toEqual([]);
    });

    it('deletes orphaned project on server and leaves outDir untouched when export fails', async () => {
      const db = new RepoStitchDb({ inMemory: true });
      const listener = createRequestListener({ db, serveStatic: false });
      const server = http.createServer((req, res) => {
        void listener(req, res);
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const address = server.address();
      if (!address || typeof address === 'string') {
        throw new Error('Failed to bind test server');
      }
      const apiUrl = `http://127.0.0.1:${address.port}`;
      const baseDir = createTempDir('repostitch-stitch-rollback-');
      const outDir = path.join(baseDir, 'out');
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'existing.txt'), 'untouched', 'utf8');

      try {
        const loginRes = await fetch(`${apiUrl}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
        });
        const { token } = (await loginRes.json()) as { token: string };
        const initialProjects = db.data.projects.length;
        const sentIdempotencyKeys: string[] = [];

        await expect(
          runStitchCommand({
            apiUrl,
            token,
            name: 'Orphan Test',
            repos: ['shadcn/ui'],
            preset: 'framer',
            outDir,
            requestFn: async (
              url: string,
              tok: string,
              reqPath: string,
              options: {
                method?: string;
                headers?: Record<string, string>;
                body?: unknown;
                binary?: boolean;
              } = {}
            ) => {
              if (options.headers?.['Idempotency-Key']) {
                sentIdempotencyKeys.push(options.headers['Idempotency-Key']);
              }
              if (reqPath.endsWith('/export')) {
                throw new Error('Simulated export network failure');
              }
              const res = await fetch(`${url}${reqPath}`, {
                method: options.method || 'GET',
                headers: {
                  Authorization: `Bearer ${tok}`,
                  ...(options.headers || {}),
                  ...(options.body ? { 'Content-Type': 'application/json' } : {}),
                },
                body: options.body ? JSON.stringify(options.body) : undefined,
              });
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              return res.json();
            },
          })
        ).rejects.toThrow(/Simulated export network failure/);

        // Deterministic Idempotency-Key headers were sent on both POST calls
        expect(sentIdempotencyKeys).toHaveLength(2);
        expect(sentIdempotencyKeys[0]).toMatch(/^stitch-project-/);
        expect(sentIdempotencyKeys[1]).toMatch(/^stitch-build-/);

        // Orphaned project was deleted on the server
        expect(db.data.projects.length).toBe(initialProjects);
        expect(
          db.data.projects.some((p: { name: string }) => p.name === 'Orphan Test')
        ).toBe(false);

        // outDir remains completely untouched
        expect(fs.readFileSync(path.join(outDir, 'existing.txt'), 'utf8')).toBe('untouched');
        expect(fs.readdirSync(outDir)).toEqual(['existing.txt']);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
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
});
