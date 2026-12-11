/**
 * The WebGL preview's text raster (MM221 decision 5): the layer's stored outlines filled with
 * Canvas 2D `Path2D` into a canvas the size of the layer's region (never full frame), in the order
 * the reference uses (`raster.ts`): background box, shadow, outline, fill. The renderer uploads it
 * premultiplied and composites it in stack order (`photoRenderer.ts`, T_CONTENT).
 *
 * Same draw list as the CPU filler and the server (`layerDrawList`, `layerRegion`): only edge
 * anti-aliasing differs, which the `text` tolerance class holds on the goldens.
 */
import { shapeDrawList, shapeRegion, type ShapeDrawList } from '@/lib/photo/content/contentRaster';
import type { ContentLayer, ShapeLayer, TextLayer } from '@/lib/photo/photoTypes';
import { applyAffine, type Affine, type PathCmd } from './glyphPath';
import { layerDrawList, layerRegion, type DrawItem, type TextDrawList } from './raster';

/** The subset of Path2D this file uses (a recorder in tests). */
export interface PathSink {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void;
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void;
  closePath(): void;
}

/** Append items to a path, mapped to region pixels × `s` (affine maps are exact on Bézier control points). */
export function tracePath(sink: PathSink, items: readonly DrawItem[], rx: number, ry: number, ox = 0, oy = 0, s = 1): void {
  for (const it of items) {
    const m: Affine = [it.m[0] * s, it.m[1] * s, it.m[2] * s, it.m[3] * s, (it.m[4] + ox - rx) * s, (it.m[5] + oy - ry) * s];
    for (const c of it.cmds as PathCmd[]) {
      const v = c.v;
      switch (c.op) {
        case 'M': {
          const [x, y] = applyAffine(m, v[0], v[1]);
          sink.moveTo(x, y);
          break;
        }
        case 'L': {
          const [x, y] = applyAffine(m, v[0], v[1]);
          sink.lineTo(x, y);
          break;
        }
        case 'Q': {
          const [cx, cy] = applyAffine(m, v[0], v[1]);
          const [x, y] = applyAffine(m, v[2], v[3]);
          sink.quadraticCurveTo(cx, cy, x, y);
          break;
        }
        case 'C': {
          const [ax, ay] = applyAffine(m, v[0], v[1]);
          const [bx, by] = applyAffine(m, v[2], v[3]);
          const [x, y] = applyAffine(m, v[4], v[5]);
          sink.bezierCurveTo(ax, ay, bx, by, x, y);
          break;
        }
        case 'Z':
          sink.closePath();
          break;
      }
    }
  }
}

type Ctx = Pick<
  CanvasRenderingContext2D,
  'fill' | 'stroke' | 'drawImage' | 'save' | 'restore' | 'clearRect' | 'fillStyle' | 'strokeStyle' | 'globalAlpha' | 'lineWidth' | 'lineJoin' | 'lineCap' | 'shadowBlur' | 'shadowColor' | 'shadowOffsetX' | 'shadowOffsetY' | 'createLinearGradient'
>;
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

export interface CanvasEnv {
  makeCanvas(w: number, h: number): AnyCanvas;
  makePath(): Path2D;
}

export const browserCanvasEnv: CanvasEnv = {
  makeCanvas: (w, h) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h })),
  makePath: () => new Path2D(),
};

const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/**
 * Software rasterisation: Chrome draws a GPU-accelerated 2D canvas with the GPU's own path
 * anti-aliasing, which varies by GPU. `willReadFrequently` keeps the canvas on the CPU raster
 * path (Skia raster, the family the server fills with), so glyph edges match on every machine.
 * It also keeps the upload to WebGL a plain copy.
 */
const CTX_OPTS = { willReadFrequently: true } as const;

/** Far enough that the shadow's source shape is never on the canvas (only its shadow lands). */
const OFFSCREEN = 1 << 15;

/**
 * Supersampling: the layer is drawn at S× and box-averaged down (premultiplied), as the server
 * does (COVERAGE_SCALE in photo_render.py), so edge pixels land within a few levels of the exact
 * area the reference filler computes instead of Canvas 2D's own anti-aliasing. The WebGL preview
 * averages the S×S texels in the content shader (`CONTENT_FRAG`); `downsamplePremultiplied` is the
 * CPU twin. S drops for big layers so the canvas stays under SUPERSAMPLE_BUDGET pixels.
 */
