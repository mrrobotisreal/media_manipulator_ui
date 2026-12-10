/**
 * The TypeScript path filler (MM221, design APERTURE_CONTENT_LAYERS.md §6.5
 * item 3): the reference that renders the `text_*` goldens and the CPU
 * preview. The browser preview fills the same paths with Canvas 2D and the
 * server with Skia; all three produce a coverage map per region, and the
 * compositing that follows (raster.ts) is shared code.
 *
 * - `fillCoverage`: exact area coverage of the union of closed polylines,
 *   non-zero winding, by signed-area accumulation (the font-rs method):
 *   every edge adds its signed area to the cells it crosses and a prefix sum
 *   per row turns it into coverage, clamped to 1 (overlaps of same-direction
 *   contours are the union).
 * - `strokeCoverage`: a round-join stroke of half width `r`: the set of
 *   points within `r` of the contours, anti-aliased by the distance of the
 *   pixel centre (`clamp(r + 0.5 - d, 0, 1)`).
 *
 * Coordinates are region pixels: pixel (i, j) covers [i, i+1] x [j, j+1].
 */

/** Non-zero area coverage (0..1) of closed contours over a `w`×`h` region. */
export function fillCoverage(contours: readonly number[][], w: number, h: number): Float32Array {
  const stride = w + 2;
  const acc = new Float32Array(stride * (h + 1));
  for (const c of contours) {
    const n = c.length / 2;
    for (let k = 0; k < n; k += 1) {
      const j = (k + 1) % n;
      clipAndDraw(acc, stride, w, h, c[k * 2], c[k * 2 + 1], c[j * 2], c[j * 2 + 1]);
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    let a = 0;
    const row = y * stride;
    for (let x = 0; x < w; x += 1) {
      a += acc[row + x];
      const v = Math.abs(a);
      out[y * w + x] = v > 1 ? 1 : v;
    }
  }
  return out;
}

/** Split an edge at x = 0 and x = w: the left part is pinned to x = 0 (same winding for every pixel to its right), the right part is dropped. */
function clipAndDraw(acc: Float32Array, stride: number, w: number, h: number, x0: number, y0: number, x1: number, y1: number): void {
  if (y0 === y1) return;
  const cuts: number[] = [0, 1];
  for (const xb of [0, w]) {
    if ((x0 < xb && x1 > xb) || (x0 > xb && x1 < xb)) cuts.push((xb - x0) / (x1 - x0));
  }
  cuts.sort((a, b) => a - b);
  for (let i = 0; i + 1 < cuts.length; i += 1) {
    const ta = cuts[i];
    const tb = cuts[i + 1];
    if (tb - ta <= 0) continue;
    let ax = x0 + (x1 - x0) * ta;
    const ay = y0 + (y1 - y0) * ta;
    let bx = x0 + (x1 - x0) * tb;
    const by = y0 + (y1 - y0) * tb;
    const mid = (ax + bx) / 2;
    if (mid >= w) continue;
    if (mid <= 0) {
      ax = 0;
      bx = 0;
    } else {
      ax = Math.min(w, Math.max(0, ax));
      bx = Math.min(w, Math.max(0, bx));
    }
    drawLine(acc, stride, h, ax, ay, bx, by);
  }
}

function drawLine(acc: Float32Array, stride: number, h: number, ax: number, ay: number, bx: number, by: number): void {
  if (ay === by) return;
  let dir = 1;
  let x0 = ax;
  let y0 = ay;
  let x1 = bx;
  let y1 = by;
  if (y0 > y1) {
    dir = -1;
    [x0, y0, x1, y1] = [bx, by, ax, ay];
  }
  if (y1 <= 0 || y0 >= h) return;
  const dxdy = (x1 - x0) / (y1 - y0);
  let x = x0;
  if (y0 < 0) {
    x -= y0 * dxdy;
    y0 = 0;
  }
  if (y1 > h) y1 = h;
  const yStart = Math.floor(y0);
  const yEnd = Math.min(h, Math.ceil(y1));
  for (let y = yStart; y < yEnd; y += 1) {
    const row = y * stride;
    const dy = Math.min(y + 1, y1) - Math.max(y, y0);
    if (dy <= 0) continue;
    const xnext = x + dxdy * dy;
    const d = dy * dir;
    const xa = x < xnext ? x : xnext;
    const xb = x < xnext ? xnext : x;
    const xaFloor = Math.floor(xa);
    const xai = xaFloor;
    const xbCeil = Math.ceil(xb);
    const xbi = xbCeil;
    if (xbi <= xai + 1) {
      const xmf = 0.5 * (x + xnext) - xaFloor;
      acc[row + xai] += d - d * xmf;
      acc[row + xai + 1] += d * xmf;
    } else {
      const s = 1 / (xb - xa);
      const xaf = xa - xaFloor;
      const a0 = 0.5 * s * (1 - xaf) * (1 - xaf);
      const xbf = xb - xbCeil + 1;
      const am = 0.5 * s * xbf * xbf;
      acc[row + xai] += d * a0;
      if (xbi === xai + 2) {
        acc[row + xai + 1] += d * (1 - a0 - am);
      } else {
        const a1 = s * (1.5 - xaf);
        acc[row + xai + 1] += d * (a1 - a0);
        for (let xi = xai + 2; xi < xbi - 1; xi += 1) acc[row + xi] += d * s;
        const a2 = a1 + (xbi - xai - 3) * s;
        acc[row + xbi - 1] += d * (1 - a2 - am);
      }
      acc[row + xbi] += d * am;
    }
    x = xnext;
  }
}

/** Round-join stroke coverage: pixels whose centre lies within `r` (+ half a pixel of anti-aliasing) of an edge. */
export function strokeCoverage(contours: readonly number[][], r: number, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  if (r <= 0) return out;
  const reach = r + 0.5;
  const cell = Math.max(8, Math.ceil(reach * 2));
  const gw = Math.ceil(w / cell) + 1;
  const gh = Math.ceil(h / cell) + 1;
  const bins: number[][] = Array.from({ length: gw * gh }, () => []);
  const segs: number[] = [];
  for (const c of contours) {
    const n = c.length / 2;
    for (let k = 0; k < n; k += 1) {
      const j = (k + 1) % n;
      const x0 = c[k * 2];
      const y0 = c[k * 2 + 1];
      const x1 = c[j * 2];
      const y1 = c[j * 2 + 1];
      const lo = (v: number, max: number) => Math.max(0, Math.min(max - 1, Math.floor(v / cell)));
      const cx0 = lo(Math.min(x0, x1) - reach, gw);
      const cx1 = lo(Math.max(x0, x1) + reach, gw);
      const cy0 = lo(Math.min(y0, y1) - reach, gh);
      const cy1 = lo(Math.max(y0, y1) + reach, gh);
      if (Math.max(x0, x1) + reach < 0 || Math.min(x0, x1) - reach > w || Math.max(y0, y1) + reach < 0 || Math.min(y0, y1) - reach > h) continue;
      const id = segs.length / 4;
      segs.push(x0, y0, x1, y1);
      for (let gy = cy0; gy <= cy1; gy += 1) for (let gx = cx0; gx <= cx1; gx += 1) bins[gy * gw + gx].push(id);
    }
  }
  for (let y = 0; y < h; y += 1) {
    const py = y + 0.5;
    for (let x = 0; x < w; x += 1) {
      const px = x + 0.5;
      const list = bins[Math.floor(py / cell) * gw + Math.floor(px / cell)];
      if (list.length === 0) continue;
      let best = Infinity;
      for (const id of list) {
        const o = id * 4;
        const ax = segs[o];
        const ay = segs[o + 1];
        const vx = segs[o + 2] - ax;
        const vy = segs[o + 3] - ay;
        const len2 = vx * vx + vy * vy;
        let t = len2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / len2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = px - (ax + t * vx);
        const dy = py - (ay + t * vy);
        const d2 = dx * dx + dy * dy;
        if (d2 < best) best = d2;
      }
      const v = reach - Math.sqrt(best);
      if (v > 0) out[y * w + x] = v > 1 ? 1 : v;
    }
  }
  return out;
}
