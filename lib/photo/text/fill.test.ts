import { describe, expect, it } from 'vitest';
import { fillCoverage, strokeCoverage } from './fill';

const rect = (x0: number, y0: number, x1: number, y1: number, cw = true) =>
  cw ? [x0, y0, x1, y0, x1, y1, x0, y1] : [x0, y0, x0, y1, x1, y1, x1, y0];
const sum = (a: Float32Array) => a.reduce((s, v) => s + v, 0);

describe('fillCoverage (MM221)', () => {
  it('covers a pixel-aligned square exactly', () => {
    const c = fillCoverage([rect(2, 2, 6, 5)], 8, 8);
    expect(sum(c)).toBeCloseTo(12, 5);
    expect(c[3 * 8 + 3]).toBe(1);
    expect(c[0]).toBe(0);
  });

  it('measures fractional x exactly and y within 1/32', () => {
    const c = fillCoverage([rect(1.25, 1.5, 3.75, 2.5)], 6, 4);
    expect(c[1 * 6 + 1]).toBeCloseTo(0.75 * 0.5, 2);
    expect(c[2 * 6 + 3]).toBeCloseTo(0.75 * 0.5, 2);
    expect(sum(c)).toBeCloseTo(2.5, 2);
  });

  it('is the union of overlapping same-direction contours (non-zero), never a sum', () => {
    const a = fillCoverage([rect(1, 1, 5, 5), rect(3, 3, 7, 7)], 8, 8);
    expect(sum(a)).toBeCloseTo(16 + 16 - 4, 4);
    expect(Math.max(...a)).toBe(1);
  });

  it('cuts holes wound the other way', () => {
    const c = fillCoverage([rect(0, 0, 6, 6), rect(2, 2, 4, 4, false)], 6, 6);
    expect(sum(c)).toBeCloseTo(36 - 4, 4);
    expect(c[2 * 6 + 2]).toBe(0);
  });

  it('clips to the region', () => {
    const c = fillCoverage([rect(-3, -3, 2, 2)], 4, 4);
    expect(sum(c)).toBeCloseTo(4, 4);
  });
});

describe('strokeCoverage (MM221)', () => {
  it('covers the band within r of an edge, with area-sampled edges', () => {
    // A horizontal edge at y = 5 (a long thin rectangle's top side), r = 1: rows 4 and 5 fully, nothing beyond.
    const c = strokeCoverage([[-10, 5, 30, 5, 30, 50, -10, 50]], 1, 20, 10);
    expect(c[4 * 20 + 10]).toBeCloseTo(1, 2);
    expect(c[5 * 20 + 10]).toBeCloseTo(1, 2);
    expect(c[3 * 20 + 10]).toBeCloseTo(0, 2);
    // r = 1.5: half of rows 3 and 6
    const h = strokeCoverage([[-10, 5, 30, 5, 30, 50, -10, 50]], 1.5, 20, 10);
    expect(h[3 * 20 + 10]).toBeCloseTo(0.5, 1);
    expect(h[6 * 20 + 10]).toBeCloseTo(0.5, 1);
  });

  it('covers a pixel two strokes meet inside (no seam)', () => {
    // Two vertical edges 1.6 px apart with r = 1.15: the gap between them is entirely covered.
    const c = strokeCoverage([rect(2, -5, 3.6, 20)], 1.15, 6, 8);
    expect(c[4 * 6 + 2]).toBeGreaterThan(0.99);
    expect(c[4 * 6 + 3]).toBeGreaterThan(0.99);
  });

  it('is empty for r = 0', () => {
    expect(sum(strokeCoverage([rect(1, 1, 3, 3)], 0, 4, 4))).toBe(0);
  });
});
