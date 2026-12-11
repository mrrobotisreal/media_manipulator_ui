/**
 * MM143: masks in source-image space (version 2) stay on the picture through every geometry, and
 * a version 1 document converted on open renders as it did before.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';

import { applyGeometryCPU, geometryOutputPoint, geometrySourcePoint, planGeometry, renderDocCPU, renderMaskCPU, toBytes, type AlphaImage, type FloatImage } from './colorMath';
import { applyCrop, patchGeometry, rotateBy, upgradePhotoDoc } from './geometryOps';
import { GOLDEN_ASSETS, brushAlpha, goldenDocPath, goldenPath, makeBrushPng, readImage } from './goldens';
import { addRedEye, brushToSource, componentToDisplay, componentToSource, displayToSourcePoint, masksToSourceSpace, maskOfLayer, sourceToDisplayPoint, toolFrame } from './maskOps';
import { canonicalPhotoDoc, geometrySchema, newPhotoDoc, parsePhotoDoc, PHOTO_DOC_VERSION, type Geometry, type MaskComponent, type PhotoDoc } from './photoTypes';
import { applyPhotoOps } from '@/lib/assistant/ops/applyPhoto';
import { photoDigest } from '@/lib/assistant/digest/photo';

const W = 64;
const H = 48;
/** A flat grey source: an exposure layer's visible effect is exactly its mask. */
const grey = (w = W, h = H): FloatImage => ({ width: w, height: h, data: new Float32Array(w * h * 4).fill(0.25).map((v, i) => (i % 4 === 3 ? 1 : v)) });

const v2 = (geometry: Partial<Geometry>, mask: unknown, w = W, h = H): PhotoDoc => {
  const r = parsePhotoDoc({ version: 2, source: { width: w, height: h }, geometry, layers: [{ id: 'm', type: 'exposure', params: { ev: 2 }, mask }] });
  if (!r.ok) throw new Error(r.error);
  return r.doc;
};

/** The mask the identity render shows at source pixel (sx, sy) vs the geometry render at that pixel's output position. */
function followsPicture(geometry: Partial<Geometry>, mask: unknown, assets = {}): { checked: number; maxDiff: number } {
  const base = v2({}, mask);
  const moved = v2(geometry, mask);
  const plan = planGeometry(moved.geometry, W, H);
  const m0 = renderMaskCPU(maskOfLayer(base, 'm')!, grey(), assets);
  const img = applyGeometryCPU(grey(), moved.geometry);
  const m1 = renderMaskCPU(maskOfLayer(moved, 'm')!, img, assets, plan);
  let checked = 0;
  let maxDiff = 0;
  for (let j = 0; j < plan.ho; j += 1) {
    for (let i = 0; i < plan.wo; i += 1) {
      const [sx, sy] = geometrySourcePoint(plan, i, j);
      // Only output pixels whose source point is a source pixel centre are compared exactly.
      const fx = sx - 0.5;
      const fy = sy - 0.5;
      if (Math.abs(fx - Math.round(fx)) > 1e-6 || Math.abs(fy - Math.round(fy)) > 1e-6) continue;
      const x = Math.round(fx);
      const y = Math.round(fy);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      checked += 1;
      maxDiff = Math.max(maxDiff, Math.abs(m1[j * plan.wo + i] - m0[y * W + x]));
    }
  }
  return { checked, maxDiff };
}

const RADIAL = { components: [{ kind: 'radial', center: { x: 0.3, y: 0.35 }, rx: 0.15, ry: 0.25, rotate: 20, feather: 0.4 }] };
const GRADIENT = { components: [{ kind: 'gradient', from: { x: 0.1, y: 0.2 }, to: { x: 0.7, y: 0.9 }, feather: 0.1 }] };
const BRUSH_PNG = makeBrushPng(32, 24, (x, y) => Math.max(0, 1 - Math.hypot(x - 9, y - 7) / 6));
const BRUSH = { components: [{ kind: 'brush', png: BRUSH_PNG, width: 32, height: 24 }] };
const ASSETS = { brush: (png: string) => brushAlpha(png) };

