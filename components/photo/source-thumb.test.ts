import { describe, expect, it, vi } from 'vitest';

import { SOURCE_THUMB_SIDE, sourceThumb } from './source-thumb';

/** A fake 2D canvas whose pixels are a known ramp, recording the draw size. */
function fakeCanvas(opts: { noContext?: boolean; throws?: boolean } = {}) {
  const drawn: number[][] = [];
  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => {
      if (opts.noContext) return null;
      return {
        drawImage: (_img: unknown, x: number, y: number, w: number, h: number) => {
          if (opts.throws) throw new Error('tainted');
          drawn.push([x, y, w, h]);
        },
        getImageData: (_x: number, _y: number, w: number, h: number) => ({
          data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => i % 256),
        }),
      };
    }),
  };
  return { canvas, drawn };
}

const bitmap = {} as CanvasImageSource;

describe('sourceThumb (MM230: derived from the source, as the old effect computed it)', () => {
  it('is null without a source and never creates a canvas', () => {
    const create = vi.fn();
    expect(sourceThumb(null, create)).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('fits the long side to 96 px, keeps the aspect, and stores bytes / 255 as floats', () => {
    const { canvas, drawn } = fakeCanvas();
    const t = sourceThumb({ bitmap, width: 4000, height: 3000 }, () => canvas as unknown as HTMLCanvasElement);
    expect(t).not.toBeNull();
    expect([t?.width, t?.height]).toEqual([SOURCE_THUMB_SIDE, 72]);
    expect([canvas.width, canvas.height]).toEqual([96, 72]);
    expect(drawn).toEqual([[0, 0, 96, 72]]);
    expect(canvas.getContext).toHaveBeenCalledWith('2d', { willReadFrequently: true });
    expect(t?.data).toBeInstanceOf(Float32Array);
    expect(t?.data.length).toBe(96 * 72 * 4);
    expect(t?.data[0]).toBe(0);
    expect(t?.data[255]).toBeCloseTo(1, 6);
    expect(t?.data[128]).toBeCloseTo(128 / 255, 6);
  });

  it('never upscales a small source and keeps at least 1 px on each side', () => {
    const small = fakeCanvas();
    const a = sourceThumb({ bitmap, width: 40, height: 30 }, () => small.canvas as unknown as HTMLCanvasElement);
    expect([a?.width, a?.height]).toEqual([40, 30]);
    const thin = fakeCanvas();
    const b = sourceThumb({ bitmap, width: 5000, height: 10 }, () => thin.canvas as unknown as HTMLCanvasElement);
    expect([b?.width, b?.height]).toEqual([96, 1]);
  });

  it('is null when the browser has no 2D context or the draw throws', () => {
    const none = fakeCanvas({ noContext: true });
    expect(sourceThumb({ bitmap, width: 100, height: 100 }, () => none.canvas as unknown as HTMLCanvasElement)).toBeNull();
    const bad = fakeCanvas({ throws: true });
    expect(sourceThumb({ bitmap, width: 100, height: 100 }, () => bad.canvas as unknown as HTMLCanvasElement)).toBeNull();
  });
});
