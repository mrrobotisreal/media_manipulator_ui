// @vitest-environment node
/**
 * MM221 shaping goldens (design APERTURE_CONTENT_LAYERS.md §6.5 item 1): every
 * case re-shapes to its committed `fixtures/shaping/<case>.json` byte for byte.
 * Bumping harfbuzzjs or bidi-js, changing a font or the shaper fails here until
 * `npm run photo:goldens` regenerates the goldens on purpose (and the API copy).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { shapedTextSchema, textParamsSchema } from '@/lib/photo/photoTypes';
import { shapeCase, GOLDEN_ASPECT } from './goldenText';
import { SHAPING_CASES, shapingBox } from './shapingCases';
import { SHAPING_DIR } from './shapingFixtures';
import { SHAPER_VERSION, shapedIsCurrent } from './shape';

const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'));
const read = (name: string) => readFileSync(join(SHAPING_DIR, `${name}.json`), 'utf8');

describe('shaping goldens', () => {
  it('pins the exact shaper versions the goldens were made with', () => {
    expect(pkg.dependencies.harfbuzzjs).toBe('1.6.4');
    expect(pkg.dependencies['bidi-js']).toBe('1.1.0');
    expect(SHAPER_VERSION).toContain(`harfbuzzjs-${pkg.dependencies.harfbuzzjs}`);
    expect(SHAPER_VERSION).toContain(`bidi-js-${pkg.dependencies['bidi-js']}`);
  });

  it('has one golden per case and about twenty cases', () => {
    const files = readdirSync(SHAPING_DIR).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')).sort();
    expect(files).toEqual(Object.keys(SHAPING_CASES).sort());
    expect(files.length).toBeGreaterThanOrEqual(20);
  });

  for (const [name, c] of Object.entries(SHAPING_CASES)) {
    it(`${name}: re-shapes to the committed golden (${c.note})`, async () => {
      const shaped = await shapeCase(c);
      expect(`${JSON.stringify(shaped)}\n`).toBe(read(name));
      expect(shapedTextSchema.safeParse(shaped).success).toBe(true);
      expect(shapedIsCurrent({ params: textParamsSchema.parse(c.params), box: shapingBox(c), shaped }, c.aspect ?? GOLDEN_ASPECT)).toBe(true);
    });
  }

  it('fallback, direction and clamping cases behave as documented', async () => {
    const fam = (n: string) => (JSON.parse(read(n)) as { fonts: { family: string; weight: number }[] }).fonts.map((f) => f.family);
    expect(fam('hebrew-rtl')).toContain('Noto Sans Hebrew');
    expect(fam('arabic-joining-number')).toContain('Noto Sans Arabic');
    expect(fam('devanagari')).toContain('Noto Sans');
    expect(fam('chinese-fallback')).toContain('Noto Sans SC');
    expect(fam('korean')).toContain('Noto Sans KR');
    expect((JSON.parse(read('no-bold-family')) as { fonts: { weight: number }[] }).fonts[0].weight).toBe(400);
    const emoji = JSON.parse(read('emoji-notdef')) as { glyphs: Record<string, string> };
    expect(Object.keys(emoji.glyphs)).toContain('0:0');
    const wrap = JSON.parse(read('latin-wrap-box')) as { runs: { y0: number }[] };
    expect(new Set(wrap.runs.map((r) => r.y0)).size).toBeGreaterThan(1);
    const upper = JSON.parse(read('uppercase-eszett')) as { runs: { items: unknown[] }[] };
    expect(upper.runs[0].items.length).toBe('STRASSE GRÖSSE'.length);
    const ls = JSON.parse(read('latin-letter-spacing')) as { runs: { items: unknown[] }[] };
    expect(ls.runs[0].items.length).toBe('office spaced'.length);
    const lig = JSON.parse(read('latin-kerning-ligature')) as { runs: { items: unknown[] }[] };
    expect(lig.runs[0].items.length).toBeLessThan('office AVATAR Wave'.length);
  });

  it('a param change makes the stored outlines stale; colours do not', async () => {
    const c = SHAPING_CASES['latin-kerning-ligature'];
    const shaped = await shapeCase(c);
    const params = textParamsSchema.parse(c.params);
    const box = shapingBox(c);
    expect(shapedIsCurrent({ params: { ...params, text: 'other' }, box, shaped }, GOLDEN_ASPECT)).toBe(false);
    expect(shapedIsCurrent({ params: { ...params, fill: { color: '#123456', alpha: 1 } }, box, shaped }, GOLDEN_ASPECT)).toBe(true);
    expect(shapedIsCurrent({ params, box: { ...box, w: 0.2 }, shaped }, GOLDEN_ASPECT)).toBe(false);
    expect(shapedIsCurrent({ params: { ...params, wrap: 'none' }, box: { ...box, w: 0.2 }, shaped: (await shapeCase({ ...c, params: { ...c.params, wrap: 'none' } })) }, GOLDEN_ASPECT)).toBe(true);
  });
});
