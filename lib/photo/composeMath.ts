/**
 * MM221: pure maths of the Compose canvas tool (move, scale, rotate a text layer's box). Box units
 * are the doc's (centre x/y and w/h as fractions of the output, rotate in degrees about the
 * centre); pointer positions arrive normalised to the output (0..1). Lengths are compared in
 * output pixels (`W`, `H`) so a rotation is not skewed by the aspect ratio.
 */
import type { ContentBox } from '@/lib/photo/photoTypes';
import { trigDeg } from '@/lib/photo/text/raster';

export type BoxHandle = 'move' | 'rotate' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface Pt {
  x: number;
  y: number;
}

/** A point (normalised) into box-local output pixels (origin at the centre, axes along the box). */
export function toBoxLocal(box: ContentBox, p: Pt, W: number, H: number): Pt {
  const [c, s] = trigDeg(box.rotate);
  const dx = (p.x - box.x) * W;
  const dy = (p.y - box.y) * H;
  return { x: c * dx + s * dy, y: -s * dx + c * dy };
}

/** Box-local output pixels back to a normalised point. */
export function fromBoxLocal(box: Pick<ContentBox, 'x' | 'y' | 'rotate'>, l: Pt, W: number, H: number): Pt {
  const [c, s] = trigDeg(box.rotate);
  return { x: box.x + (c * l.x - s * l.y) / W, y: box.y + (s * l.x + c * l.y) / H };
}

/** The four corners (normalised), nw ne se sw. */
export function boxCorners(box: ContentBox, W: number, H: number): Pt[] {
  const hw = (box.w * W) / 2;
  const hh = (box.h * H) / 2;
  return [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ].map((l) => fromBoxLocal(box, l, W, H));
}

/** True when a normalised point is inside the (rotated) box. */
export function hitBox(box: ContentBox, p: Pt, W: number, H: number, padPx = 0): boolean {
  const l = toBoxLocal(box, p, W, H);
  return Math.abs(l.x) <= (box.w * W) / 2 + padPx && Math.abs(l.y) <= (box.h * H) / 2 + padPx;
}

const MIN_PX = 8;

/**
 * The box after dragging `handle` from `start` to `now` (both normalised), starting from `box0`.
 * Side and corner handles resize the opposite edge fixed (corners keep the aspect when `keep`);
 * `rotate` turns about the centre (15° steps when `snap`); `move` translates.
 */
export function dragBox(box0: ContentBox, handle: BoxHandle, start: Pt, now: Pt, W: number, H: number, opts: { keep?: boolean; snap?: boolean } = {}): ContentBox {
  if (handle === 'move') return { ...box0, x: box0.x + (now.x - start.x), y: box0.y + (now.y - start.y) };
  if (handle === 'rotate') {
    const a0 = Math.atan2((start.y - box0.y) * H, (start.x - box0.x) * W);
    const a1 = Math.atan2((now.y - box0.y) * H, (now.x - box0.x) * W);
    let r = box0.rotate + ((a1 - a0) * 180) / Math.PI;
    if (opts.snap) r = Math.round(r / 15) * 15;
    r = ((((r + 180) % 360) + 360) % 360) - 180;
    return { ...box0, rotate: Math.round(r * 100) / 100 };
  }
  const l = toBoxLocal(box0, now, W, H);
  const hw = (box0.w * W) / 2;
  const hh = (box0.h * H) / 2;
  let x0 = -hw;
  let x1 = hw;
  let y0 = -hh;
  let y1 = hh;
  if (handle.includes('w')) x0 = Math.min(l.x, x1 - MIN_PX);
  if (handle.includes('e')) x1 = Math.max(l.x, x0 + MIN_PX);
  if (handle.includes('n')) y0 = Math.min(l.y, y1 - MIN_PX);
  if (handle.includes('s')) y1 = Math.max(l.y, y0 + MIN_PX);
  if (opts.keep && handle.length === 2) {
    const k = Math.max((x1 - x0) / (2 * hw), (y1 - y0) / (2 * hh));
    const w = 2 * hw * k;
    const h = 2 * hh * k;
    if (handle.includes('w')) x0 = x1 - w;
    else x1 = x0 + w;
    if (handle.includes('n')) y0 = y1 - h;
    else y1 = y0 + h;
  }
  const c = fromBoxLocal(box0, { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, W, H);
  return { ...box0, x: c.x, y: c.y, w: (x1 - x0) / W, h: (y1 - y0) / H };
}
