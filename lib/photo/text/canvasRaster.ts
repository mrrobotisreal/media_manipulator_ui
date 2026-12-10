/**
 * The WebGL preview's text raster (MM221 decision 5): the layer's stored outlines filled with
 * Canvas 2D `Path2D` into a canvas the size of the layer's region (never full frame), in the order
 * the reference uses (`raster.ts`): background box, shadow, outline, fill. The renderer uploads it
 * premultiplied and composites it in stack order (`photoRenderer.ts`, T_CONTENT).
 *
 * Same draw list as the CPU filler and the server (`layerDrawList`, `layerRegion`): only edge
 * anti-aliasing differs, which the `text` tolerance class holds on the goldens.
 */
import type { TextLayer } from '@/lib/photo/photoTypes';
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

/** Append items to a path, mapped to region pixels (affine maps are exact on Bézier control points). */
export function tracePath(sink: PathSink, items: readonly DrawItem[], rx: number, ry: number, ox = 0, oy = 0): void {
  for (const it of items) {
    const m: Affine = [it.m[0], it.m[1], it.m[2], it.m[3], it.m[4] + ox - rx, it.m[5] + oy - ry];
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
  'fill' | 'stroke' | 'drawImage' | 'save' | 'restore' | 'clearRect' | 'fillStyle' | 'strokeStyle' | 'globalAlpha' | 'lineWidth' | 'lineJoin' | 'lineCap' | 'shadowBlur' | 'shadowColor' | 'shadowOffsetX' | 'shadowOffsetY'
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

/** Far enough that the shadow's source shape is never on the canvas (only its shadow lands). */
const OFFSCREEN = 1 << 15;

/** Draw a layer's elements onto a region-sized 2D context (exported for the draw-order test). */
export function drawTextLayer(ctx: Ctx, layer: TextLayer, list: TextDrawList, region: { x0: number; y0: number; w: number; h: number }, env: CanvasEnv): void {
  const p = layer.params;
  const path = (items: DrawItem[], ox = 0, oy = 0) => {
    const pp = env.makePath();
    tracePath(pp, items, region.x0, region.y0, ox, oy);
    return pp;
  };
  const glyphs = path(list.glyphs);
  ctx.clearRect(0, 0, region.w, region.h);
  if (p.background && list.bg.length) {
    ctx.fillStyle = rgba(p.background.color, p.background.alpha);
    ctx.fill(path(list.bg), 'nonzero');
  }
  if (p.shadow && list.shadow) {
    // The shadow of the glyphs (and their outline): drawn opaque into a scratch canvas, then cast
    // from off-canvas so only the Gaussian shadow (sigma = shadowBlur / 2) lands, at the offset.
    const tmp = env.makeCanvas(region.w, region.h);
    const t = tmp.getContext('2d') as unknown as Ctx | null;
    if (t) {
      t.fillStyle = '#000';
      t.fill(glyphs, 'nonzero');
      if (list.strokeR > 0) {
        t.strokeStyle = '#000';
        t.lineWidth = 2 * list.strokeR;
        t.lineJoin = 'round';
        t.lineCap = 'round';
        t.stroke(glyphs);
      }
      ctx.save();
      ctx.shadowColor = rgba(p.shadow.color, p.shadow.alpha);
      ctx.shadowBlur = 2 * list.shadow.sigma;
      ctx.shadowOffsetX = OFFSCREEN + list.shadow.dx;
      ctx.shadowOffsetY = list.shadow.dy;
      ctx.drawImage(tmp as CanvasImageSource, -OFFSCREEN, 0);
      ctx.restore();
    }
  }
  if (p.outline && list.strokeR > 0) {
    ctx.strokeStyle = rgba(p.outline.color, p.outline.alpha);
    ctx.lineWidth = 2 * list.strokeR;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke(glyphs);
  }
  ctx.fillStyle = rgba(p.fill.color, p.fill.alpha);
  ctx.fill(glyphs, 'nonzero');
}

/** The layer's region and a canvas holding its raster (premultiplied in the canvas), or null when it draws nothing. */
export function rasterizeTextLayerCanvas(layer: TextLayer, W: number, H: number, env: CanvasEnv = browserCanvasEnv): { x0: number; y0: number; w: number; h: number; canvas: AnyCanvas } | null {
  const list = layerDrawList(layer, W, H);
  if (!list) return null;
  const region = layerRegion(list, W, H);
  if (!region) return null;
  const canvas = env.makeCanvas(region.w, region.h);
  const ctx = canvas.getContext('2d') as unknown as Ctx | null;
  if (!ctx) return null;
  drawTextLayer(ctx, layer, list, region, env);
  return { ...region, canvas };
}
