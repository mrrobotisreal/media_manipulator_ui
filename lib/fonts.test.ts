/**
 * MM159: the fonts are self-hosted with next/font/local. Google-hosted next/font
 * fetches from Google during every build, and that fetch failing broke Vercel
 * builds on 2026-11-30, so it must never come back in app/ or lib/.
 */
// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const SOURCE = /\.(?:[cm]?[jt]sx?|css)$/;
// Built from parts so this file does not match its own scan.
const GOOGLE_FONT_MODULE = ['next', 'font', 'google'].join('/');
const LEGACY_MODULE = `@${GOOGLE_FONT_MODULE}`; // the pre-13.2 @next/font package
const GOOGLE_FONT_IMPORT = new RegExp(`['"\`](?:${LEGACY_MODULE}|${GOOGLE_FONT_MODULE})(?:/[^'"\`]*)?['"\`]`);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : sourceFiles(path);
    return SOURCE.test(name) ? [path] : [];
  });
}

/** Files under `dirs` (relative to the repo root) that import Google-hosted next/font. */
export function googleFontImports(dirs: string[], read = (p: string) => readFileSync(p, 'utf8')): string[] {
  return dirs
    .flatMap((d) => sourceFiles(join(ROOT, d)))
    .filter((p) => GOOGLE_FONT_IMPORT.test(read(p)))
    .map((p) => relative(ROOT, p));
}

describe('MM159 self-hosted fonts', () => {
  it('nothing in app/ or lib/ imports next/font/google', () => {
    expect(googleFontImports(['app', 'lib'])).toEqual([]);
  });

  it('the guard catches every import form (fixture)', () => {
    const forms = [
      `import { Inter } from '${GOOGLE_FONT_MODULE}';`,
      `import { Inter } from "${GOOGLE_FONT_MODULE}"`,
      `const f = require('${GOOGLE_FONT_MODULE}');`,
      `await import(\`${GOOGLE_FONT_MODULE}\`)`,
      `vi.mock('${GOOGLE_FONT_MODULE}', () => ({}))`,
      `import { Inter } from '${LEGACY_MODULE}';`,
      `import x from '${GOOGLE_FONT_MODULE}/target.css';`,
    ];
    for (const src of forms) expect(GOOGLE_FONT_IMPORT.test(src), src).toBe(true);
    expect(GOOGLE_FONT_IMPORT.test(`import localFont from 'next/font/local';`)).toBe(false);
    // The scanner flags a file whose contents import it.
    expect(googleFontImports(['lib'], (p) => (p.endsWith('fonts.ts') ? forms[0] : ''))).toEqual(['lib/fonts.ts']);
  });

  it('lib/fonts.ts loads every face from a woff2 file in app/fonts/ that exists', () => {
    const src = readFileSync(join(ROOT, 'lib', 'fonts.ts'), 'utf8');
    expect(src).toContain(`from 'next/font/local'`);
    const files = [...src.matchAll(/src: '\.\.\/app\/fonts\/([\w-]+\.woff2)'/g)].map((m) => m[1]);
    // Inter: 7 subsets; JetBrains Mono: 6 (Google ships no greek-ext for it).
    expect(files).toHaveLength(13);
    for (const f of files) expect(existsSync(join(ROOT, 'app', 'fonts', f)), f).toBe(true);
  });

  it('only the latin face of each family is preloaded and carries the size-adjust fallback', () => {
    const src = readFileSync(join(ROOT, 'lib', 'fonts.ts'), 'utf8');
    const calls = src.split('localFont({').slice(1);
    const primary = calls.filter((c) => c.includes("adjustFontFallback: 'Arial'"));
    expect(primary.map((c) => /src: '[^']+\/([\w-]+)\.woff2'/.exec(c)![1])).toEqual(['inter-latin', 'jetbrains-mono-latin']);
    for (const c of primary) expect(c).not.toContain('preload: false');
    for (const c of calls.filter((c) => !primary.includes(c))) {
      expect(c).toContain('preload: false');
      expect(c).toContain('adjustFontFallback: false');
    }
    expect(src).toContain("variable: '--font-inter',");
    expect(src).toContain("variable: '--font-jetbrains-mono',");
  });

  it("every subset declares its family as the primary const's name, so the faces merge into the family the CSS variable names", () => {
    // Turbopack builds the CSS variable's family from the const name but writes
    // the declared `font-family` into each @font-face; they must agree.
    const src = readFileSync(join(ROOT, 'lib', 'fonts.ts'), 'utf8');
    const calls = [...src.matchAll(/const (\w+) = localFont\(\{[\s\S]*?src: '[^']+\/([\w-]+)-[a-z-]+?\.woff2'[\s\S]*?prop: 'font-family', value: '([^']+)'/g)];
    expect(calls).toHaveLength(13);
    for (const [, name, file, family] of calls) {
      const expected = file.startsWith('jetbrains-mono') ? 'jetbrainsMono' : 'inter';
      expect(family, name).toBe(expected);
    }
    expect(src).toMatch(/export const inter = localFont/);
    expect(src).toMatch(/export const jetbrainsMono = localFont/);
  });
});

describe('MM159 font licences (content/licenses.ts)', () => {
  it.each([
    ['inter', 'Inter-OFL.txt'],
    ['jetbrains-mono', 'JetBrainsMono-OFL.txt'],
  ])('%s is listed as OFL-1.1 with the copyright line from the licence shipped in app/fonts/', async (name, file) => {
    const { LICENSES } = await import('@/content/licenses');
    const entry = LICENSES.find((l) => l.name === name);
    expect(entry).toMatchObject({ kind: 'font', license: 'OFL-1.1', embeddedInExports: false });
    const text = readFileSync(join(ROOT, 'app', 'fonts', file), 'utf8');
    expect(text).toContain(entry!.copyright);
    expect(text).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });
});