describe('version 2: a source-space mask stays on the same picture content (CPU reference)', () => {
  const cases: [string, Partial<Geometry>][] = [
    ['rotate 90', { rotate: 90 }],
    ['rotate -90', { rotate: -90 }],
    ['rotate 180', { rotate: 180 }],
    ['flip H + V', { flipH: true, flipV: true }],
    ['crop', { crop: { x: 0.25, y: 0.125, width: 0.5, height: 0.75 } }],
    ['crop after rotate 90', { rotate: 90, crop: { x: 0.125, y: 0.25, width: 0.75, height: 0.5 } }],
    ['rotate 270 + flip H + crop', { rotate: 270, flipH: true, crop: { x: 0, y: 0.125, width: 1, height: 0.5 } }],
  ];
  for (const [name, g] of cases) {
    it(`${name}: radial, gradient and brush read identically at the moved pixel`, () => {
      for (const [mask, assets] of [[RADIAL, {}], [GRADIENT, {}], [BRUSH, ASSETS]] as const) {
        const r = followsPicture(g, mask, assets);
        expect(r.checked).toBeGreaterThan(100);
        expect(r.maxDiff).toBeLessThan(1e-5);
      }
    });
  }

  it('straighten and perspective: the mask at an output pixel is the mask at its source point', () => {
    for (const g of [{ rotate: 7 }, { rotate: -13.5, crop: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 } }, { perspective: { tl: { x: 0.1, y: 0.05 }, tr: { x: -0.05, y: 0.1 }, br: { x: 0, y: 0 }, bl: { x: 0.08, y: -0.04 } } }]) {
      const moved = v2(g, RADIAL);
      const plan = planGeometry(moved.geometry, W, H);
      const out = renderMaskCPU(maskOfLayer(moved, 'm')!, applyGeometryCPU(grey(), moved.geometry), {}, plan);
      const c = RADIAL.components[0];
      const comp = { ...c, mode: 'add' } as MaskComponent;
      for (const [i, j] of [[10, 10], [20, 15], [plan.wo - 5, plan.ho - 5]]) {
        const [sx, sy] = geometrySourcePoint(plan, i, j);
        const want = renderMaskCPU({ components: [comp], feather: 0, invert: false, opacity: 1 }, { width: 1, height: 1, data: new Float32Array(4) }, {}, { ...planGeometry(geometrySchema.parse({}), W, H), wo: 1, ho: 1, ox: sx - 0.5, oy: sy - 0.5 })[0];
        expect(out[j * plan.wo + i]).toBeCloseTo(want, 9);
      }
    }
  });

  it('a version 1 doc renders exactly as before (the mask stays in the output frame)', () => {
    const doc1 = { ...v2({ rotate: 90, crop: { x: 0.1, y: 0, width: 0.8, height: 1 } }, { feather: 30, components: [...RADIAL.components, ...BRUSH.components] }), version: 1 as const };
    const out = renderDocCPU(doc1, grey(), ASSETS);
    // Version 1 semantics: the mask is evaluated over the already-transformed frame, as if it had no geometry.
    const flat = renderDocCPU({ ...doc1, geometry: geometrySchema.parse({}) }, applyGeometryCPU(grey(), doc1.geometry), ASSETS);
    expect(Array.from(toBytes(out))).toEqual(Array.from(toBytes(flat)));
  });

  it('feather keeps its pixel width across a crop (sigma on the source long side)', () => {
    const mask = { feather: 100, components: RADIAL.components };
    const crop = { x: 0.25, y: 0, width: 0.5, height: 1 };
    const base = v2({}, mask);
    const cropped = v2({ crop }, mask);
    const plan = planGeometry(cropped.geometry, W, H);
    const m0 = renderMaskCPU(maskOfLayer(base, 'm')!, grey(), {});
    const m1 = renderMaskCPU(maskOfLayer(cropped, 'm')!, applyGeometryCPU(grey(), cropped.geometry), {}, plan);
    // sigma = 1 * 0.05 * 64 = 3.2 px; 4 sigma from the crop edges the clamped blur no longer reaches.
    const margin = 13;
    let max = 0;
    for (let j = margin; j < plan.ho - margin; j += 1) for (let i = margin; i < plan.wo - margin; i += 1) max = Math.max(max, Math.abs(m1[j * plan.wo + i] - m0[j * W + i + 16]));
    expect(max).toBeLessThan(2e-3);
  });
});

