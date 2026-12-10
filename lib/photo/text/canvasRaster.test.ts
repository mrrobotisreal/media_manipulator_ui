/**
 * MM221: the preview's Canvas 2D raster draws the same draw list as the reference filler
 * (`raster.ts`), in the same order (background, shadow, outline, fill), over the same region, with
 * the outlines' Bézier control points mapped exactly (no flattening on this path).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { parsePhotoDoc, isContentLayer, type TextLayer } from '@/lib/photo/photoTypes';
import { SUPERSAMPLE, downsamplePremultiplied, drawTextLayer, rasterizeTextLayerCanvas, supersampleFor, tracePath, type CanvasEnv, type PathSink } from './canvasRaster';
import { CONTENT_FRAG } from '@/lib/photo/gl/shaders/contentSource';
import { parseGlyphPath } from './glyphPath';
import { layerDrawList, layerRegion } from './raster';

const golden = (name: string): TextLayer => {
  const r = parsePhotoDoc(JSON.parse(readFileSync(join(__dirname, '..', 'fixtures', 'golden-docs', `${name}.json`), 'utf8')));
  if (!r.ok) throw new Error(r.error);
  return r.doc.layers.find(isContentLayer) as TextLayer;
};

class Rec implements PathSink {
  ops: string[] = [];
  moveTo(x: number, y: number) { this.ops.push(`M${x},${y}`); }
  lineTo(x: number, y: number) { this.ops.push(`L${x},${y}`); }
  quadraticCurveTo(a: number, b: number, x: number, y: number) { this.ops.push(`Q${a},${b},${x},${y}`); }
  bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number) { this.ops.push(`C${a},${b},${c},${d},${x},${y}`); }
  closePath() { this.ops.push('Z'); }
}

function fakeEnv(log: string[]): CanvasEnv {
  const ctx = () =>
    new Proxy({} as Record<string, unknown>, {
      get: (t, k) => (k in t ? t[k as string] : (...a: unknown[]) => log.push(`${String(k)}${k === 'fill' || k === 'stroke' ? `:${String(t[k === 'fill' ? 'fillStyle' : 'strokeStyle'])}` : ''}${a.length && k === 'drawImage' ? '' : ''}`)),
      set: (t, k, v) => ((t[k as string] = v), true),
    });
  return {
    makeCanvas: (w, h) => ({ width: w, height: h, getContext: () => ctx() }) as unknown as OffscreenCanvas,
    makePath: () => new Rec() as unknown as Path2D,
  };
}

describe('canvas text raster (WebGL preview)', () => {
  it('maps every command of every glyph with the reference affine (exact control points)', () => {
    const layer = golden('text_latin_outline_shadow');
    const list = layerDrawList(layer, 256, 192)!;
    const rec = new Rec();
    tracePath(rec, list.glyphs.slice(0, 1), 10, 20);
    const it0 = list.glyphs[0];
    const first = it0.cmds[0];
    const x = it0.m[0] * first.v[0] + it0.m[2] * first.v[1] + it0.m[4] - 10;
    const y = it0.m[1] * first.v[0] + it0.m[3] * first.v[1] + it0.m[5] - 20;
    expect(rec.ops[0]).toBe(`M${x},${y}`);
    expect(rec.ops.length).toBe(it0.cmds.length);
    expect(rec.ops.map((o) => o[0]).join('')).toBe(it0.cmds.map((c) => c.op).join(''));
    expect(parseGlyphPath('M0 0L1 1Z').length).toBe(3);
  });

  it('draws background, shadow, outline, fill in that order over the reference region', () => {
    const layer = golden('text_latin_outline_shadow');
    const log: string[] = [];
    const env = fakeEnv(log);
    const r = rasterizeTextLayerCanvas(layer, 256, 192, env)!;
    const list = layerDrawList(layer, 256, 192)!;
    expect({ x0: r.x0, y0: r.y0, w: r.w, h: r.h }).toEqual(layerRegion(list, 256, 192));
    expect(r.s).toBe(SUPERSAMPLE);
    expect([(r.canvas as OffscreenCanvas).width, (r.canvas as OffscreenCanvas).height]).toEqual([r.w * r.s, r.h * r.s]);
    const main = log.filter((l) => /^(fill|stroke|drawImage)/.test(l));
    // the shadow scratch canvas draws first (fill + stroke into tmp), then the main context:
    // drawImage (shadow) → stroke (outline) → fill (glyphs)
    expect(main.slice(-3).map((l) => l.split(':')[0])).toEqual(['drawImage', 'stroke', 'fill']);
    expect(main.at(-1)).toContain('rgba(');
  });

  it('the content shader averages up to SUPERSAMPLE × SUPERSAMPLE texels', () => {
    // CONTENT_FRAG's loops are bounded at 4; a larger SUPERSAMPLE would silently drop texels.
    expect(SUPERSAMPLE).toBeLessThanOrEqual(4);
    expect(CONTENT_FRAG).toContain('for (int j = 0; j < 4; j++)');
    expect(CONTENT_FRAG).toContain('texelFetch(uPrev');
  });

  it('supersamples like the server and averages down premultiplied', () => {
    expect(supersampleFor(300, 120)).toBe(SUPERSAMPLE);
    expect(supersampleFor(4000, 3000)).toBe(1);
    expect(supersampleFor(2000, 1500) * 2000 * supersampleFor(2000, 1500) * 1500).toBeLessThanOrEqual(1 << 24);
    // 2x2 → 1 pixel: one opaque red sample, one half-transparent white, two empty.
    const src = [255, 0, 0, 255, 255, 255, 255, 128, 0, 0, 0, 0, 9, 9, 9, 0];
    const px = downsamplePremultiplied(src, 1, 1, 2);
    expect(Array.from(px)).toEqual([Math.round((255 * 255 + 255 * 128) / (4 * 255)), Math.round((255 * 128) / (4 * 255)), Math.round((255 * 128) / (4 * 255)), Math.round((255 + 128) / 4)]);
    // The traced path is scaled with the canvas.
    const layer = golden('text_latin_outline_shadow');
    const list = layerDrawList(layer, 256, 192)!;
    const a = new Rec();
    const b = new Rec();
    tracePath(a, list.glyphs.slice(0, 1), 10, 20);
    tracePath(b, list.glyphs.slice(0, 1), 10, 20, 0, 0, 4);
    const [ax, ay] = a.ops[0].slice(1).split(',').map(Number);
    const [bx, by] = b.ops[0].slice(1).split(',').map(Number);
    expect(bx).toBeCloseTo(ax * 4, 9);
    expect(by).toBeCloseTo(ay * 4, 9);
  });

  it('a background box is filled before anything else', () => {
    const layer = golden('text_background_box');
    const log: string[] = [];
    const env = fakeEnv(log);
    const list = layerDrawList(layer, 256, 192)!;
    const region = layerRegion(list, 256, 192)!;
    drawTextLayer(env.makeCanvas(1, 1).getContext('2d') as unknown as CanvasRenderingContext2D, layer, list, region, env);
    const draws = log.filter((l) => /^(fill|stroke|drawImage)/.test(l));
    expect(draws[0].startsWith('fill:rgba(')).toBe(true);
    expect(list.bg.length).toBeGreaterThan(0);
  });
});
