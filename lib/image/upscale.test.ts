import { describe, expect, it } from 'vitest';

import { effectiveUpscaleScale, largestFittingScale, offeredUpscaleScales, upscaleFits, upscaleResultPixels } from './upscale';

// MM195: the same arithmetic as the API's CheckUpscaleOutput / LargestUpscaleScale.
const LIMIT = 67108864;

describe('MM195 upscale sizes and the result limit', () => {
  it('8 is offered only while the server has it on', () => {
    expect(offeredUpscaleScales(false)).toEqual([2, 4]);
    expect(offeredUpscaleScales(true)).toEqual([2, 4, 8]);
  });

  it('a 1024 x 1024 image just fits at 8x; one pixel more does not', () => {
    expect(upscaleResultPixels(1024, 1024, 8)).toBe(LIMIT);
    expect(upscaleFits({ width: 1024, height: 1024 }, 8, LIMIT)).toBe(true);
    expect(upscaleFits({ width: 1025, height: 1024 }, 8, LIMIT)).toBe(false);
  });

  it('an unknown size or limit fits (the API decides)', () => {
    expect(upscaleFits(null, 8, LIMIT)).toBe(true);
    expect(upscaleFits({ width: 9000, height: 9000 }, 4, null)).toBe(true);
  });

  it('the largest size that fits', () => {
    expect(largestFittingScale({ width: 640, height: 360 }, LIMIT, true)).toBe(8);
    expect(largestFittingScale({ width: 640, height: 360 }, LIMIT, false)).toBe(4);
    expect(largestFittingScale({ width: 2000, height: 1500 }, LIMIT, true)).toBe(4);
    expect(largestFittingScale({ width: 4000, height: 3000 }, LIMIT, true)).toBe(2);
    expect(largestFittingScale({ width: 6000, height: 4000 }, LIMIT, true)).toBeNull();
  });

  it('the size that runs: the choice when it fits and is offered, else the largest below it that does', () => {
    expect(effectiveUpscaleScale(8, { width: 640, height: 360 }, LIMIT, true)).toBe(8);
    expect(effectiveUpscaleScale(8, { width: 640, height: 360 }, LIMIT, false)).toBe(4);
    expect(effectiveUpscaleScale(8, { width: 2000, height: 1500 }, LIMIT, true)).toBe(4);
    expect(effectiveUpscaleScale(4, { width: 4000, height: 3000 }, LIMIT, true)).toBe(2);
    expect(effectiveUpscaleScale(2, { width: 640, height: 360 }, LIMIT, true)).toBe(2);
    expect(effectiveUpscaleScale(undefined, null, null, false)).toBe(4);
    expect(effectiveUpscaleScale(2, { width: 6000, height: 4000 }, LIMIT, true)).toBeNull();
  });
});
