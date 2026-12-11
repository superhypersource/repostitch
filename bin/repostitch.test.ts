import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterEach, describe, expect, it } from 'vitest';
import { apiRequest, extractZipBuffer, writeConfig } from './repostitch.mjs';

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
});
