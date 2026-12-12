import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterEach, describe, expect, it } from 'vitest';
import { extractZipBuffer, writeConfig } from './repostitch.mjs';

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

  describe('--version and -v flags', () => {
    it('prints package.json version and exits 0', () => {
      const pkgPath = path.resolve(import.meta.dirname, '..', 'package.json');
      const cliPath = path.resolve(import.meta.dirname, 'repostitch.mjs');
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version: string };

      for (const flag of ['--version', '-v']) {
        const res = spawnSync(process.execPath, [cliPath, flag], { encoding: 'utf8' });
        expect(res.status).toBe(0);
        expect(res.stdout.trim()).toBe(`repostitch v${pkg.version}`);
      }
    });
  });
});
