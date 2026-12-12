#!/usr/bin/env node
/**
 * Generate THIRD_PARTY_NOTICES.md from package-lock.json.
 *
 * Reading the lockfile (not node_modules) keeps the output identical on
 * Windows, macOS and Linux CI: the lock records every platform-specific
 * optional dependency, while an install only materializes one platform.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const ROOT = process.cwd();
const LOCK = join(ROOT, 'package-lock.json');
const OUT = join(ROOT, 'THIRD_PARTY_NOTICES.md');

function packageName(path, meta) {
  if (typeof meta.name === 'string' && meta.name) return meta.name;
  const marker = 'node_modules/';
  return path.slice(path.lastIndexOf(marker) + marker.length);
}

const LICENSE_ANNOTATIONS = {
  '@webcontainer/api':
    'MIT (JS wrapper); hosted runtime binary is proprietary StackBlitz software (optional opt-in)',
};

async function main() {
  let lock;
  try {
    lock = JSON.parse(await readFile(LOCK, 'utf8'));
  } catch {
    console.error('Could not read package-lock.json. Run `npm install` first.');
    process.exit(1);
  }

  const packages = Object.entries(lock.packages ?? {})
    .filter(([path, meta]) => path.startsWith('node_modules/') && meta?.version)
    .map(([path, meta]) => {
      const name = packageName(path, meta);
      const baseLicense =
        typeof meta.license === 'string' && meta.license ? meta.license : 'UNKNOWN';
      return {
        name,
        version: meta.version,
        license: LICENSE_ANNOTATIONS[name] ?? baseLicense,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));

  const lines = [
    '# Third-Party Notices',
    '',
    'Generated from `package-lock.json` by `npm run licenses`.',
    '',
    'RepoStitch itself is MIT licensed. The following dependencies retain their',
    'own licenses. This file is informational; each package ships its full text.',
    '',
    '| Package | Version | License |',
    '| --- | --- | --- |',
  ];

  for (const pkg of packages) {
    lines.push(`| ${pkg.name} | ${pkg.version} | ${pkg.license} |`);
  }

  lines.push('');
  await writeFile(OUT, lines.join('\n'), 'utf8');
  console.log(`Wrote THIRD_PARTY_NOTICES.md (${packages.length} packages).`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
