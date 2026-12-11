/**
 * MM236: the cost of a restoration run and its upgrade line, from served numbers only. The
 * fixtures use numbers no default has (12 s units, 24/48 s clips, 3 and 7 minute long modes),
 * so a test that passes is not passing on a literal.
 */
import { describe, expect, it } from 'vitest';

import type { TierDescriptor } from '@/lib/auth/accountApi';
import type { RestoreCapabilities } from '@/lib/restoreTypes';
import {
  formatRestoreDuration,
  formatRestoreLength,
  planRestoreLimits,
  restoreAIJobs,
  restoreModeFrames,
  restoreModeLimit,
  restoreUpgradeLine,
} from './restoreRunPlan';

const caps = (over: Partial<RestoreCapabilities> = {}): RestoreCapabilities => ({
  enabled: true,
  maxClipSeconds: 24,
  recommendedClipSeconds: 8,
  maxFrames: 600,
  maxSourceWidth: 1600,
  maxSourceHeight: 900,
  maxUploadSizeBytes: 1 << 30,
  resultLinkTtlSeconds: 3600,
  models: [],
  aiJobSeconds: 12,
  chunkFrames: 300,
  long: { offered: true, allowed: false, maxSeconds: 420, maxFrames: 10500, models: ['realesrgan'], maxSourceWidth: 960, maxSourceHeight: 540 },
  ...over,
});

const row = (tier: TierDescriptor['tier'], clip: number, long: number): TierDescriptor => ({
  tier,
  limits: { restoreClipSeconds: clip, restoreLongSeconds: long } as TierDescriptor['limits'],
});
const TIERS = [row('anonymous', 12, 0), row('free', 24, 0), row('premium', 48, 180), row('pro', 48, 420)];

describe('restoreAIJobs: one AI job per started unit', () => {
  it.each([
    [1, 1],
    [12, 1],
    [12.0000001, 1],
    [12.001, 2],
    [24, 2],
    [24.5, 3],
    [420, 35],
  ])('%s s at 12 s a unit = %s', (seconds, jobs) => {
    expect(restoreAIJobs(seconds, 12)).toBe(jobs);
  });

  it('an API without the unit charges one job a run', () => {
    expect(restoreAIJobs(40, undefined)).toBe(1);
  });
});

describe('limits per mode', () => {
  it('compare reads the caller clip; long reads the long block only when allowed', () => {
    expect(restoreModeLimit(caps(), 'compare')).toBe(24);
    expect(restoreModeLimit(caps(), 'long')).toBe(0);
    const allowed = caps({ long: { ...caps().long!, allowed: true } });
    expect(restoreModeLimit(allowed, 'long')).toBe(420);
    expect(restoreModeFrames(allowed, 'long')).toBe(10500);
    expect(restoreModeFrames(allowed, 'compare')).toBe(600);
  });

  it('plan rows from /api/tiers, zero when an API predates them', () => {
    expect(planRestoreLimits(TIERS, 'premium')).toEqual({ clip: 48, long: 180 });
    expect(planRestoreLimits([{ tier: 'free', limits: {} as TierDescriptor['limits'] }], 'free')).toEqual({ clip: 0, long: 0 });
  });
});

describe('restoreUpgradeLine (decision 11)', () => {
  const base = { mode: 'compare' as const, lockedLongAsked: false, atLimit: true, tiers: TIERS };

  it('anonymous at the clip limit: the free plan clip, from the served table', () => {
    expect(restoreUpgradeLine({ ...base, tier: 'anonymous', caps: caps({ maxClipSeconds: 12 }) })).toEqual({
      kind: 'signupClip', current: 12, next: 24, placement: 'restore_clip_cap',
    });
  });

  it('free at the clip limit: Premium long mode', () => {
    expect(restoreUpgradeLine({ ...base, tier: 'free', caps: caps() })).toEqual({
      kind: 'premiumLong', current: 24, next: 180, placement: 'restore_clip_cap',
    });
  });

  it('the locked Long video switch: Premium long mode, placement restore_long_mode', () => {
    expect(restoreUpgradeLine({ ...base, atLimit: false, lockedLongAsked: true, tier: 'free', caps: caps() })).toMatchObject({
      kind: 'premiumLong', next: 180, placement: 'restore_long_mode',
    });
  });

  it('Premium in long mode at its limit: Pro', () => {
    const premium = caps({ long: { ...caps().long!, allowed: true, maxSeconds: 180 } });
    expect(restoreUpgradeLine({ ...base, mode: 'long', tier: 'premium', caps: premium })).toEqual({
      kind: 'proLong', current: 180, next: 420, placement: 'restore_clip_cap',
    });
  });

  it('nothing below the limit, nothing above Pro, nothing without the table', () => {
    expect(restoreUpgradeLine({ ...base, atLimit: false, tier: 'free', caps: caps() })).toBeNull();
    expect(restoreUpgradeLine({ ...base, mode: 'long', tier: 'pro', caps: caps({ long: { ...caps().long!, allowed: true } }) })).toBeNull();
    expect(restoreUpgradeLine({ ...base, tier: 'free', caps: caps(), tiers: undefined })).toBeNull();
  });

  it('no line for free when no plan has long mode', () => {
    const noLong = [row('anonymous', 12, 0), row('free', 24, 0), row('premium', 24, 0), row('pro', 24, 0)];
    expect(restoreUpgradeLine({ ...base, tier: 'free', caps: caps(), tiers: noLong })).toBeNull();
  });
});

describe('formatting', () => {
  it('lengths in words: whole minutes as minutes, else seconds', () => {
    expect(formatRestoreLength(420, 'en-US')).toBe('7 minutes');
    expect(formatRestoreLength(24, 'en-US')).toBe('24 seconds');
    expect(formatRestoreLength(90, 'en-US')).toBe('90 seconds');
  });

  it('processing time: seconds, minutes, then hours', () => {
    expect(formatRestoreDuration(40, 'en-US')).toBe('40 seconds');
    expect(formatRestoreDuration(25 * 60, 'en-US')).toBe('25 minutes');
    expect(formatRestoreDuration(4.25 * 3600, 'en-US')).toBe('4.3 hours');
  });

  it('Western digits in every locale', () => {
    expect(formatRestoreLength(420, 'ar-SA')).toMatch(/7/);
  });
});
