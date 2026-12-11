import { describe, expect, it } from 'vitest';

import { boxCorners, dragBox, fromBoxLocal, hitBox, toBoxLocal } from './composeMath';

const W = 1500;
const H = 1000;
const box = { x: 0.5, y: 0.5, w: 0.4, h: 0.1, rotate: 0 };
const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-9);

describe('compose box maths (MM221)', () => {
  it('local ⇄ normalised round-trips at any rotation', () => {
    for (const rotate of [0, 30, -90, 179]) {
      const b = { ...box, rotate };
      const p = { x: 0.61, y: 0.47 };
      const back = fromBoxLocal(b, toBoxLocal(b, p, W, H), W, H);
      close(back.x, p.x);
      close(back.y, p.y);
    }
  });

  it('hit-tests the rotated box and returns its corners', () => {
    expect(hitBox(box, { x: 0.69, y: 0.5 }, W, H)).toBe(true);
    expect(hitBox(box, { x: 0.71, y: 0.5 }, W, H)).toBe(false);
    const r = { ...box, rotate: 90 };
    expect(hitBox(r, { x: 0.5, y: 0.75 }, W, H)).toBe(true);
    const c = boxCorners(box, W, H);
    close(c[0].x, 0.3);
    close(c[2].y, 0.55);
  });

  it('moves, resizes with the opposite edge fixed, keeps aspect on corners, rotates with snapping', () => {
    const m = dragBox(box, 'move', { x: 0.5, y: 0.5 }, { x: 0.6, y: 0.4 }, W, H);
    close(m.x, 0.6);
    close(m.y, 0.4);
    const e = dragBox(box, 'e', { x: 0.7, y: 0.5 }, { x: 0.8, y: 0.5 }, W, H);
    close(e.w, 0.5);
    close(e.x - e.w / 2, 0.3);
    const se = dragBox(box, 'se', { x: 0.7, y: 0.55 }, { x: 0.9, y: 0.56 }, W, H, { keep: true });
    close(se.w / se.h, box.w / box.h);
    const rot = dragBox(box, 'rotate', { x: 0.5, y: 0.3 }, { x: 0.5 + 0.2 / 1.5, y: 0.5 }, W, H, { snap: true });
    expect(rot.rotate).toBe(90);
    expect(dragBox({ ...box, rotate: 170 }, 'rotate', { x: 0.7, y: 0.5 }, { x: 0.5, y: 0.7 }, W, H).rotate).toBeCloseTo(-100, 5);
  });

  it('never collapses below 8 px', () => {
    const tiny = dragBox(box, 'w', { x: 0.3, y: 0.5 }, { x: 0.99, y: 0.5 }, W, H);
    close(tiny.w * W, 8);
  });
});
