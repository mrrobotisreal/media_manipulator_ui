#!/usr/bin/env node
/**
 * MM221: stages the harfbuzzjs text shaper under public/harfbuzzjs/<v>/ so Aperture's Compose mode
 * loads it as plain static files, only when a text layer needs shaping (the jassub pattern,
 * scripts/gen-jassub-assets.mjs): the package's Emscripten glue finds its WASM with
 * `new URL("harfbuzz.wasm", import.meta.url)` and has a Node-only `import("module")` branch, which
 * Next's bundler would otherwise try to resolve and chunk.
 *
 *   public/harfbuzzjs/<v>/harfbuzz.mjs   esbuild bundle of harfbuzzjs/dist/index.mjs (ESM, browser)
 *   public/harfbuzzjs/<v>/harfbuzz.wasm  copied byte for byte
 *   public/harfbuzzjs/<v>/LICENSE        the package's MIT licence
 *
 * lib/photo/text/browserText.ts imports harfbuzz.mjs with a bundler-ignored dynamic import. The
 * version folder makes the files immutable (next.config.ts caches /harfbuzzjs/* for a year).
 *
 *   node scripts/gen-photo-text-assets.mjs           (write)
 *   node scripts/gen-photo-text-assets.mjs --check   (exit 1 when stale)
 * lib/photo/text/textAssets.test.ts runs the check.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PKG = join(ROOT, 'node_modules', 'harfbuzzjs');
export const VERSION = JSON.parse(readFileSync(join(PKG, 'package.json'), 'utf8')).version;
export const OUT_DIR = join(ROOT, 'public', 'harfbuzzjs', VERSION);
export const WASM = 'harfbuzz.wasm';

export async function render() {
  const { build } = await import('esbuild');
  const out = await build({
    entryPoints: [join(PKG, 'dist', 'index.mjs')],
    bundle: true,
    minify: true,
    format: 'esm',
    legalComments: 'none',
    target: 'es2022',
    platform: 'browser',
    // The Node-only branch of the glue; never taken in a browser.
    external: ['module'],
    write: false,
    absWorkingDir: ROOT,
    logLevel: 'silent',
  });
  const pkg = JSON.parse(readFileSync(join(PKG, 'package.json'), 'utf8'));
  const banner = `// DO NOT EDIT. harfbuzzjs@${VERSION}, bundled by scripts/gen-photo-text-assets.mjs. License: see LICENSE next to this file.\n`;
  const license = [
    `harfbuzzjs@${VERSION} (${pkg.homepage}), staged unmodified except for bundling.`,
    `npm license field: ${pkg.license}`,
    `(${WASM} is the upstream build of HarfBuzz, copied byte for byte; HarfBuzz is under the "Old MIT" licence)`,
    '',
    readFileSync(join(PKG, 'LICENSE'), 'utf8').replace(/\r\n?/g, '\n').trim(),
    '',
  ].join('\n');
  return { 'harfbuzz.mjs': banner + out.outputFiles[0].text, LICENSE: license };
}

async function main() {
  const files = await render();
  if (process.argv.includes('--check')) {
    let stale = !existsSync(OUT_DIR);
    for (const [name, body] of Object.entries(files)) {
      if (stale) break;
      stale = !existsSync(join(OUT_DIR, name)) || readFileSync(join(OUT_DIR, name), 'utf8') !== body;
    }
    if (!stale) stale = !existsSync(join(OUT_DIR, WASM)) || !readFileSync(join(OUT_DIR, WASM)).equals(readFileSync(join(PKG, 'dist', WASM)));
    if (stale) {
      console.error(`${OUT_DIR} is stale — run node scripts/gen-photo-text-assets.mjs`);
      process.exit(1);
    }
    console.log('harfbuzzjs assets up to date');
    return;
  }
  const parent = join(ROOT, 'public', 'harfbuzzjs');
  if (existsSync(parent)) for (const d of readdirSync(parent)) if (d !== VERSION) rmSync(join(parent, d), { recursive: true });
  mkdirSync(OUT_DIR, { recursive: true });
  for (const [name, body] of Object.entries(files)) writeFileSync(join(OUT_DIR, name), body);
  copyFileSync(join(PKG, 'dist', WASM), join(OUT_DIR, WASM));
  console.log(`wrote ${OUT_DIR}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
