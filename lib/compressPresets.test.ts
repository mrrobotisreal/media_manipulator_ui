import { describe, expect, it } from 'vitest';

import {
  IMAGE_SIZE_PRESETS,
  IMAGE_TARGET_BOUNDS,
  MB,
  VIDEO_SIZE_PRESETS,
  VIDEO_TARGET_BOUNDS,
  alreadyUnderTarget,
  imagePresetForBytes,
  presetFromHash,
  targetBytesFrom,
  videoPresetBytes,
  videoPresetForBytes,
} from './compressPresets';

describe('compress presets (MM185)', () => {
  // Acceptance 4: a preset without its source address and the day it was read fails here.
  it('every video preset names its source address and the date it was read', () => {
    expect(VIDEO_SIZE_PRESETS.map((p) => p.id)).toEqual(['discord', 'whatsapp', 'email']);
    for (const p of VIDEO_SIZE_PRESETS) {
      expect(p.source, p.id).toMatch(/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\//);
      expect(p.readOn, p.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(p.readOn)), p.id).toBe(false);
      expect(p.platform.trim(), p.id).not.toBe('');
      expect(Number.isInteger(p.megabytes) && p.megabytes > 0, p.id).toBe(true);
    }
    // Each platform's address is its own domain, never a third party's summary.
    expect(new URL(VIDEO_SIZE_PRESETS[0].source).hostname).toMatch(/discord\.com$/);
    expect(new URL(VIDEO_SIZE_PRESETS[1].source).hostname).toMatch(/whatsapp\.com$/);
    expect(new URL(VIDEO_SIZE_PRESETS[2].source).hostname).toMatch(/google\.com$/);
  });

  it('every preset size is one the API accepts', () => {
    for (const p of VIDEO_SIZE_PRESETS) {
      expect(videoPresetBytes(p)).toBeGreaterThanOrEqual(VIDEO_TARGET_BOUNDS.min);
      expect(videoPresetBytes(p)).toBeLessThanOrEqual(VIDEO_TARGET_BOUNDS.max);
    }
    for (const p of IMAGE_SIZE_PRESETS) {
      expect(p.bytes).toBeGreaterThanOrEqual(IMAGE_TARGET_BOUNDS.min);
      expect(p.bytes).toBeLessThanOrEqual(IMAGE_TARGET_BOUNDS.max);
    }
  });

  it('a size and a chip find each other', () => {
    expect(videoPresetForBytes(20 * MB)?.id).toBe('discord');
    expect(videoPresetForBytes(21 * MB)).toBeUndefined();
    expect(imagePresetForBytes(100_000)?.id).toBe('100kb');
    expect(imagePresetForBytes(99_999)).toBeUndefined();
  });

  it('reads a preset from an anchor', () => {
    expect(presetFromHash('#discord')).toBe('discord');
    expect(presetFromHash('#WhatsApp')).toBe('whatsapp');
    expect(presetFromHash('email')).toBe('email');
    expect(presetFromHash('#faq')).toBeUndefined();
    expect(presetFromHash('')).toBeUndefined();
  });

  it('a file at or under the target is already small enough', () => {
    expect(alreadyUnderTarget(19 * MB, 20 * MB)).toBe(true);
    expect(alreadyUnderTarget(20 * MB, 20 * MB)).toBe(true);
    expect(alreadyUnderTarget(20 * MB + 1, 20 * MB)).toBe(false);
    expect(alreadyUnderTarget(5, 0)).toBe(false);
  });

  it('a typed size becomes bytes inside the API bounds', () => {
    expect(targetBytesFrom(10, MB, VIDEO_TARGET_BOUNDS)).toBe(10 * MB);
    expect(targetBytesFrom(9.6, MB, VIDEO_TARGET_BOUNDS)).toBe(9_600_000);
    expect(targetBytesFrom(0.01, MB, VIDEO_TARGET_BOUNDS)).toBe(VIDEO_TARGET_BOUNDS.min);
    expect(targetBytesFrom('', MB, VIDEO_TARGET_BOUNDS)).toBeNull();
    expect(targetBytesFrom(-3, MB, VIDEO_TARGET_BOUNDS)).toBeNull();
  });
});
