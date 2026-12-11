/**
 * MM222: shape geometry (the reference the Python port is held to) and the shape raster.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { parsePhotoDoc, shapeParamsSchema, type ShapeLayer, type ShapeParams } from '@/lib/photo/photoTypes';
import { fillCoverage } from '@/lib/photo/text/fill';
import { flattenPath } from '@/lib/photo/text/glyphPath';
import { contentLayerRegion, rasterizeShapeLayer, shapeCoverages, shapeDrawList, shapeRegion } from './contentRaster';
import { ARROW_LENGTH, DASH_ON, KAPPA, dashPieces, dotCentres, ellipsePath, flattenLocal, rectPath, shapeGeometry } from './shapePath';
import { SHAPE_PATHS_FILE, SHAPE_PATH_TOLERANCE, shapePathGoldens, type ShapePathGolden } from './shapePathGoldens';

const params = (p: Record<string, unknown>) => shapeParamsSchema.parse(p) as ShapeParams;
const layer = (p: Record<string, unknown>, box: Record<string, number> = {}): ShapeLayer => {
  const r = parsePhotoDoc({ version: 1, source: { width: 200, height: 100 }, layers: [{ id: 's', kind: 'shape', params: p, box }] });
  if (!r.ok) throw new Error(r.error);
  return r.doc.layers[0] as ShapeLayer;
};
const sum = (a: Float32Array) => a.reduce((s, v) => s + v, 0);

describe('shape path goldens (TS reference == committed shape-paths.json, within 1e-6)', () => {
  it('every case recomputes to the committed numbers', () => {
    const committed = JSON.parse(readFileSync(SHAPE_PATHS_FILE, 'utf8')) as ShapePathGolden[];
    const fresh = shapePathGoldens();
    expect(fresh.map((c) => c.name)).toEqual(committed.map((c) => c.name));
    for (let i = 0; i < fresh.length; i += 1) {
      for (const part of ['outline', 'stroke', 'marks'] as const) {
        const a = fresh[i].geometry[part] ?? [];
        const b = committed[i].geometry[part] ?? [];
        expect(a.map((c) => c.op).join(''), `${fresh[i].name}.${part} ops`).toBe(b.map((c) => c.op).join(''));
        a.forEach((c, k) => c.v.forEach((v, j) => expect(Math.abs(v - b[k].v[j]), `${fresh[i].name}.${part}[${k}]`).toBeLessThanOrEqual(SHAPE_PATH_TOLERANCE)));
      }
    }
  });
});

describe('shapePath (MM222)', () => {
  it('ellipses are four cubics with KAPPA = 0.5523 (never a native ellipse)', () => {
    const e = ellipsePath(0, 0, 10, 5);
    expect(KAPPA).toBe(0.5523);
    expect(e.map((c) => c.op).join('')).toBe('MCCCCZ');
    expect(e[1].v).toEqual([10, 5 * KAPPA, 10 * KAPPA, 5, 0, 5]);
  });

  it('a rectangle is the box; a rounded one keeps cubic corners; the radius caps at half the short side', () => {
    expect(params({ shape: 'rect', radius: 0.9 }).radius).toBe(0.5);
    const g = shapeGeometry(params({ shape: 'rect' }), 100, 40, 0);
    expect(g.outline!.map((c) => c.v)).toEqual([[-50, -20], [50, -20], [50, 20], [-50, 20], []]);
    const r = shapeGeometry(params({ shape: 'rect', radius: 0.25 }), 100, 40, 0);
    expect(r.outline).toEqual(rectPath(-50, -20, 100, 40, 10));
    expect(r.outline!.filter((c) => c.op === 'C')).toHaveLength(4);
  });

  it('a line runs corner to corner by default and from its points otherwise; it has no fill', () => {
    const g = shapeGeometry(params({ shape: 'line', stroke: { width: 0.01 } }), 100, 50, 4);
    expect(g.outline).toBeNull();
    expect(g.stroke).toEqual([{ op: 'M', v: [-50, -25] }, { op: 'L', v: [50, 25] }]);
    const p = shapeGeometry(params({ shape: 'line', points: [{ x: 0, y: 1 }, { x: 1, y: 0.5 }], stroke: { width: 0.01 } }), 100, 50, 4);
    expect(p.stroke[0].v).toEqual([-50, 25]);
    expect(p.stroke[1].v).toEqual([50, 0]);
  });

  it('arrow heads are filled triangles at the ends; the line stops halfway into each head', () => {
    const sw = 4;
    const g = shapeGeometry(params({ shape: 'line', arrow: 'both', points: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], stroke: { width: 0.01 } }), 200, 20, sw);
    expect(g.marks.filter((c) => c.op === 'M')).toHaveLength(2);
    expect(g.marks[0].v).toEqual([100, 0]); // the end tip
    expect(g.stroke[0].v[0]).toBeCloseTo(-100 + (ARROW_LENGTH * sw) / 2, 9);
    expect(g.stroke[1].v[0]).toBeCloseTo(100 - (ARROW_LENGTH * sw) / 2, 9);
    expect(shapeGeometry(params({ shape: 'line', arrow: 'none', stroke: { width: 0.01 } }), 200, 20, sw).marks).toEqual([]);
  });

  it('no stroke width means no stroke, no arrow heads and no dots', () => {
    const g = shapeGeometry(params({ shape: 'line', arrow: 'both', stroke: { width: 0.01, dash: 'dot' } }), 100, 50, 0);
    expect(g.stroke).toEqual([]);
    expect(g.marks).toEqual([]);
  });

  it('a polygon needs 3..256 points and closes itself', () => {
    expect(shapeParamsSchema.safeParse({ shape: 'polygon', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }).success).toBe(false);
    expect(shapeParamsSchema.safeParse({ shape: 'polygon', points: Array.from({ length: 257 }, () => ({ x: 0, y: 0 })) }).success).toBe(false);
    const g = shapeGeometry(params({ shape: 'polygon', points: [{ x: 0, y: 1 }, { x: 0.5, y: 0 }, { x: 1, y: 1 }] }), 100, 100, 0);
    expect(g.outline!.map((c) => c.op).join('')).toBe('MLLZ');
    expect(shapeParamsSchema.safeParse({ shape: 'line', points: [{ x: 0, y: 0 }] }).success).toBe(false);
  });

  it('dashes fit whole around a closed path and end on a dash along an open one', () => {
    const square = flattenLocal(rectPath(0, 0, 100, 100, 0), true);
    expect(square.slice(-2)).toEqual([0, 0]);
    const closed = dashPieces(square, true, 4);
    const n = closed.filter((c) => c.op === 'M').length;
    expect(n).toBe(Math.round(400 / ((DASH_ON + 3) * 4)));
    const open = dashPieces([0, 0, 100, 0], false, 4);
    const ms = open.filter((c) => c.op === 'M');
    expect(ms[0].v).toEqual([0, 0]);
    expect(open[open.length - 1].v[0]).toBeCloseTo(100, 9);
    // A path shorter than one dash is one piece.
    expect(dashPieces([0, 0, 5, 0], false, 4)).toEqual([{ op: 'M', v: [0, 0] }, { op: 'L', v: [5, 0] }]);
  });

  it('dots are spaced evenly, with one on each end of an open path', () => {
    const d = dotCentres([0, 0, 100, 0], false, 5);
    expect(d[0]).toEqual([0, 0]);
    expect(d[d.length - 1]).toEqual([100, 0]);
    expect(d).toHaveLength(Math.round(100 / 10) + 1);
    const c = dotCentres(flattenLocal(ellipsePath(0, 0, 50, 50), true), true, 5);
    expect(c.length).toBeGreaterThan(25);
  });
});

describe('shape raster (MM222)', () => {
  it('a solid rectangle covers its box exactly (alpha × area) over a region one pixel wider', () => {
    const l = layer({ shape: 'rect', fill: { color: '#ff0000', alpha: 0.5 } }, { x: 0.5, y: 0.5, w: 0.4, h: 0.4, rotate: 0 });
    const ras = rasterizeShapeLayer(l, 200, 100)!;
    expect([ras.x0, ras.y0, ras.w, ras.h]).toEqual([59, 29, 82, 42]);
    let a = 0;
    for (let i = 3; i < ras.rgba.length; i += 4) a += ras.rgba[i];
    expect(a).toBeCloseTo(80 * 40 * 0.5, 1);
    expect(contentLayerRegion(l, 200, 100)).toEqual({ x0: 59, y0: 29, w: 82, h: 42 });
  });

  it('a gradient interpolates colour and alpha along from → to and clamps past the ends', () => {
    const l = layer({ shape: 'rect', fill: { color: '#000000', alpha: 1, gradient: { color: '#ffffff', alpha: 0.5, from: { x: 0, y: 0.5 }, to: { x: 1, y: 0.5 } } } }, { x: 0.5, y: 0.5, w: 1, h: 1, rotate: 0 });
    const ras = rasterizeShapeLayer(l, 100, 10)!;
    const at = (x: number) => {
      const i = ((5 - ras.y0) * ras.w + (x - ras.x0)) * 4;
      return [ras.rgba[i], ras.rgba[i + 3]];
    };
    // Pixel centres sit at t = 0.005 and 0.995: alpha 1 → 0.5 and black → white, both straight.
    const [r0, a0] = at(0);
    expect(a0).toBeCloseTo(1 - 0.5 * 0.005, 4);
    expect(r0 / a0).toBeCloseTo(0.005, 4);
    const [r99, a99] = at(99);
    expect(a99).toBeCloseTo(1 - 0.5 * 0.995, 4);
    expect(r99 / a99).toBeCloseTo(0.995, 4);
  });

  it('a line with arrow heads unites line and heads (alpha never doubles where they overlap)', () => {
    const l = layer({ shape: 'line', arrow: 'both', points: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], stroke: { color: '#ffffff', alpha: 0.5, width: 0.04 } }, { x: 0.5, y: 0.5, w: 0.8, h: 0.2, rotate: 0 });
    const ras = rasterizeShapeLayer(l, 200, 100)!;
    let max = 0;
    for (let i = 3; i < ras.rgba.length; i += 4) max = Math.max(max, ras.rgba[i]);
    expect(max).toBeCloseTo(0.5, 5);
    const list = shapeDrawList(l, 200, 100)!;
    const cov = shapeCoverages(list, shapeRegion(list, 200, 100)!);
    expect(cov.fill).toBeNull();
    expect(cov.line).not.toBeNull();
  });

  it('a fill-only shape with alpha 0 and no stroke draws nothing', () => {
    expect(rasterizeShapeLayer(layer({ shape: 'ellipse', fill: { color: '#ffffff', alpha: 0 } }), 100, 100)).toBeNull();
  });

  it('a rotated ellipse fills the same area as an unrotated one', () => {
    const a = layer({ shape: 'ellipse', fill: { color: '#ffffff', alpha: 1 } }, { x: 0.5, y: 0.5, w: 0.5, h: 0.3, rotate: 0 });
    const b = layer({ shape: 'ellipse', fill: { color: '#ffffff', alpha: 1 } }, { x: 0.5, y: 0.5, w: 0.5, h: 0.3, rotate: 37 });
    const area = (l: ShapeLayer) => {
      const list = shapeDrawList(l, 200, 200)!;
      const reg = shapeRegion(list, 200, 200)!;
      return sum(shapeCoverages(list, reg).fill!);
    };
    expect(area(a)).toBeCloseTo(Math.PI * 50 * 30, -1);
    expect(Math.abs(area(a) - area(b))).toBeLessThan(2);
  });

  it('an open centreline flattens open (no closing segment back to its start)', () => {
    const open = flattenPath([{ op: 'M', v: [0, 0] }, { op: 'L', v: [10, 0] }, { op: 'L', v: [10, 10] }], [1, 0, 0, 1, 0, 0], undefined, true);
    expect(open).toEqual([[0, 0, 10, 0, 10, 10]]);
    expect(fillCoverage(open, 12, 12).some((v) => v > 0)).toBe(true); // the filler still closes it, by design
  });
});