export const SUPERSAMPLE = 4;
const SUPERSAMPLE_BUDGET = 1 << 24;
const MAX_CANVAS_SIDE = 16384;
export function supersampleFor(w: number, h: number): number {
  let s = SUPERSAMPLE;
  while (s > 1 && (w * s * h * s > SUPERSAMPLE_BUDGET || Math.max(w, h) * s > MAX_CANVAS_SIDE)) s -= 1;
  return s;
}

/** Draw a layer's elements onto a region-sized (× `s`) 2D context (exported for the draw-order test). */
export function drawTextLayer(ctx: Ctx, layer: TextLayer, list: TextDrawList, region: { x0: number; y0: number; w: number; h: number }, env: CanvasEnv, s = 1): void {
  const p = layer.params;
  const path = (items: DrawItem[], ox = 0, oy = 0) => {
    const pp = env.makePath();
    tracePath(pp, items, region.x0, region.y0, ox, oy, s);
    return pp;
  };
  const glyphs = path(list.glyphs);
  ctx.clearRect(0, 0, region.w * s, region.h * s);
  if (p.background && list.bg.length) {
    ctx.fillStyle = rgba(p.background.color, p.background.alpha);
    ctx.fill(path(list.bg), 'nonzero');
  }
  if (p.shadow && list.shadow) {
    // The shadow of the glyphs (and their outline): the outlines shifted by the shadow offset are
    // drawn opaque into a scratch canvas (as the reference shifts the contours before filling, so
    // glyph parts outside a frame-clipped region still cast their shadow into it), then cast from
    // off-canvas so only the Gaussian shadow (sigma = shadowBlur / 2) lands.
    const tmp = env.makeCanvas(region.w * s, region.h * s);
    const t = tmp.getContext('2d', CTX_OPTS) as unknown as Ctx | null;
    if (t) {
      const shifted = path(list.glyphs, list.shadow.dx, list.shadow.dy);
      t.fillStyle = '#000';
      t.fill(shifted, 'nonzero');
      if (list.strokeR > 0) {
        t.strokeStyle = '#000';
        t.lineWidth = 2 * list.strokeR * s;
        t.lineJoin = 'round';
        t.lineCap = 'round';
        t.stroke(shifted);
      }
      ctx.save();
      ctx.shadowColor = rgba(p.shadow.color, p.shadow.alpha);
      ctx.shadowBlur = 2 * list.shadow.sigma * s;
      ctx.shadowOffsetX = OFFSCREEN;
      ctx.shadowOffsetY = 0;
      ctx.drawImage(tmp as CanvasImageSource, -OFFSCREEN, 0);
      ctx.restore();
    }
  }
  if (p.outline && list.strokeR > 0) {
    ctx.strokeStyle = rgba(p.outline.color, p.outline.alpha);
    ctx.lineWidth = 2 * list.strokeR * s;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke(glyphs);
  }
  ctx.fillStyle = rgba(p.fill.color, p.fill.alpha);
  ctx.fill(glyphs, 'nonzero');
}

/** Box-average an S× RGBA (straight alpha, as getImageData returns it) down to premultiplied RGBA8. */
export function downsamplePremultiplied(src: ArrayLike<number>, w: number, h: number, s: number): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  const sw = w * s;
  const inv = 1 / (s * s * 255);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let j = 0; j < s; j += 1) {
        let i = ((y * s + j) * sw + x * s) * 4;
        for (let k = 0; k < s; k += 1, i += 4) {
          const al = src[i + 3];
          if (al === 0) continue;
          r += src[i] * al;
          g += src[i + 1] * al;
          b += src[i + 2] * al;
          a += al;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = Math.round(r * inv);
      out[o + 1] = Math.round(g * inv);
      out[o + 2] = Math.round(b * inv);
      out[o + 3] = Math.round((a * 255) * inv);
    }
  }
  return out;
}

/**
 * The layer's region and a canvas holding its raster at `s`× the region (straight alpha in the
 * canvas, premultiplied on upload), or null when it draws nothing. Every output pixel is the
 * premultiplied mean of its `s × s` canvas pixels.
 */
