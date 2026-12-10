/**
 * The text engines in the browser (MM221, design APERTURE_CONTENT_LAYERS.md §6.2, §6.4). Loaded
 * lazily the first time Compose mode needs to shape: harfbuzzjs from the staged
 * public/harfbuzzjs/<v>/ (scripts/gen-photo-text-assets.mjs; a bundler-ignored dynamic import, so
 * none of it is in a Next chunk), bidi-js as a lazy chunk, and the font files from
 * public/fonts/photo/ one face at a time, each checked against the manifest's sha256 before
 * HarfBuzz sees it (the server's conformance check compares outlines with the same bytes).
 *
 * `shapeLayerParams` is synchronous over what is loaded; when a face is missing it answers
 * `missing`, `ensureFaces` fetches them, and the caller shapes again (the editor's text panel and
 * the save path do this).
 */
import type { ContentBox, TextParams } from '@/lib/photo/photoTypes';
import { PHOTO_FONT_FACES, type PhotoFontFace } from './fontManifest.generated';
import { sha256Hex } from './sha256';
import { faceMeta, loadFace, shapeText, type FaceProvider, type LoadedFace, type ShapeResult, type TextEngines } from './shape';

/** The staged harfbuzzjs version (must equal package.json's pin; textAssets.test.ts). */
export const HARFBUZZJS_VERSION = '1.6.4';
export const HARFBUZZ_BASE = `/harfbuzzjs/${HARFBUZZJS_VERSION}`;
export const PHOTO_FONT_BASE = '/fonts/photo';

let enginesPromise: Promise<TextEngines> | null = null;
let engines: TextEngines | null = null;
const faces = new Map<string, LoadedFace>();
const pending = new Map<string, Promise<boolean>>();
const faceKey = (m: Pick<PhotoFontFace, 'family' | 'weight'>) => `${m.family}|${m.weight}`;

/** Load harfbuzzjs + bidi-js once (retried after a failure). */
export function loadTextEngines(): Promise<TextEngines> {
  enginesPromise ??= (async () => {
    const hb = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${HARFBUZZ_BASE}/harfbuzz.mjs`)) as TextEngines['hb'];
    const bidiFactory = (await import('bidi-js')).default as unknown as () => TextEngines['bidi'];
    engines = { hb, bidi: bidiFactory() };
    return engines;
  })().catch((e) => {
    enginesPromise = null;
    throw e;
  });
  return enginesPromise;
}

export const textEnginesReady = (): boolean => engines !== null;

/** True when the bytes are the manifest's file (sha256, full hex). */
export function fontBytesMatch(meta: Pick<PhotoFontFace, 'sha256' | 'bytes'>, bytes: Uint8Array): boolean {
  return bytes.length === meta.bytes && sha256Hex(bytes) === meta.sha256;
}

/** Fetch, check and load one face. Resolves false when the file is missing or does not match. */
export function loadFontFace(family: string, weight: 400 | 700, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const meta = faceMeta(family, weight);
  if (!meta) return Promise.resolve(false);
  const k = faceKey(meta);
  if (faces.has(k)) return Promise.resolve(true);
  let p = pending.get(k);
  if (!p) {
    p = (async () => {
      const eng = await loadTextEngines();
      const res = await fetchImpl(`${PHOTO_FONT_BASE}/${meta.file}`);
      if (!res.ok) return false;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (!fontBytesMatch(meta, bytes)) return false;
      faces.set(k, loadFace(eng.hb, meta, bytes));
      return true;
    })()
      .catch(() => false)
      .finally(() => pending.delete(k));
    pending.set(k, p);
  }
  return p;
}

/** Load every face in `missing` (a shape result's list). Resolves true when all loaded. */
export async function ensureFaces(missing: readonly { family: string; weight: 400 | 700 }[], fetchImpl?: typeof fetch): Promise<boolean> {
  const r = await Promise.all(missing.map((m) => loadFontFace(m.family, m.weight, fetchImpl)));
  return r.every(Boolean);
}

/** The face provider over what is loaded (falls back to the family's 400 like `faceMeta`). */
export const browserFaceProvider: FaceProvider = (family, weight) => {
  const meta = faceMeta(family, weight);
  return meta ? faces.get(faceKey(meta)) ?? null : null;
};

/** Shape synchronously with what is loaded; `null` when the engines are not loaded yet. */
export function shapeLayerParams(input: { params: TextParams; box: ContentBox; aspect: number }): ShapeResult | null {
  if (!engines) return null;
  return shapeText(input, engines, browserFaceProvider);
}

/** Load the engines and every face the text needs, then shape (retries once per missing round). */
export async function shapeLayerParamsAsync(input: { params: TextParams; box: ContentBox; aspect: number }, fetchImpl?: typeof fetch): Promise<ShapeResult> {
  await loadTextEngines();
  for (let round = 0; round < 4; round += 1) {
    const r = shapeLayerParams(input) as ShapeResult;
    if (r.ok) return r;
    if (!(await ensureFaces(r.missing, fetchImpl))) return r;
  }
  return shapeLayerParams(input) as ShapeResult;
}

/** Tests: forget loaded faces and engines. */
export function resetBrowserTextForTests(): void {
  enginesPromise = null;
  engines = null;
  faces.clear();
  pending.clear();
}

/** Tests/Node: install engines without the URL import. */
export function setTextEnginesForTests(e: TextEngines): void {
  engines = e;
  enginesPromise = Promise.resolve(e);
}

export { PHOTO_FONT_FACES };
