/**
 * Node-only (tests, the golden script): the text engines from the npm
 * packages and a face provider reading the staged TTFs in public/fonts/photo/
 * (the same bytes the browser fetches). Never imported by app code.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PHOTO_FONT_FACES } from './fontManifest.generated';
import { loadFace, type FaceProvider, type LoadedFace, type TextEngines } from './shape';

const FONT_DIR = join(__dirname, '..', '..', '..', 'public', 'fonts', 'photo');

let engines: Promise<TextEngines> | null = null;
export function nodeEngines(): Promise<TextEngines> {
  engines ??= (async () => {
    const hb = await import('harfbuzzjs');
    const bidiFactory = (await import('bidi-js')).default as unknown as () => TextEngines['bidi'];
    return { hb, bidi: bidiFactory() };
  })();
  return engines;
}

/** Every face loaded eagerly (tests are small; the browser loads per family on demand). */
export async function nodeFaceProvider(): Promise<FaceProvider> {
  const { hb } = await nodeEngines();
  const cache = new Map<string, LoadedFace>();
  return (family, weight) => {
    const meta = PHOTO_FONT_FACES.find((f) => f.family === family && f.weight === weight) ?? PHOTO_FONT_FACES.find((f) => f.family === family && f.weight === 400);
    if (!meta) return null;
    const k = `${meta.family}|${meta.weight}`;
    let hit = cache.get(k);
    if (!hit) {
      hit = loadFace(hb, meta, readFileSync(join(FONT_DIR, meta.file)));
      cache.set(k, hit);
    }
    return hit;
  };
}
