import { afterEach, describe, expect, it } from 'vitest';

import { noteJobStems, resetJobStemsForTests, stemsPropOf, takeJobStems } from './jobStems';

afterEach(resetJobStemsForTests);

describe('MM201 job stems property', () => {
  it('only a split carries stems, and only 2, 4 or 6', () => {
    expect(stemsPropOf({ ai: { operation: 'split_stems', stems: 4 } })).toEqual({ stems: 4 });
    expect(stemsPropOf({ ai: { operation: 'split_stems', stems: 6 } })).toEqual({ stems: 6 });
    expect(stemsPropOf({ ai: { operation: 'split_stems', stems: 3 } })).toEqual({});
    expect(stemsPropOf({ ai: { operation: 'split_stems', stems: '4' } })).toEqual({});
    expect(stemsPropOf({ ai: { operation: 'remove_vocals', stems: 4 } })).toEqual({});
    expect(stemsPropOf(null)).toEqual({});
    expect(stemsPropOf({})).toEqual({});
  });

  it('the started count reaches the terminal event once', () => {
    noteJobStems('j1', { ai: { operation: 'split_stems', stems: 2 } });
    noteJobStems('j2', { ai: { operation: 'remove_vocals' } });
    expect(takeJobStems('j1')).toEqual({ stems: 2 });
    expect(takeJobStems('j1')).toEqual({});
    expect(takeJobStems('j2')).toEqual({});
  });
});
