import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_MAX_ENTRY_BYTES = 200 * 1024; // 200 KiB hard ceiling for initial index-*.js chunk

function resolveMaxEntryBytes() {
  const raw = process.env.REPOSTITCH_MAX_ENTRY_BYTES;
  if (raw !== undefined && raw !== '') {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      console.error(`[verify-entry-bundle] Invalid REPOSTITCH_MAX_ENTRY_BYTES value: ${raw}`);
      process.exit(1);
    }
    return Math.floor(parsed);
  }
  return DEFAULT_MAX_ENTRY_BYTES;
}

const maxEntryBytes = resolveMaxEntryBytes();
const distDir = path.resolve(process.cwd(), 'dist');
const assetsDir = path.join(distDir, 'assets');
const reportDir = path.resolve(process.cwd(), 'test-results', 'budgets');
const reportPath = path.join(reportDir, 'bundle-budget.json');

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
  { label: 'JSZip', pattern: /\bJSZip\b/ },
  { label: 'jszip', pattern: /\bjszip\b/i },
  { label: 'generativeUiEngine guaranteed styles', pattern: /repostitch-guaranteed-base-styles/ },
];

const violations = [];
const chunks = [];

for (const file of entryChunks) {
  const fullPath = path.join(assetsDir, file);
  const content = fs.readFileSync(fullPath, 'utf8');
  const bytes = Buffer.byteLength(content, 'utf8');
  const sizeKb = Number((bytes / 1024).toFixed(2));
  const limitKb = Number((maxEntryBytes / 1024).toFixed(2));
  chunks.push({ file, bytes, sizeKb, maxEntryBytes, limitKb });
  console.log(`[verify-entry-bundle] Checked ${file} (${bytes} B / ${sizeKb} KiB; limit ${maxEntryBytes} B / ${limitKb} KiB)`);

  if (bytes > maxEntryBytes) {
    violations.push(
      `${file} exceeds entry bundle ceiling: ${bytes} bytes (${sizeKb} KiB) > ${maxEntryBytes} bytes (${limitKb} KiB)`
    );
  }

  for (const rule of forbiddenPatterns) {
    if (rule.pattern.test(content)) {
      violations.push(`${file} contains forbidden symbol/module: ${rule.label}`);
    }
  }
}

fs.mkdirSync(reportDir, { recursive: true });
fs.writeFileSync(
  reportPath,
  JSON.stringify(
    {
      repo: 'repostitch',
      passed: violations.length === 0,
      maxEntryBytes,
      chunks,
      violations,
      timestamp: new Date().toISOString(),
    },
    null,
    2
  ) + '\n',
  'utf8'
);

if (violations.length > 0) {
  console.error('[verify-entry-bundle] Entry bundle regression detected:');
  for (const violation of violations) {
    console.error(`  - ${violation}`);
  }
  process.exit(1);
}

console.log(
  '[verify-entry-bundle] OK — entry chunk is within byte budget and free of @webcontainer/api, jszip, and heavy UI templates.'
);
