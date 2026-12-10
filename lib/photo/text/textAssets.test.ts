// @vitest-environment node
/**
 * MM221: the staged harfbuzzjs shaper (public/harfbuzzjs/<v>/) is exactly what
 * scripts/gen-photo-text-assets.mjs builds from the pinned dependency, its version is the loader's
 * and the shaper key's, and nothing in the app's import graph pulls harfbuzzjs into a Next chunk
 * (browserText.ts loads it by URL; only the Node-side golden helpers import the package).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore - .mjs script without types
import { OUT_DIR, VERSION, WASM, render } from '../../../scripts/gen-photo-text-assets.mjs';
import { HARFBUZZJS_VERSION } from './browserText';
import { SHAPER_VERSION } from './shape';

const ROOT = process.cwd();

describe('harfbuzzjs staged assets', () => {
  it('match the pinned dependency (run node scripts/gen-photo-text-assets.mjs)', async () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    expect(VERSION).toBe(HARFBUZZJS_VERSION);
    expect(pkg.dependencies.harfbuzzjs).toBe(HARFBUZZJS_VERSION);
    expect(SHAPER_VERSION).toContain(`harfbuzzjs-${HARFBUZZJS_VERSION}`);
    expect(SHAPER_VERSION).toContain(`bidi-js-${pkg.dependencies['bidi-js']}`);
    const files = (await render()) as Record<string, string>;
    for (const [name, body] of Object.entries(files)) expect(readFileSync(join(OUT_DIR, name), 'utf8'), name).toBe(body);
    expect(readFileSync(join(OUT_DIR, WASM)).equals(readFileSync(join(ROOT, 'node_modules', 'harfbuzzjs', 'dist', WASM)))).toBe(true);
    expect(readdirSync(join(ROOT, 'public', 'harfbuzzjs'))).toEqual([HARFBUZZJS_VERSION]);
  });

  it('is never imported by app code (lazy: loaded by URL only)', () => {
    const offenders: string[] = [];
    const nodeOnly = ['lib/photo/text/nodeFaces.ts', 'lib/photo/text/shape.ts'];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) {
          if (!['node_modules', '.next', 'graphify-out'].includes(e.name)) walk(p);
        } else if (/\.(ts|tsx|mjs)$/.test(e.name) && !/\.test\./.test(e.name) && !nodeOnly.some((n) => p.endsWith(n))) {
          if (/from ['"]harfbuzzjs['"]|import\(['"]harfbuzzjs['"]\)|require\(['"]harfbuzzjs/.test(readFileSync(p, 'utf8'))) offenders.push(p.slice(ROOT.length + 1));
        }
      }
    };
    for (const d of ['app', 'components', 'lib', 'views']) walk(join(ROOT, d));
    expect(offenders).toEqual([]);
    // shape.ts takes HarfBuzz's types only.
    expect(readFileSync(join(ROOT, 'lib/photo/text/shape.ts'), 'utf8')).toMatch(/import type \{[^}]+\} from 'harfbuzzjs'/);
  });
});
