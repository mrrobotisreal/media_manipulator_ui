/**
 * The recorder's stated time limits (MM203 decision 5).
 *
 * Measured 2026-12-10 (docs/tickets/MM203 session log): Chromium's MediaRecorder at the
 * 2.5 Mbit/s video cap we ask for writes 10-24 MB a minute for a busy 1080p screen
 * (1.6-5 MB for an ordinary one) and about 1 MB a minute for the microphone alone; the
 * browser's own memory stays flat as a recording grows, and rewriting the container at the
 * end streams through a blob-backed sink, so the file itself is what a long recording
 * costs. Safari keeps a recording's blobs in memory, so a mid-range laptop (8 GB) is
 * budgeted about 700 MB for one: 30 minutes of the busiest screen, with margin. The
 * microphone alone gets an hour.
 *
 * Product constants, not plan limits: every plan records for the same time, and nothing
 * here is uploaded or counted.
 */
import type { RecorderMode } from './types';

/** Screen and camera recordings stop by themselves after this long. */
export const VIDEO_LIMIT_MS = 30 * 60 * 1000;
/** Microphone-only recordings stop by themselves after this long. */
export const AUDIO_LIMIT_MS = 60 * 60 * 1000;
/** The countdown appears this long before the limit. */
export const COUNTDOWN_MS = 60 * 1000;

/** Bit rates asked of MediaRecorder (browsers treat them as targets). */
export const VIDEO_BITS_PER_SECOND = 2_500_000;
export const AUDIO_BITS_PER_SECOND = 128_000;

/** MediaRecorder hands over data this often; each slice is also written to the journal. */
export const TIMESLICE_MS = 1000;

export function limitFor(mode: RecorderMode): number {
  return mode === 'audio' ? AUDIO_LIMIT_MS : VIDEO_LIMIT_MS;
}

/** Milliseconds left before the limit (never negative). */
export function remainingMs(mode: RecorderMode, elapsedMs: number): number {
  return Math.max(0, limitFor(mode) - Math.max(0, elapsedMs));
}

/** True while the countdown should show (the last minute, until the stop). */
export function inCountdown(mode: RecorderMode, elapsedMs: number): boolean {
  const left = remainingMs(mode, elapsedMs);
  return left > 0 && left <= COUNTDOWN_MS;
}

/** True once the limit is reached. */
export function limitReached(mode: RecorderMode, elapsedMs: number): boolean {
  return elapsedMs >= limitFor(mode);
}

/** h:mm:ss above an hour, m:ss below. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Whole minutes of a limit, for copy ("up to {{minutes}} minutes"). */
export function limitMinutes(mode: RecorderMode): number {
  return Math.round(limitFor(mode) / 60000);
}
