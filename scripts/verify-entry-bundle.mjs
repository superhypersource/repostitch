import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');
const assetsDir = path.join(distDir, 'assets');

if (!fs.existsSync(assetsDir)) {
  console.error(`[verify-entry-bundle] Missing build output directory: ${assetsDir}`);
  process.exit(1);
}

const entryChunks = fs
  .readdirSync(assetsDir)
  .filter((file) => /^index-.*\.js$/.test(file))
  .sort();

if (entryChunks.length === 0) {
  console.error('[verify-entry-bundle] No initial index-*.js entry chunk found in dist/assets');
  process.exit(1);
}

const forbiddenPatterns = [
  { label: '@webcontainer/api runtime (WEBCONTAINER_API_IFRAME_URL)', pattern: /WEBCONTAINER_API_IFRAME_URL/ },
  {
    label: '@webcontainer/api singleton guard',
    pattern: /Only a single WebContainer instance can be booted/,
  },
  {
    label: 'webcontainer.ts boot runtime',
    pattern: /\[webcontainer\] Booting browser Node\.js kernel/,
  },
  { label: '@xterm/xterm', pattern: /@xterm\/xterm|xterm-viewport|xterm-screen/ },
  { label: '@xterm/addon-fit', pattern: /@xterm\/addon-fit|FitAddon/ },
  { label: 'JSZip', pattern: /\bJSZip\b/ },
  { label: 'jszip', pattern: /\bjszip\b/i },
  { label: 'generativeUiEngine guaranteed styles', pattern: /repostitch-guaranteed-base-styles/ },
];

const violations = [];

for (const file of entryChunks) {
  const fullPath = path.join(assetsDir, file);
  const content = fs.readFileSync(fullPath, 'utf8');
  const sizeKb = (Buffer.byteLength(content, 'utf8') / 1024).toFixed(2);
  console.log(`[verify-entry-bundle] Checked ${file} (${sizeKb} kB)`);

  for (const rule of forbiddenPatterns) {
    if (rule.pattern.test(content)) {
      violations.push(`${file} contains forbidden symbol/module: ${rule.label}`);
    }
  }
}

if (violations.length > 0) {
  console.error('[verify-entry-bundle] Entry bundle regression detected:');
  for (const violation of violations) {
    console.error(`  - ${violation}`);
  }
  process.exit(1);
}

console.log('[verify-entry-bundle] OK — entry chunk is free of @webcontainer/api, jszip, and heavy UI templates.');