export function rasterizeTextLayerCanvas(layer: TextLayer, W: number, H: number, env: CanvasEnv = browserCanvasEnv, maxS = SUPERSAMPLE): { x0: number; y0: number; w: number; h: number; s: number; canvas: AnyCanvas } | null {
  const list = layerDrawList(layer, W, H);
  if (!list) return null;
  const region = layerRegion(list, W, H);
  if (!region) return null;
  const s = Math.min(maxS, supersampleFor(region.w, region.h));
  const canvas = env.makeCanvas(region.w * s, region.h * s);
  const ctx = canvas.getContext('2d', CTX_OPTS) as unknown as Ctx | null;
  if (!ctx) return null;
  drawTextLayer(ctx, layer, list, region, env, s);
  return { ...region, s, canvas };
}

/**
 * MM222: draw a shape layer (`contentRaster.ts` draw list) onto a region-sized (× `s`) context:
 * the fill (solid or a two-stop linear gradient), then the stroke centrelines and marks (arrow
 * heads, dots) drawn opaque into a scratch canvas and laid on once at the stroke's alpha, so the
 * two unite as the reference's `1 - (1 - a)(1 - b)` instead of doubling where they overlap.
 */
export function drawShapeLayer(ctx: Ctx, layer: ShapeLayer, list: ShapeDrawList, region: { x0: number; y0: number; w: number; h: number }, env: CanvasEnv, s = 1): void {
  const p = layer.params;
  const path = (items: DrawItem[]) => {
    const pp = env.makePath();
    tracePath(pp, items, region.x0, region.y0, 0, 0, s);
    return pp;
  };
  ctx.clearRect(0, 0, region.w * s, region.h * s);
  if (p.fill && list.fill.length) {
    if (p.fill.gradient && list.gradient) {
      const g = list.gradient;
      const grad = ctx.createLinearGradient((g.x0 - region.x0) * s, (g.y0 - region.y0) * s, (g.x1 - region.x0) * s, (g.y1 - region.y0) * s);
      grad.addColorStop(0, rgba(p.fill.color, p.fill.alpha));
      grad.addColorStop(1, rgba(p.fill.gradient.color, p.fill.gradient.alpha));
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = rgba(p.fill.color, p.fill.alpha);
    }
    ctx.fill(path(list.fill), 'nonzero');
  }
  if (!p.stroke || (!list.stroke.length && !list.marks.length)) return;
  const tmp = env.makeCanvas(region.w * s, region.h * s);
  const t = tmp.getContext('2d', CTX_OPTS) as unknown as Ctx | null;
  if (!t) return;
  const solid = rgba(p.stroke.color, 1);
  if (list.stroke.length && list.strokeR > 0) {
    t.strokeStyle = solid;
    t.lineWidth = 2 * list.strokeR * s;
    t.lineJoin = 'round';
    t.lineCap = 'round';
    t.stroke(path(list.stroke));
  }
  if (list.marks.length) {
    t.fillStyle = solid;
    t.fill(path(list.marks), 'nonzero');
  }
  ctx.save();
  ctx.globalAlpha = p.stroke.alpha;
  ctx.drawImage(tmp as CanvasImageSource, 0, 0);
  ctx.restore();
}

/** MM222: `rasterizeTextLayerCanvas` for a shape layer. */
export function rasterizeShapeLayerCanvas(layer: ShapeLayer, W: number, H: number, env: CanvasEnv = browserCanvasEnv, maxS = SUPERSAMPLE): { x0: number; y0: number; w: number; h: number; s: number; canvas: AnyCanvas } | null {
  const list = shapeDrawList(layer, W, H);
  if (!list) return null;
  const region = shapeRegion(list, W, H);
  if (!region) return null;
  const s = Math.min(maxS, supersampleFor(region.w, region.h));
  const canvas = env.makeCanvas(region.w * s, region.h * s);
  const ctx = canvas.getContext('2d', CTX_OPTS) as unknown as Ctx | null;
  if (!ctx) return null;
  drawShapeLayer(ctx, layer, list, region, env, s);
  return { ...region, s, canvas };
}

/** Any content layer's preview raster. */
export function rasterizeContentLayerCanvas(layer: ContentLayer, W: number, H: number, env: CanvasEnv = browserCanvasEnv, maxS = SUPERSAMPLE) {
  return layer.kind === 'shape' ? rasterizeShapeLayerCanvas(layer, W, H, env, maxS) : rasterizeTextLayerCanvas(layer, W, H, env, maxS);
}
