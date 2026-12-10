import type { DaysSinceLastBucket, HoursSinceSignupBucket, RecorderLengthBucket, VoiceSecondsBucket } from './events';

/**
 * Shared bucket helpers for event properties.
 *
 * CATALOG LAW (ADR ws/0003): properties are enums or buckets, never raw
 * measurements. A raw value is a cardinality bomb in the event store's jsonb —
 * and, for anything derived from a user's media, close to a fingerprint of that
 * specific file. Every boundary below is chosen so the bucket answers the
 * question people actually ask ("was that export slow?", "do people import big
 * files?") and nothing more.
 *
 * These are the ONE definition of each bucket. Call sites must not inline their
 * own boundaries — a second copy that drifts by one boundary makes two events
 * incomparable forever, because the stored strings never heal.
 */

/** Generic small-count bucket. Also the caption cue-count bucket (its original home). */
export function countBucket(n: number): string {
  if (n <= 0) return '0';
  if (n <= 10) return '1-10';
  if (n <= 50) return '11-50';
  if (n <= 200) return '51-200';
  return '200+';
}

/** MM198: words removed by one transcript cut. */
export const TRANSCRIPT_WORDS_BUCKETS = ['0', '1', '2-5', '6-20', '21-100', '100+'] as const;
export type TranscriptWordsBucket = (typeof TRANSCRIPT_WORDS_BUCKETS)[number];
export function transcriptWordsBucket(n: number): TranscriptWordsBucket {
  if (n <= 0) return '0';
  if (n <= 1) return '1';
  if (n <= 5) return '2-5';
  if (n <= 20) return '6-20';
  if (n <= 100) return '21-100';
  return '100+';
}

/** MM198: timeline seconds removed by a cut or by "Remove silences". */
export const CUT_SECONDS_BUCKETS = ['<1s', '1-5s', '5-30s', '30s-2m', '2m+'] as const;
export type CutSecondsBucket = (typeof CUT_SECONDS_BUCKETS)[number];
export function cutSecondsBucket(seconds: number): CutSecondsBucket {
  if (seconds < 1) return '<1s';
  if (seconds <= 5) return '1-5s';
  if (seconds <= 30) return '5-30s';
  if (seconds <= 120) return '30s-2m';
  return '2m+';
}

/** MM198: the "Remove silences" threshold (0.3–3 s). */
export const SILENCE_THRESHOLD_BUCKETS = ['0.3-0.5s', '0.6-1s', '1.1-2s', '2.1-3s'] as const;
export type SilenceThresholdBucket = (typeof SILENCE_THRESHOLD_BUCKETS)[number];
export function silenceThresholdBucket(seconds: number): SilenceThresholdBucket {
  const s = Math.round(seconds * 10) / 10;
  if (s <= 0.5) return '0.3-0.5s';
  if (s <= 1) return '0.6-1s';
  if (s <= 2) return '1.1-2s';
  return '2.1-3s';
}

/**
 * Cue count for `studio_captions_generated`. Same boundaries the old
 * caption-lane local helper used, so the data is continuous across the rename.
 */
export const cueCountBucket = countBucket;

/** How many files arrived in one import gesture. */
export function batchBucket(n: number): string {
  if (n <= 1) return '1';
  if (n <= 5) return '2-5';
  if (n <= 20) return '6-20';
  return '20+';
}

/** File size for media imports. */
export function fileSizeBucket(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb < 10) return '<10mb';
  if (mb < 100) return '10-100mb';
  if (mb < 1024) return '100mb-1gb';
  return '1gb+';
}

/** Timeline duration of a project. */
export function timelineDurationBucket(seconds: number): string {
  if (seconds <= 0) return '0';
  if (seconds < 30) return '<30s';
  if (seconds < 120) return '30s-2m';
  if (seconds < 600) return '2m-10m';
  if (seconds < 1800) return '10m-30m';
  return '30m+';
}

/**
 * How long a still-image clip is held (a clip's on-timeline length), for
 * `studio_image_clip_extended`. Closed enum, upper-inclusive; low cardinality.
 */
export function imageHoldBucket(seconds: number): '<=5s' | '<=30s' | '<=5m' | '<=1h' | '>1h' {
  if (seconds <= 5) return '<=5s';
  if (seconds <= 30) return '<=30s';
  if (seconds <= 300) return '<=5m';
  if (seconds <= 3600) return '<=1h';
  return '>1h';
}

