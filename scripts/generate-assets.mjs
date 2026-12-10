#!/usr/bin/env node
/**
 * Rasterize the brand SVGs into the PNG sizes that social platforms, PWA
 * manifests, and iOS home screens require. SVG is great for the source, but
 * Facebook, X, LinkedIn, and iOS will not accept it for share cards or icons.
 *
 * Requires @resvg/resvg-js (devDependency).
 *
 *   npm run assets
 */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');

/** @type {Array<{ source: string; out: string; width: number; height: number }>} */
const TARGETS = [
  { source: 'og.svg', out: 'og.png', width: 1200, height: 630 },
  { source: 'favicon.svg', out: 'icon-192.png', width: 192, height: 192 },
  { source: 'favicon.svg', out: 'icon-512.png', width: 512, height: 512 },
  { source: 'favicon.svg', out: 'apple-touch-icon.png', width: 180, height: 180 },
];

async function render({ source, out, width, height }) {
  const svg = await readFile(join(PUBLIC, source), 'utf8');
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    background: '#08080c',
  });
  const png = resvg.render().asPng();
  await writeFile(join(PUBLIC, out), png);
  console.log(`  ${out.padEnd(24)} ${width}×${height}  ${(png.length / 1024).toFixed(1)} kB`);
}

async function main() {
  console.log('Generating raster assets from public/*.svg');
  for (const target of TARGETS) {
    await render(target);
  }
  console.log('Done.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