describe('geometry ↔ display point maps', () => {
  it('geometryOutputPoint inverts geometrySourcePoint (rotate, flip, perspective, crop)', () => {
    const geos = [{ rotate: 33 }, { rotate: 90, flipH: true, crop: { x: 0.1, y: 0.2, width: 0.5, height: 0.6 } }, { perspective: { tl: { x: 0.1, y: 0.05 }, tr: { x: -0.05, y: 0.1 }, br: { x: 0.02, y: -0.03 }, bl: { x: 0.08, y: -0.04 } }, rotate: -5 }];
    for (const g of geos) {
      const p = planGeometry(geometrySchema.parse(g), 400, 300);
      for (const [i, j] of [[0, 0], [17, 40], [p.wo - 1, p.ho - 1]]) {
        const [sx, sy] = geometrySourcePoint(p, i, j);
        const back = geometryOutputPoint(p, sx, sy)!;
        expect(back[0]).toBeCloseTo(i + 0.5, 6);
        expect(back[1]).toBeCloseTo(j + 0.5, 6);
      }
      const n = displayToSourcePoint(p, { x: 0.3, y: 0.7 });
      const d = sourceToDisplayPoint(p, n)!;
      expect(d.x).toBeCloseTo(0.3, 9);
      expect(d.y).toBeCloseTo(0.7, 9);
    }
  });

  it('components round-trip display → source → display (rotate, flip, crop exactly)', () => {
    const p = planGeometry(geometrySchema.parse({ rotate: 90, flipV: true, crop: { x: 0.1, y: 0.1, width: 0.7, height: 0.8 } }), 400, 300);
    const radial = { kind: 'radial', mode: 'add', center: { x: 0.4, y: 0.6 }, rx: 0.2, ry: 0.1, rotate: 25, feather: 0.5 } as MaskComponent;
    const back = componentToDisplay(componentToSource(radial, p), p);
    expect(back.kind === 'radial' && [back.center.x, back.center.y, back.rx, back.ry, back.rotate]).toEqual([0.4, 0.6, 0.2, 0.1, 25]);
    const grad = { kind: 'gradient', mode: 'add', from: { x: 0.1, y: 0.2 }, to: { x: 0.9, y: 0.5 }, feather: 0 } as MaskComponent;
    const g2 = componentToDisplay(componentToSource(grad, p), p);
    expect(g2.kind === 'gradient' && [g2.from, g2.to]).toEqual([grad.kind === 'gradient' && grad.from, grad.kind === 'gradient' && grad.to]);
  });
});

