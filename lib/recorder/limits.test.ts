import { describe, expect, it } from 'vitest';

import { AUDIO_LIMIT_MS, COUNTDOWN_MS, VIDEO_LIMIT_MS, formatClock, inCountdown, limitFor, limitMinutes, limitReached, remainingMs } from './limits';

describe('recorder limits (MM203 decision 5)', () => {
  it('states 30 minutes for screen and camera, 60 for the microphone', () => {
    expect(limitFor('screen')).toBe(VIDEO_LIMIT_MS);
    expect(limitFor('camera')).toBe(30 * 60 * 1000);
    expect(limitFor('audio')).toBe(AUDIO_LIMIT_MS);
    expect(limitMinutes('screen')).toBe(30);
    expect(limitMinutes('audio')).toBe(60);
  });

  it('shows the countdown only in the last minute and stops at the limit', () => {
    expect(inCountdown('screen', VIDEO_LIMIT_MS - COUNTDOWN_MS - 1)).toBe(false);
    expect(inCountdown('screen', VIDEO_LIMIT_MS - COUNTDOWN_MS)).toBe(true);
    expect(inCountdown('screen', VIDEO_LIMIT_MS - 1)).toBe(true);
    expect(inCountdown('screen', VIDEO_LIMIT_MS)).toBe(false);
    expect(limitReached('screen', VIDEO_LIMIT_MS - 1)).toBe(false);
    expect(limitReached('screen', VIDEO_LIMIT_MS)).toBe(true);
    expect(remainingMs('audio', AUDIO_LIMIT_MS + 5)).toBe(0);
  });

  it('formats the clock as m:ss, or h:mm:ss past an hour', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(59_999)).toBe('0:59');
    expect(formatClock(30 * 60 * 1000)).toBe('30:00');
    expect(formatClock(3_600_000 + 61_000)).toBe('1:01:01');
    expect(formatClock(-5)).toBe('0:00');
  });
});