/** How long an editing session lasted. */
export function sessionSecondsBucket(seconds: number): string {
  if (seconds < 60) return '<1m';
  if (seconds < 300) return '1-5m';
  if (seconds < 900) return '5-15m';
  if (seconds < 2700) return '15-45m';
  return '45m+';
}

/**
 * A ratio of two durations — e.g. render seconds / timeline seconds, where
 * "1-2x" reads as "the export took one to two times realtime".
 */
export function ratioBucket(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio < 0) return 'unknown';
  if (ratio < 0.25) return '<0.25x';
  if (ratio < 0.5) return '0.25-0.5x';
  if (ratio < 1) return '0.5-1x';
  if (ratio < 2) return '1-2x';
  if (ratio < 4) return '2-4x';
  return '4x+';
}

/** Interactive latency (seek, save round-trip). */
export function latencyMsBucket(ms: number): string {
  if (ms < 50) return '<50ms';
  if (ms < 200) return '50-200ms';
  if (ms < 500) return '200-500ms';
  if (ms < 1000) return '500ms-1s';
  return '1s+';
}

/** Editor time-to-interactive. Coarser than latencyMsBucket — a load, not a keystroke. */
export function ttiMsBucket(ms: number): string {
  if (ms < 1000) return '<1s';
  if (ms < 2500) return '1-2.5s';
  if (ms < 5000) return '2.5-5s';
  if (ms < 10000) return '5-10s';
  return '10s+';
}

/** Preview frame rate. 55+ means "effectively at the 60fps bar". */
export function fpsBucket(fps: number): string {
  if (fps < 15) return '<15';
  if (fps < 30) return '15-30';
  if (fps < 45) return '30-45';
  if (fps < 55) return '45-55';
  return '55+';
}

/** Dropped-frame ratio (0..1) over a sampling window. */
export function droppedFrameRatioBucket(ratio: number): string {
  if (ratio <= 0) return '0';
  if (ratio < 0.01) return '<1%';
  if (ratio < 0.05) return '1-5%';
  if (ratio < 0.15) return '5-15%';
  return '15%+';
}

/**
 * Number of metadata tags (inspector document size, or a diff's removed/added/changed
 * count). One definition for every metadata event; never inline these boundaries.
 */
export function metadataTagBucket(n: number): '0' | '1-25' | '26-100' | '101-500' | '500+' {
  if (!(n > 0)) return '0';
  if (n <= 25) return '1-25';
  if (n <= 100) return '26-100';
  if (n <= 500) return '101-500';
  return '500+';
}

type RetentionBucket = '24h' | '7d' | '30d' | '90d' | '6mo' | '1y' | '2y' | 'custom';

/** The account retention window (hours) as one of the picker presets, else `custom`. */
export function retentionBucket(hours: number): RetentionBucket {
  switch (hours) {
    case 24: return '24h';
    case 168: return '7d';
    case 720: return '30d';
    case 2160: return '90d';
    case 4320: return '6mo';
    case 8760: return '1y';
    case 17520: return '2y';
    default: return 'custom';
  }
}

type ReopenAgeBucket = '<1d' | '1-7d' | '7-30d' | '30-90d' | '90d+';

/** How old an item was (since creation) when its owner reopened it. The retention lever. */
export function reopenAgeBucket(ageMs: number): ReopenAgeBucket {
  const days = ageMs / 86_400_000;
  if (!(days >= 1)) return '<1d';
  if (days < 7) return '1-7d';
  if (days < 30) return '7-30d';
  if (days < 90) return '30-90d';
  return '90d+';
}

/** Whole days since the visitor's previous session was last active. Never a timestamp. */
export function daysSinceLastBucket(gapMs: number): DaysSinceLastBucket {
  const days = Math.floor(Math.max(0, gapMs) / 86_400_000);
  if (days < 1) return '0';
  if (days === 1) return '1';
  if (days <= 3) return '2_3';
  if (days <= 7) return '4_7';
  if (days <= 30) return '8_30';
  return '31_plus';
}

