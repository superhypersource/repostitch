#!/usr/bin/env node
/**
 * Generate THIRD_PARTY_NOTICES.md from installed dependencies.
 * Keeps license attribution honest for releases without adding a dependency.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const ROOT = process.cwd();
const MODULES = join(ROOT, 'node_modules');

async function readManifest(dir) {
  try {
    const raw = await readFile(join(dir, 'package.json'), 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function main() {
  let entries = [];
  try {
    entries = await readdir(MODULES, { withFileTypes: true });
  } catch {
    console.error('No node_modules found. Run `npm install` first.');
    process.exit(1);
  }

  const packages = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;

    if (entry.name.startsWith('@')) {
      const scoped = await readdir(join(MODULES, entry.name), { withFileTypes: true });
      for (const child of scoped) {
        if (!child.isDirectory()) continue;
        const dir = join(MODULES, entry.name, child.name);
        const pkg = await readManifest(dir);
        if (pkg) packages.push(pkg);
      }
    } else {
      const pkg = await readManifest(join(MODULES, entry.name));
      if (pkg) packages.push(pkg);
    }
  }

  packages.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));

  const lines = [
    '# Third-Party Notices',
    '',
    `Generated ${new Date().toISOString().slice(0, 10)} from installed packages.`,
    '',
    'RepoStitch itself is MIT licensed. The following dependencies retain their',
    'own licenses. This file is informational; each package ships its full text.',
    '',
    '| Package | Version | License |',
    '| --- | --- | --- |',
  ];

  for (const pkg of packages) {
    const name = pkg.name ?? 'unknown';
    const version = pkg.version ?? '—';
    const license =
      typeof pkg.license === 'string'
        ? pkg.license
        : Array.isArray(pkg.licenses)
          ? pkg.licenses.map((l) => l.type ?? l).join(', ')
          : 'UNKNOWN';
    lines.push(`| ${name} | ${version} | ${license} |`);
  }

  lines.push('');
  await writeFile(join(ROOT, 'THIRD_PARTY_NOTICES.md'), lines.join('\n'), 'utf8');
  console.log(`Wrote THIRD_PARTY_NOTICES.md (${packages.length} packages).`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
