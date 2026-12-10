// @vitest-environment node
/**
 * MM221 decision 4: the photo text fonts are the caption catalogue's TTFs, byte for byte. The
 * manifest and public/fonts/photo/ are what scripts/gen-photo-fonts.mjs writes (from the API's
 * assets/fonts/studio/ when that checkout sits beside this repo, else from the staged copies),
 * every family of PHOTO_TEXT_FAMILIES has its faces (a 700 only where a bold file ships), and
 * every staged file's bytes hash to the manifest's sha256 (the hash the server's conformance check
 * looks fonts up by).
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore - .mjs script without types
import { LICENSES, MANIFEST, OUT_DIR, apiFontsDir, render } from '../../../scripts/gen-photo-fonts.mjs';
import catalog from '@/lib/studio/captions/captionsCatalog.json';
import { PHOTO_TEXT_DEFAULT_FAMILY, PHOTO_TEXT_FAMILIES } from '@/lib/photo/photoTypes';
import { PHOTO_FONT_FACES } from './fontManifest.generated';

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

describe('photo text fonts', () => {
  it('the families are the caption catalogue, in order, with bold where a bold file ships', () => {
    expect(PHOTO_TEXT_FAMILIES.map((f) => f.family)).toEqual(catalog.fonts.map((f) => f.family));
    expect(PHOTO_TEXT_FAMILIES.map((f) => f.bold)).toEqual(catalog.fonts.map((f) => !!f.bold));
    expect(PHOTO_TEXT_FAMILIES.some((f) => f.family === PHOTO_TEXT_DEFAULT_FAMILY)).toBe(true);
    for (const f of PHOTO_TEXT_FAMILIES) {
      expect(PHOTO_FONT_FACES.some((x) => x.family === f.family && x.weight === 400), `${f.family} 400`).toBe(true);
      expect(PHOTO_FONT_FACES.some((x) => x.family === f.family && x.weight === 700), `${f.family} 700`).toBe(f.bold);
    }
  });

  it('every staged file is the manifest bytes (name = sha256-16), plus the two licences and nothing else', () => {
    const names = new Set<string>(readdirSync(OUT_DIR));
    for (const f of PHOTO_FONT_FACES) {
      const buf = readFileSync(join(OUT_DIR, f.file));
      expect(buf.length, f.file).toBe(f.bytes);
      expect(sha(buf), f.file).toBe(f.sha256);
      expect(f.file).toBe(`${f.sha256.slice(0, 16)}.ttf`);
      names.delete(f.file);
    }
    for (const l of LICENSES as string[]) expect(names.delete(l), l).toBe(true);
    expect([...names]).toEqual([]);
  });

  it('is current against the API fonts when that checkout is present (run node scripts/gen-photo-fonts.mjs)', () => {
    const dir = apiFontsDir() as string;
    if (!existsSync(dir) || !readdirSync(dir).some((n) => n.startsWith('inter'))) return;
    const { manifest, files } = render(dir) as { manifest: string; files: Record<string, Buffer> };
    expect(readFileSync(MANIFEST, 'utf8')).toBe(manifest);
    for (const [name, buf] of Object.entries(files)) expect(readFileSync(join(OUT_DIR, name)).equals(buf), name).toBe(true);
  });
});
