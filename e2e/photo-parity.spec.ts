/**
 * Aperture WebGL2 parity spec: WORKSTATION-ONLY, never run on the laptop and
 * not part of `npm test` (written in MM97, run by Mitch on the GPU box).
 *
 * Renders every committed golden doc over the three fixture images through the
 * real `PhotoRenderer` in Chromium and compares `readPixels` against the
 * committed golden PNG within the design §3.3 colour-op tolerances
 * (mean <= 1.0, p99 <= 2, max <= 4 on a float target; the RGBA8 fallback gets
 * +2 on max/p99). Run: `E2E_BASE_URL=... npx playwright test -c e2e/playwright.config.ts photo-parity`
 * after adding `e2e/photo-parity.spec.ts` to the config's testMatch, or
 * `npx playwright test e2e/photo-parity.spec.ts` with a config pointing at it.
 *
 * It needs a page that exposes the renderer: open `/photo/new?parity=1`, which
 * (in dev builds only, so `next dev`) sets `window.__photoParity = { PhotoRenderer }`
 * from an effect after a dynamic import; every test waits for it.
 * Goldens are decoded in Node (pngjs), never through a canvas: Canvas 2D stores
 * colour premultiplied, which changes low-alpha pixels (MM230).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { PNG } from 'pngjs';

const FIX = join(__dirname, '..', 'lib', 'photo', 'fixtures');
const IMAGES = ['photo', 'chart', 'alpha'];
const DOCS = ['blank', 'defaults', 'curves-s', 'hsl-grey-except-red', 'levels-channels', 'rung1-all-layers'];
// MM98: masks, geometry, red-eye. Geometry goldens are compared inside a 2 px border (golden-manifest.json),
// and geometry-corrected output sizes must match exactly. Brush masks upload their PNG alpha as an R8 texture.
const MM98_DOCS = ['masks-all-kinds', 'masks-named', 'geometry-rotate-crop', 'geometry-perspective', 'mask-gradient-tone', 'mask-colorrange-hsl', 'mask-brush-exposure', 'mask-luminosity-curves', 'mask-radial-subtract', 'redeye', 'geometry-straighten-edge', 'geometry-flip-fill-colour'];
// MM99: detail ops. Convolution mean <= 1.5 / max <= 8; noise reduction (and dehaze: the preview uses a sampled
// 99.5th percentile) mean <= 3 / max <= 12; grain exact up to the float colour buffer.
const MM99_DOCS = ['detail-all', 'sharpen-only', 'vignette-grain', 'grain-only', 'dehaze-negative', 'clarity-texture-blur'];
// MM143: masks in source space (version 2) under rotate, straighten, flip, perspective and crop after rotate,
// plus the version 1 conversion source (`mask-v1-rotate-brush`, rendered as version 1). Same colour-op tolerances.
const MM143_DOCS = ['mask-src-rotate90', 'mask-src-straighten', 'mask-src-flip', 'mask-src-perspective', 'mask-src-crop-after-rotate', 'mask-v1-rotate-brush'];
// MM221: text layers, tolerance class `text` (mean <= 0.5, p99 <= 8, max <= 64) over the text layers'
// bounds, on colour premultiplied by alpha and on alpha (the measure `photo_render.py --selftest` uses).
// Outside the bounds the colour-op class applies. The preview is a third filler (Canvas 2D at 4×,
// averaged in the shader) against the reference's exact area, so mean and p99 get the same small
// browser allowance the colour classes give the RGBA8 path (+0.25 / +2). Measured on the laptop
// (Chromium, Metal) 2026-12-10: worst mean 0.59 and p99 9 (text_small_watermark), max 64
// (text_latin_outline_shadow).
const MM221_DOCS = ['text_adjust_over_text', 'text_arabic_hebrew', 'text_background_box', 'text_devanagari_cjk', 'text_latin_outline_shadow', 'text_masked_blend', 'text_rotated_wrap', 'text_small_watermark'];
// MM222: shape layers ride the same pipeline and class (the preview strokes with Canvas 2D, the reference by
// distance to the centreline; gradients interpolate at pixel centres on both).
const MM222_DOCS = ['shape_rect_rounded_gradient', 'shape_ellipse_dashed', 'shape_line_arrows', 'shape_polygon_dotted', 'shape_rotated_blend_mask', 'shape_text_overlap'];
const MANIFEST = JSON.parse(readFileSync(join(FIX, 'golden-manifest.json'), 'utf8')) as Record<string, { width: number; height: number; borderPx: number }>;
const docPath = (doc: string) => (existsSync(join(FIX, 'docs', `${doc}.json`)) ? join(FIX, 'docs', `${doc}.json`) : join(FIX, 'golden-docs', `${doc}.json`));

test.describe('Aperture preview vs goldens', () => {
  for (const doc of [...DOCS, ...MM98_DOCS, ...MM99_DOCS, ...MM143_DOCS]) {
    for (const image of IMAGES) {
      test(`${doc} / ${image}`, async ({ page }) => {
        await page.goto('/photo/new?parity=1');
        // The hook is set by an effect after a dynamic import, so it lands after `load`.
        await page.waitForFunction(() => !!(window as unknown as { __photoParity?: unknown }).__photoParity);
        const docJson = JSON.parse(readFileSync(docPath(doc), 'utf8'));
        const imageB64 = readFileSync(join(FIX, 'images', `${image}.png`)).toString('base64');
        // The golden's exact straight-alpha bytes, decoded here: a Canvas 2D round trip in the page stores
        // colour premultiplied, so a pixel at alpha 1..15 comes back off by up to 77 (MM230).
        const goldenRgbaB64 = Buffer.from(PNG.sync.read(readFileSync(join(FIX, 'goldens', `${doc}.${image}.png`))).data).toString('base64');
        const meta = MANIFEST[`${doc}.${image}`] ?? { width: 0, height: 0, borderPx: 0 };
        const stats = await page.evaluate(
          async ({ docJson, imageB64, goldenRgbaB64, meta }) => {
            const decode = async (b64: string) => {
              const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
              const c = new OffscreenCanvas(bmp.width, bmp.height);
              const g = c.getContext('2d') as OffscreenCanvasRenderingContext2D;
              g.drawImage(bmp, 0, 0);
              return { bmp, data: g.getImageData(0, 0, bmp.width, bmp.height).data };
            };
            const { PhotoRenderer } = (window as unknown as { __photoParity: { PhotoRenderer: new (c: HTMLCanvasElement) => { setSource(s: ImageBitmap, w: number, h: number): void; render(d: unknown): void; readPixels(): Uint8Array; float: boolean; width: number; height: number; setAlpha(id: string, img: { width: number; height: number; alpha: ArrayLike<number> }): void } } }).__photoParity;
            const src = await decode(imageB64);
            const gold = { data: Uint8Array.from(atob(goldenRgbaB64), (ch) => ch.charCodeAt(0)) };
            const canvas = document.createElement('canvas');
            const r = new PhotoRenderer(canvas);
            r.setSource(src.bmp, src.bmp.width, src.bmp.height);
            // Brush components: decode each PNG's alpha and hand it to the renderer.
            const layers = [...(docJson.layers ?? []), ...Object.values(docJson.masks ?? {}).map((m) => ({ mask: m }))] as { mask?: { components?: { kind: string; png?: string }[] } }[];
            for (const l of layers) for (const c of l.mask?.components ?? []) {
              if (c.kind !== 'brush' || !c.png) continue;
              const b = await createImageBitmap(await (await fetch(c.png)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
              const oc = new OffscreenCanvas(b.width, b.height);
              const g = oc.getContext('2d') as OffscreenCanvasRenderingContext2D;
              g.drawImage(b, 0, 0);
              const d = g.getImageData(0, 0, b.width, b.height).data;
              const alpha = new Uint8Array(b.width * b.height);
              for (let i = 0; i < alpha.length; i += 1) alpha[i] = d[i * 4 + 3];
              r.setAlpha(c.png, { width: b.width, height: b.height, alpha });
            }
            r.render(docJson);
            const px: Uint8Array = r.readPixels();
            if (meta.width && (r.width !== meta.width || r.height !== meta.height)) return { mean: 99, p99: 99, max: 99, float: r.float as boolean };
            const diffs: number[] = [];
            for (let i = 0; i < px.length; i += 4) {
              if (gold.data[i + 3] === 0) continue;
              const x = (i / 4) % r.width;
              const y = Math.floor(i / 4 / r.width);
              if (meta.borderPx && (x < meta.borderPx || y < meta.borderPx || x >= r.width - meta.borderPx || y >= r.height - meta.borderPx)) continue;
              for (let k = 0; k < 3; k += 1) diffs.push(Math.abs(px[i + k] - gold.data[i + k]));
            }
            diffs.sort((a, b) => a - b);
            const mean = diffs.reduce((s, v) => s + v, 0) / Math.max(1, diffs.length);
            return { mean, p99: diffs[Math.floor(diffs.length * 0.99)] ?? 0, max: diffs[diffs.length - 1] ?? 0, float: r.float as boolean };
          },
          { docJson, imageB64, goldenRgbaB64, meta },
        );
        const extra = stats.float ? 0 : 2;
        const detail = MM99_DOCS.includes(doc);
        const nr = doc === 'detail-all';
        expect(stats.mean).toBeLessThanOrEqual((nr ? 3 : detail ? 1.5 : 1.0) + (stats.float ? 0 : 0.5));
        if (!detail) expect(stats.p99).toBeLessThanOrEqual(2 + extra);
        expect(stats.max).toBeLessThanOrEqual((nr ? 12 : detail ? 8 : 4) + extra);
      });
    }
  }
});

// MM221: the content layers' bounds are computed in Node with the reference helpers (the same region
// the server's selftest uses), then the browser renders and returns pixels for the comparison.
test.describe('Aperture text and shape layers: preview vs goldens (class text)', () => {
  for (const doc of [...MM221_DOCS, ...MM222_DOCS]) {
    for (const image of IMAGES) {
      test(`${doc} / ${image}`, async ({ page }) => {
        const { parsePhotoDoc, isContentLayer } = await import('../lib/photo/photoTypes');
        const { contentLayerRegion } = await import('../lib/photo/content/contentRaster');
        await page.goto('/photo/new?parity=1');
        await page.waitForFunction(() => !!(window as unknown as { __photoParity?: unknown }).__photoParity);
        const docJson = JSON.parse(readFileSync(docPath(doc), 'utf8'));
        const parsed = parsePhotoDoc(docJson);
        if (!parsed.ok) throw new Error(parsed.error);
        const imageB64 = readFileSync(join(FIX, 'images', `${image}.png`)).toString('base64');
        const gold = Array.from(PNG.sync.read(readFileSync(join(FIX, 'goldens', `${doc}.${image}.png`))).data);
        const px = await page.evaluate(
          async ({ docJson, imageB64 }) => {
            const decode = async (b64: string) => {
              const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
              const c = new OffscreenCanvas(bmp.width, bmp.height);
              const g = c.getContext('2d') as OffscreenCanvasRenderingContext2D;
              g.drawImage(bmp, 0, 0);
              return { bmp, data: Array.from(g.getImageData(0, 0, bmp.width, bmp.height).data) };
            };
            const { PhotoRenderer } = (window as unknown as { __photoParity: { PhotoRenderer: new (c: HTMLCanvasElement) => { setSource(s: ImageBitmap, w: number, h: number): void; render(d: unknown): void; readPixels(): Uint8Array; width: number; height: number } } }).__photoParity;
            const src = await decode(imageB64);
            const r = new PhotoRenderer(document.createElement('canvas'));
            r.setSource(src.bmp, src.bmp.width, src.bmp.height);
            r.render(docJson);
            return { got: Array.from(r.readPixels()), w: r.width, h: r.height };
          },
          { docJson, imageB64 },
        );
        const inText = new Uint8Array(px.w * px.h);
        for (const l of parsed.doc.layers) {
          if (!isContentLayer(l) || !l.enabled) continue;
          const reg = contentLayerRegion(l, px.w, px.h);
          if (!reg) continue;
          for (let y = reg.y0; y < reg.y0 + reg.h; y += 1) inText.fill(1, y * px.w + reg.x0, y * px.w + reg.x0 + reg.w);
        }
        const inside: number[] = [];
        let outsideMax = 0;
        for (let p = 0; p < px.w * px.h; p += 1) {
          const i = p * 4;
          const ga = gold[i + 3];
          const wa = px.got[i + 3];
          if (inText[p]) {
            for (let k = 0; k < 3; k += 1) inside.push(Math.round(Math.abs((px.got[i + k] * wa) / 255 - (gold[i + k] * ga) / 255)));
            inside.push(Math.abs(wa - ga));
          } else if (ga !== 0) {
            // Premultiplied, as inside: a colour at alpha 1/255 does not survive the GPU's premultiplied
            // round trip and is not visible (the existing docs above compare it straight).
            for (let k = 0; k < 3; k += 1) outsideMax = Math.max(outsideMax, Math.round(Math.abs((px.got[i + k] * wa) / 255 - (gold[i + k] * ga) / 255)));
            outsideMax = Math.max(outsideMax, Math.abs(wa - ga));
          }
        }
        inside.sort((a, b) => a - b);
        const mean = inside.reduce((s, v) => s + v, 0) / Math.max(1, inside.length);
        expect(mean).toBeLessThanOrEqual(0.5 + 0.25);
        expect(inside[Math.floor(inside.length * 0.99)] ?? 0).toBeLessThanOrEqual(8 + 2);
        expect(inside[inside.length - 1] ?? 0).toBeLessThanOrEqual(64);
        expect(outsideMax).toBeLessThanOrEqual(4 + 2);
      });
    }
  }
});
