import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const srcDir = path.join(repoRoot, 'src');

const ALLOWED_FILES = new Set([
  path.normalize(path.join(srcDir, 'design-system/components/Dialog.tsx')),
]);

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx']);
const TEST_FILE_PATTERN = /\.(test|spec)\.[jt]sx?$/;

// Matches JSX or string attributes like role="dialog", role='dialog', role={"dialog"}, role={'dialog'}
const RAW_DIALOG_ROLE_PATTERN = /\brole\s*=\s*(?:["']dialog["']|\{\s*["']dialog["']\s*\})/g;

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

function collectFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(fullPath, out);
      continue;
    }
    if (!SOURCE_EXTENSIONS.has(path.extname(entry.name))) continue;
    if (TEST_FILE_PATTERN.test(entry.name)) continue;
    out.push(path.normalize(fullPath));
  }
  return out;
}

const files = collectFiles(srcDir);
const violations = [];

for (const filePath of files) {
  if (ALLOWED_FILES.has(filePath)) continue;
  const raw = fs.readFileSync(filePath, 'utf8');
  const sanitized = stripComments(raw);
  const lines = sanitized.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    RAW_DIALOG_ROLE_PATTERN.lastIndex = 0;
    if (RAW_DIALOG_ROLE_PATTERN.test(lines[i])) {
      violations.push({
        file: path.relative(repoRoot, filePath),
        line: i + 1,
        snippet: raw.split('\n')[i]?.trim() ?? '',
      });
    }
  }
}

if (violations.length > 0) {
  console.error(
    'Dialog primitive guard failed: raw role="dialog" found outside src/design-system/components/Dialog.tsx.'
  );
  for (const violation of violations) {
    console.error(`  - ${violation.file}:${violation.line}  ${violation.snippet}`);
  }
  console.error('Use the shared Dialog primitive from src/design-system instead.');
  process.exit(1);
}

console.log(
  `Dialog primitive guard passed (${files.length} source files checked; role="dialog" restricted to src/design-system/components/Dialog.tsx).`
);
