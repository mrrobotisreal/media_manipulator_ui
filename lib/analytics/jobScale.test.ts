import { afterEach, describe, expect, it } from 'vitest';

import { noteJobScale, resetJobScaleForTests, scalePropOf, takeJobScale } from './jobScale';

afterEach(resetJobScaleForTests);

describe('MM195 job scale property', () => {
  it('only an AI upscale carries scale, and only 2, 4 or 8 (4 when it sends none)', () => {
    expect(scalePropOf({ ai: { operation: 'ai_upscale', upscaleScale: 2 } })).toEqual({ scale: 2 });
    expect(scalePropOf({ ai: { operation: 'ai_upscale', upscaleScale: 8 } })).toEqual({ scale: 8 });
    expect(scalePropOf({ ai: { operation: 'ai_upscale' } })).toEqual({ scale: 4 });
    expect(scalePropOf({ ai: { operation: 'ai_upscale', upscaleScale: 3 } })).toEqual({});
    expect(scalePropOf({ ai: { operation: 'ai_upscale', upscaleScale: '8' } })).toEqual({});
    expect(scalePropOf({ ai: { operation: 'remove_background', upscaleScale: 4 } })).toEqual({});
    expect(scalePropOf(null)).toEqual({});
    expect(scalePropOf({})).toEqual({});
  });

  it('the started size reaches the terminal event once', () => {
    noteJobScale('j1', { ai: { operation: 'ai_upscale', upscaleScale: 8 } });
    noteJobScale('j2', { ai: { operation: 'face_privacy' } });
    expect(takeJobScale('j1')).toEqual({ scale: 8 });
    expect(takeJobScale('j1')).toEqual({});
    expect(takeJobScale('j2')).toEqual({});
  });
});
