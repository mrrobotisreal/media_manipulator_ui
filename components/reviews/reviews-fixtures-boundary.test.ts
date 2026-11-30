/**
 * MM153: NO FABRICATED REVIEW SHIPS. The fixture reviews (reviews.fixtures.ts) may be imported
 * only by tests and by `*.dev.tsx` local previews, which are routes under `next dev` only
 * (next.config.ts PAGE_EXTENSIONS). A production module importing them fails here.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import { DEV_ONLY_PAGE_EXTENSION, PAGE_EXTENSIONS } from '@/next.config';

const ROOT = join(__dirname, '..', '..');
const SKIP = new Set(['node_modules', '.next', '.git', 'graphify-out', 'public', 'parity-harness', 'e2e']);

function* sources(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name) || name.startsWith('.')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* sources(p);
    else if (/\.(ts|tsx|mts|js|mjs)$/.test(name)) yield p;
  }
}

describe('MM153: fixture reviews stay out of production', () => {
  it('only tests and *.dev.tsx previews import reviews.fixtures', () => {
    const offenders: string[] = [];
    for (const file of sources(ROOT)) {
      const rel = relative(ROOT, file);
      if (rel === 'components/reviews/reviews.fixtures.ts') continue;
      if (/\.test\.(ts|tsx)$/.test(rel) || rel.endsWith(`.${DEV_ONLY_PAGE_EXTENSION}`)) continue;
      if (/reviews\.fixtures['"]/.test(readFileSync(file, 'utf8'))) offenders.push(rel);
    }
    expect(offenders).toEqual([]);
  });

  it('a production build does not treat .dev.tsx as a page extension', () => {
    // Vitest runs with NODE_ENV=test; `next build` with production. Neither includes it.
    expect(process.env.NODE_ENV).not.toBe('development');
    expect(PAGE_EXTENSIONS).toEqual(['tsx', 'ts', 'jsx', 'js']);
  });
});
