import { describe, expect, it } from 'vitest';
import { summarizeSize, summarizeTarget } from './sizeSummary';

describe('summarizeSize (MM182)', () => {
  it('a compress task leads with the saving', () => {
    expect(summarizeSize({ before: 48_200_000, after: 12_100_000, compression: true })).toEqual({
      key: 'smaller', before: 48_200_000, after: 12_100_000, savedPercent: 75, emphasis: true, lowerQualityHint: false,
    });
  });

  it('other conversions show the two sizes plainly', () => {
    expect(summarizeSize({ before: 2_000, after: 500 })).toEqual({
      key: 'sizes', before: 2_000, after: 500, emphasis: false, lowerQualityHint: false,
    });
  });

  it('a larger result says so, and only a compress task suggests a lower quality', () => {
    expect(summarizeSize({ before: 1_000, after: 1_200, compression: true })).toMatchObject({ key: 'larger', lowerQualityHint: true, emphasis: false });
    expect(summarizeSize({ before: 1_000, after: 1_200 })).toMatchObject({ key: 'larger', lowerQualityHint: false });
    // Even one byte larger is larger, never a negative saving.
    expect(summarizeSize({ before: 1_000_000, after: 1_000_001, compression: true })).toMatchObject({ key: 'larger' });
  });

  it('equal or under 1% saved is the plain two sizes, with the hint on a compress task', () => {
    expect(summarizeSize({ before: 1_000, after: 1_000, compression: true })).toEqual({
      key: 'sizes', before: 1_000, after: 1_000, emphasis: false, lowerQualityHint: true,
    });
    expect(summarizeSize({ before: 1_000, after: 996, compression: true })).toMatchObject({ key: 'sizes', lowerQualityHint: true });
    expect(summarizeSize({ before: 1_000, after: 1_000 })).toMatchObject({ key: 'sizes', lowerQualityHint: false });
    expect(summarizeSize({ before: 1_000, after: 990, compression: true })).toMatchObject({ key: 'smaller', savedPercent: 1 });
  });

  it('no original size (history, shared) gives the result size only', () => {
    expect(summarizeSize({ after: 4_096, compression: true })).toEqual({ key: 'resultOnly', after: 4_096 });
    expect(summarizeSize({ before: 0, after: 4_096 })).toEqual({ key: 'resultOnly', after: 4_096 });
  });

  it('no usable result size shows nothing', () => {
    expect(summarizeSize({ before: 1_000 })).toBeNull();
    expect(summarizeSize({ before: 1_000, after: 0 })).toBeNull();
    expect(summarizeSize({ before: 1_000, after: Number.NaN })).toBeNull();
  });
});

describe('summarizeTarget (MM185: "Target 10 MB, result 9.6 MB")', () => {
  it('a target and a result give the line, met when the result is at or under it', () => {
    expect(summarizeTarget({ target: 10_000_000, after: 9_600_000 })).toEqual({ target: 10_000_000, after: 9_600_000, met: true });
    expect(summarizeTarget({ target: 10_000_000, after: 10_000_000 })).toMatchObject({ met: true });
    expect(summarizeTarget({ target: 10_000_000, after: 10_000_001 })).toMatchObject({ met: false });
  });
  it('no target (a quality job) or no result size shows nothing', () => {
    expect(summarizeTarget({ after: 9_600_000 })).toBeNull();
    expect(summarizeTarget({ target: 10_000_000 })).toBeNull();
    expect(summarizeTarget({ target: 0, after: 5 })).toBeNull();
  });
});
