/**
 * MM222 path goldens (design APERTURE_CONTENT_LAYERS.md §7.2): `shapeGeometry` over a fixed set of
 * params and box sizes, written to `lib/photo/fixtures/shape-paths.json` by `npm run photo:goldens`
 * and copied to the API (`internal/photo/testdata/shape-paths.json`). `shapePath.test.ts` and
 * `photo_render.py --selftest` both recompute every case and require each number to match within
 * 1e-6, so the TypeScript reference and the Python port cannot drift apart.
 */
import { join } from 'node:path';

import { shapeParamsSchema, type ShapeParams } from '@/lib/photo/photoTypes';
import { shapeGeometry, type ShapeGeometry } from './shapePath';

export const SHAPE_PATHS_FILE = join(__dirname, '..', 'fixtures', 'shape-paths.json');
export const SHAPE_PATH_TOLERANCE = 1e-6;

export interface ShapePathCase {
  name: string;
  params: Record<string, unknown>;
  /** Box size in output pixels and the stroke width in pixels. */
  bw: number;
  bh: number;
  sw: number;
}

const st = (width: number, dash = 'solid') => ({ color: '#ffffff', alpha: 1, width, dash });
const star = [
  { x: 0.5, y: 0 },
  { x: 0.62, y: 0.38 },
  { x: 1, y: 0.38 },
  { x: 0.7, y: 0.62 },
  { x: 0.8, y: 1 },
  { x: 0.5, y: 0.76 },
  { x: 0.2, y: 1 },
  { x: 0.3, y: 0.62 },
  { x: 0, y: 0.38 },
  { x: 0.38, y: 0.38 },
];

export const SHAPE_PATH_CASES: ShapePathCase[] = [
  { name: 'rect_plain', params: { shape: 'rect', stroke: st(0.01) }, bw: 200, bh: 120, sw: 4 },
  { name: 'rect_rounded', params: { shape: 'rect', radius: 0.25, stroke: st(0.01) }, bw: 200, bh: 120, sw: 4 },
  { name: 'rect_pill', params: { shape: 'rect', radius: 0.5 }, bw: 300, bh: 80, sw: 0 },
  { name: 'rect_rounded_dashed', params: { shape: 'rect', radius: 0.3, stroke: st(0.01, 'dash') }, bw: 180, bh: 140, sw: 3.5 },
  { name: 'ellipse_wide', params: { shape: 'ellipse', stroke: st(0.01) }, bw: 240, bh: 110, sw: 5 },
  { name: 'ellipse_dotted', params: { shape: 'ellipse', stroke: st(0.01, 'dot') }, bw: 160, bh: 160, sw: 6 },
  { name: 'ellipse_dashed', params: { shape: 'ellipse', stroke: st(0.01, 'dash') }, bw: 153.6, bh: 134.4, sw: 2.88 },
  { name: 'line_default', params: { shape: 'line', stroke: st(0.01) }, bw: 150, bh: 90, sw: 3 },
  { name: 'line_arrow_end', params: { shape: 'line', arrow: 'end', points: [{ x: 0.1, y: 0.9 }, { x: 0.95, y: 0.05 }], stroke: st(0.01) }, bw: 220, bh: 140, sw: 4 },
  { name: 'line_arrow_both_dashed', params: { shape: 'line', arrow: 'both', points: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], stroke: st(0.01, 'dash') }, bw: 260, bh: 40, sw: 3 },
  { name: 'line_dotted', params: { shape: 'line', points: [{ x: 0, y: 0 }, { x: 1, y: 0.3 }], stroke: st(0.01, 'dot') }, bw: 210, bh: 70, sw: 5 },
  { name: 'line_short_arrow', params: { shape: 'line', arrow: 'both', stroke: st(0.01) }, bw: 12, bh: 6, sw: 4 },
  { name: 'polygon_star', params: { shape: 'polygon', points: star, stroke: st(0.01) }, bw: 180, bh: 170, sw: 4 },
  { name: 'polygon_star_dotted', params: { shape: 'polygon', points: star, stroke: st(0.01, 'dot') }, bw: 153.6, bh: 144, sw: 3.456 },
  { name: 'polygon_triangle_dashed', params: { shape: 'polygon', points: [{ x: 0, y: 1 }, { x: 0.5, y: 0 }, { x: 1, y: 1 }], stroke: st(0.01, 'dash') }, bw: 140, bh: 120, sw: 4 },
  { name: 'no_stroke_ellipse', params: { shape: 'ellipse' }, bw: 90, bh: 60, sw: 0 },
];

export interface ShapePathGolden extends ShapePathCase {
  geometry: ShapeGeometry;
}

export function shapePathGoldens(): ShapePathGolden[] {
  return SHAPE_PATH_CASES.map((c) => ({ ...c, geometry: shapeGeometry(shapeParamsSchema.parse(c.params) as ShapeParams, c.bw, c.bh, c.sw) }));
}