/** Gap between account creation and the first completed job. */
export function hoursSinceSignupBucket(gapMs: number): HoursSinceSignupBucket {
  const hours = Math.max(0, gapMs) / 3_600_000;
  if (hours < 1) return '<1h';
  if (hours < 24) return '1-24h';
  if (hours < 168) return '1-7d';
  return '7d+';
}

/* ---------------------------------------------------------------------------
 * Motion (code name vector, MM49). One definition each; the analytics rollups
 * (internal/rollup/vector.go) list the ms and bytes vocabularies in this order,
 * ascending, and docs/EVENT_CATALOG.md documents every boundary.
 * ------------------------------------------------------------------------- */

/** An export's animated span (`duration_ms`). */
export function vectorDurationBucket(ms: number): string {
  if (!(ms > 0)) return '0';
  if (ms < 1000) return '<1s';
  if (ms <= 5000) return '1-5s';
  if (ms <= 10000) return '5-10s';
  if (ms <= 30000) return '10-30s';
  if (ms <= 60000) return '30-60s';
  return '60s+';
}

/** Output pixel height (`height`). Upper-inclusive at the export presets. */
export function vectorHeightBucket(px: number): string {
  if (!(px > 0)) return '0';
  if (px <= 480) return '<=480';
  if (px <= 720) return '<=720';
  if (px <= 1080) return '<=1080';
  if (px <= 1440) return '<=1440';
  if (px <= 2160) return '<=2160';
  return '>2160';
}

/** Output frame rate (`fps`). */
export function vectorFpsBucket(fps: number): string {
  if (!(fps > 0)) return '0';
  if (fps <= 12) return '<=12';
  if (fps <= 24) return '<=24';
  if (fps <= 30) return '<=30';
  if (fps <= 60) return '<=60';
  return '>60';
}

/** Output file or saved document size (`bytes`). */
export function vectorBytesBucket(bytes: number): string {
  const kb = bytes / 1024;
  if (!(kb >= 10)) return '<10kb';
  if (kb < 100) return '10-100kb';
  if (kb < 1024) return '100kb-1mb';
  if (kb < 10 * 1024) return '1-10mb';
  if (kb < 100 * 1024) return '10-100mb';
  return '100mb+';
}

/** Wall-clock export time (`ms`). */
export function vectorMsBucket(ms: number): string {
  if (!(ms >= 100)) return '<100ms';
  if (ms < 1000) return '100ms-1s';
  if (ms < 5000) return '1-5s';
  if (ms < 30000) return '5-30s';
  if (ms < 120000) return '30s-2m';
  return '2m+';
}

/**
 * Aperture output / source size in megapixels (`megapixels_bucket`, MM101).
 * Upper-inclusive; mirrors the API's analyticsemit.MegapixelBucket.
 */
export function photoMegapixelBucket(megapixels: number): '<=2' | '<=8' | '<=16' | '<=32' | '>32' {
  if (!(megapixels > 2)) return '<=2';
  if (megapixels <= 8) return '<=8';
  if (megapixels <= 16) return '<=16';
  if (megapixels <= 32) return '<=32';
  return '>32';
}

/** A saved project's revision (`revision`). */
export function vectorRevisionBucket(revision: number): string {
  if (revision <= 1) return '1';
  if (revision <= 5) return '2-5';
  if (revision <= 20) return '6-20';
  if (revision <= 100) return '21-100';
  return '100+';
}

/**
 * Length of generated voice audio for `voice_generated` (MM79). Lower bound inclusive:
 * exactly 10 s is `10-30`, exactly 300 s is `300+`. Unknown / non-finite reads `0-10`.
 */
export function voiceSecondsBucket(seconds: number): VoiceSecondsBucket {
  if (!(seconds >= 10)) return '0-10';
  if (seconds < 30) return '10-30';
  if (seconds < 60) return '30-60';
  if (seconds < 300) return '60-300';
  return '300+';
}

/**
 * Length of a recording for `recorder_completed` (MM203). Lower bound inclusive:
 * exactly 10 s is `10-30`, exactly 1800 s is `1800+`. Unknown / non-finite reads `0-10`.
 */
export function recorderLengthBucket(seconds: number): RecorderLengthBucket {
  if (!(seconds >= 10)) return '0-10';
  if (seconds < 30) return '10-30';
  if (seconds < 60) return '30-60';
  if (seconds < 300) return '60-300';
  if (seconds < 1800) return '300-1800';
  return '1800+';
}