describe('version 1 → 2 conversion (ticket decision 2)', () => {
  it('new documents are version 2; version 1 and 2 parse; 3 is refused', () => {
    expect(PHOTO_DOC_VERSION).toBe(2);
    expect(newPhotoDoc(10, 10).version).toBe(2);
    expect(parsePhotoDoc({ version: 1, source: { width: 1, height: 1 } }).ok).toBe(true);
    expect(parsePhotoDoc({ version: 3, source: { width: 1, height: 1 } }).ok).toBe(false);
  });

  it('identity geometry: only the version changes; a version 2 doc is returned as is', async () => {
    const d1 = { ...v2({}, RADIAL), version: 1 as const };
    const up = await upgradePhotoDoc(d1);
    expect(up.version).toBe(2);
    expect(maskOfLayer(up, 'm')).toEqual(maskOfLayer(d1, 'm'));
    expect(await upgradePhotoDoc(up)).toBe(up);
  });

  it('golden: mask-v1-rotate-brush converted to version 2 renders like its version 1 golden (and the doc stays canonical)', async () => {
    const r = parsePhotoDoc(readFileSync(goldenDocPath('mask-v1-rotate-brush'), 'utf8'));
    expect(r.ok && r.doc.version).toBe(1);
    if (!r.ok) return;
    const encode = async (rgba: Uint8ClampedArray, w: number, h: number) => {
      const png = new PNG({ width: w, height: h });
      png.data = Buffer.from(rgba);
      return `data:image/png;base64,${PNG.sync.write(png, { colorType: 6 }).toString('base64')}`;
    };
    const up = await upgradePhotoDoc(r.doc, encode, async (png) => brushAlpha(png));
    expect(up.version).toBe(2);
    const reparsed = parsePhotoDoc(canonicalPhotoDoc(up));
    expect(reparsed.ok).toBe(true);
    // The conversion uses the document's own source size; `photo` is the fixture image of that size
    // (the goldens also render every doc on the other fixtures, whose aspect differs).
    expect([r.doc.source.width, r.doc.source.height]).toEqual([256, 192]);
    for (const image of ['photo'] as const) {
      const got = toBytes(renderDocCPU(up, readImage(image), GOLDEN_ASSETS));
      const gold = PNG.sync.read(readFileSync(goldenPath('mask-v1-rotate-brush', image)));
      const border = 2;
      let sum = 0;
      let n = 0;
      let max = 0;
      for (let y = border; y < gold.height - border; y += 1) {
        for (let x = border; x < gold.width - border; x += 1) {
          const i = (y * gold.width + x) * 4;
          for (let k = 0; k < 3; k += 1) {
            const dlt = Math.abs(got[i + k] - gold.data[i + k]);
            sum += dlt;
            n += 1;
            max = Math.max(max, dlt);
          }
        }
      }
      // Parametric components are exact; the brush is re-sampled once (bilinear), as the ticket says.
      expect(sum / n, `${image} mean`).toBeLessThanOrEqual(0.05);
      expect(max, `${image} max`).toBeLessThanOrEqual(2);
    }
  });

  it('parametric conversion is exact: a converted radial/gradient mask renders the same raster', () => {
    const g = { rotate: 90, flipH: true, crop: { x: 0.125, y: 0.125, width: 0.75, height: 0.75 } };
    const mask = { components: [...RADIAL.components, { ...GRADIENT.components[0], mode: 'subtract' }] };
    const d1 = { ...v2(g, mask), version: 1 as const };
    const img = applyGeometryCPU(grey(), d1.geometry);
    const before = renderMaskCPU(maskOfLayer(d1, 'm')!, img);
    const up = masksToSourceSpace(d1);
    const after = renderMaskCPU(maskOfLayer(up, 'm')!, img, {}, planGeometry(up.geometry, W, H));
    let max = 0;
    for (let i = 0; i < before.length; i += 1) max = Math.max(max, Math.abs(before[i] - after[i]));
    expect(max).toBeLessThan(1e-6);
  });

  it('brushToSource: a painted blob in the displayed frame lands on the same picture point in source space', () => {
    const p = planGeometry(geometrySchema.parse({ rotate: 90 }), 400, 300); // output 300x400
    const img: AlphaImage = { width: 30, height: 40, alpha: new Uint8Array(30 * 40) };
    // a 4x4 block at display (6..9, 4..7) of the 30x40 raster -> display px (60..100, 40..80)
    for (let y = 4; y < 8; y += 1) for (let x = 6; x < 10; x += 1) (img.alpha as Uint8Array)[y * 30 + x] = 255;
    const src = brushToSource(img, p);
    expect([src.width, src.height]).toEqual([400, 300]);
    const s = displayToSourcePoint(p, { x: 80 / 300, y: 60 / 400 });
    expect(src.alpha[Math.floor(s.y * 300) * 400 + Math.floor(s.x * 400)]).toBe(255);
    expect(src.alpha[0]).toBe(0);
  });
});

