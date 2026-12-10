import type { StudioCaptionCue } from '@/lib/studioTypes';
import type { TimeRange } from '@/lib/studio/rippleRange';

/**
 * MM198 decisions 3 and 4: pauses are the gaps between consecutive caption words (across cues,
 * in time order). The transcript panel shows the ones at least `PAUSE_CHIP_SECONDS` long as chips;
 * "Remove silences" lists every one at least `threshold` long and cuts each one down to
 * `SILENCE_KEEP_SECONDS` of breath on both sides. Medi's digest lists the longest.
 */

/** Pauses at least this long show as a chip in the transcript text. */
export const PAUSE_CHIP_SECONDS = 0.5;
/** "Remove silences": the default and the slider's range (seconds). */
export const SILENCE_THRESHOLD_DEFAULT = 0.8;
export const SILENCE_THRESHOLD_MIN = 0.3;
export const SILENCE_THRESHOLD_MAX = 3;
export const SILENCE_THRESHOLD_STEP = 0.1;
/** Breath kept on each side of a removed silence. */
export const SILENCE_KEEP_SECONDS = 0.15;

export interface Pause {
  /** End of the word before the pause. */
  start: number;
  /** Start of the word after it. */
  end: number;
  /** Cue and word index of the word after the pause (where the chip sits in the text). */
  beforeCueId: string;
  beforeWordIndex: number;
}

export const pauseLength = (p: Pick<Pause, 'start' | 'end'>): number => p.end - p.start;

/** Every gap between consecutive words at least `min` seconds long, in time order. */
export function findPauses(cues: readonly StudioCaptionCue[], min: number): Pause[] {
  const words = cues
    .flatMap((c) => (c.words ?? []).map((w, i) => ({ cueId: c.id, i, start: w.startSeconds, end: w.endSeconds })))
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const out: Pause[] = [];
  let lastEnd: number | null = null;
  for (const w of words) {
    if (lastEnd !== null && w.start - lastEnd >= min - 1e-9) out.push({ start: lastEnd, end: w.start, beforeCueId: w.cueId, beforeWordIndex: w.i });
    lastEnd = lastEnd === null ? w.end : Math.max(lastEnd, w.end);
  }
  return out;
}

/** The part of a pause "Remove silences" cuts: the pause minus the breath kept on each side. */
export function silenceCut(p: Pick<Pause, 'start' | 'end'>, keep = SILENCE_KEEP_SECONDS): TimeRange | null {
  const start = p.start + keep;
  const end = p.end - keep;
  return end - start > 0.01 ? { start, end } : null;
}

/** The longest `n` pauses (at least `min` long), longest first. */
export function longestPauses(cues: readonly StudioCaptionCue[], n: number, min = SILENCE_THRESHOLD_MIN): Pause[] {
  return findPauses(cues, min)
    .sort((a, b) => pauseLength(b) - pauseLength(a) || a.start - b.start)
    .slice(0, n);
}
