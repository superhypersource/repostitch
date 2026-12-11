import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();

function listTsxFiles(relDir) {
  const fullDir = path.join(rootDir, relDir);
  if (!fs.existsSync(fullDir)) return [];
  return fs
    .readdirSync(fullDir)
    .filter((file) => file.endsWith('.tsx') && !file.endsWith('.test.tsx'))
    .sort()
    .map((file) => path.join(relDir, file));
}

const modalFiles = listTsxFiles('src/components/modals');
const workspaceFiles = ['src/pages/WorkspacePage.tsx', ...listTsxFiles('src/components/workspace')];
const targetFiles = [...workspaceFiles, ...modalFiles];

const violations = [];

function findMatches(content, regex) {
  const lines = content.split('\n');
  const hits = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (regex.test(lines[i])) {
      hits.push({ line: i + 1, text: lines[i].trim() });
    }
  }
  return hits;
}

for (const relPath of targetFiles) {
  const fullPath = path.join(rootDir, relPath);
  if (!fs.existsSync(fullPath)) {
    violations.push(`${relPath}: expected file does not exist`);
    continue;
  }

  const content = fs.readFileSync(fullPath, 'utf8');
  const isModal = relPath.startsWith('src/components/modals/');

  for (const hit of findMatches(content, /material-symbols-/)) {
    violations.push(
      `${relPath}:${hit.line} uses Material Symbols class ("material-symbols-*") — use <Icon> from src/design-system instead`
    );
  }

  for (const hit of findMatches(content, /<button\b/)) {
    violations.push(
      `${relPath}:${hit.line} uses raw <button> element — use Button, IconButton, or Card from src/design-system instead`
    );
  }

  if (isModal) {
    for (const hit of findMatches(content, /\bfixed\s+inset-0\b/)) {
      violations.push(
        `${relPath}:${hit.line} uses raw "fixed inset-0" modal overlay — use Dialog from src/design-system instead`
      );
    }
  }

  if (!/from\s+['"][^'"]*design-system(?:\/[^'"]*)?['"]/.test(content)) {
    violations.push(`${relPath}: does not import any primitive or token from src/design-system`);
  }
}

for (const globalAsset of ['index.html', 'src/index.css']) {
  const fullPath = path.join(rootDir, globalAsset);
  if (!fs.existsSync(fullPath)) continue;
  const content = fs.readFileSync(fullPath, 'utf8');
  for (const hit of findMatches(content, /material-symbols-|Material\+Symbols/i)) {
    violations.push(
      `${globalAsset}:${hit.line} references Material Symbols font/styles — icon glyphs should come from src/design-system`
    );
  }
}

if (violations.length > 0) {
  console.error('[verify-design-system] Design system hygiene violations detected:');
  for (const violation of violations) {
    console.error(`  - ${violation}`);
  }
  process.exit(1);
}

console.log(
  `[verify-design-system] OK — verified ${targetFiles.length} workspace & modal files (0 raw <button>, 0 raw modal overlays, 0 Material Symbols).`
);