describe('geometry edits never touch masks (version 2)', () => {
  it('rotate, straighten, flip, perspective and crop keep every mask byte for byte; undoing is the same doc', () => {
    const d0 = v2({}, { components: [...RADIAL.components, ...BRUSH.components] }, 400, 300);
    let d = rotateBy(d0, 90);
    d = patchGeometry(d, { rotate: d.geometry.rotate + 7 });
    d = patchGeometry(d, { flipH: true });
    d = patchGeometry(d, { perspective: { tl: { x: 0.05, y: 0 }, tr: { x: 0, y: 0 }, br: { x: 0, y: 0 }, bl: { x: 0, y: 0 } } });
    d = applyCrop(d, { x: 0.1, y: 0.1, width: 0.6, height: 0.7 });
    expect(maskOfLayer(d, 'm')).toBe(maskOfLayer(d0, 'm'));
  });

  it('the tool frame: null for version 1 or no geometry; red-eye on a rotated photo stores the click in source space', () => {
    const d0 = newPhotoDoc(400, 300);
    expect(toolFrame(d0)).toBeNull();
    expect(toolFrame({ ...rotateBy(d0, 90), version: 1 })).toBeNull();
    const d = rotateBy(d0, 90);
    const frame = toolFrame(d)!;
    // click the displayed point (0.25, 0.75) of the 300x400 output
    const r = addRedEye(d, 0.25, 0.75, 0.02, 300, 400, frame);
    const c = maskOfLayer(r.doc, r.layerId)!.components[0];
    const want = displayToSourcePoint(frame, { x: 0.25, y: 0.75 });
    expect(c.kind === 'radial' && c.center.x).toBeCloseTo(want.x, 9);
    expect(c.kind === 'radial' && c.center.y).toBeCloseTo(want.y, 9);
    // a circle stays a circle: 2 % of the long side (8 px) in both directions
    expect(c.kind === 'radial' && c.rx * 400).toBeCloseTo(8, 6);
    expect(c.kind === 'radial' && c.ry * 300).toBeCloseTo(8, 6);
  });
});

describe('Medi (MM108 ops) on a version 2 document', () => {
  it('set_mask coordinates are of the displayed photo and are stored in source space; the digest shows them back', () => {
    const d = rotateBy(newPhotoDoc(400, 300), 90);
    const withLayer = applyPhotoOps(d, [{ op: 'add_layer', type: 'exposure', params: { ev: 1 } }]);
    expect(withLayer.ok).toBe(true);
    if (!withLayer.ok) return;
    const id = withLayer.touched[0];
    const r = applyPhotoOps(withLayer.doc, [{ op: 'set_mask', layerId: id, components: [{ kind: 'radial', center: { x: 0.25, y: 0.75 }, rx: 0.1, ry: 0.1 }] }]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const c = maskOfLayer(r.doc, id)!.components[0];
    const want = displayToSourcePoint(toolFrame(r.doc)!, { x: 0.25, y: 0.75 });
    expect(c.kind === 'radial' && [c.center.x, c.center.y]).toEqual([Math.round(want.x * 1e9) / 1e9, Math.round(want.y * 1e9) / 1e9]);
    expect(photoDigest({ doc: r.doc, selection: null, histogram: null })).toContain('radial(c=0.25,0.75');
  });

  it('a crop or rotation no longer needs the brush re-bake on version 2 (it was refused on version 1)', () => {
    const d = v2({}, BRUSH, 400, 300);
    const r = applyPhotoOps(d, [{ op: 'set_geometry', rotate: 90, crop: { aspect: '1:1' } }]);
    expect(r.ok).toBe(true);
    const v1 = applyPhotoOps({ ...d, version: 1 }, [{ op: 'set_geometry', rotate: 90 }]);
    expect(v1.ok).toBe(false);
  });
});
