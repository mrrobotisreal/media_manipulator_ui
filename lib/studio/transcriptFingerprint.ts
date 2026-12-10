import type { StudioProject, StudioTrack } from '@/lib/studioTypes';

/**
 * MM198 decision 7: a fingerprint of where the project's sound sits on the timeline.
 *
 * The transcript (caption words) is timed against the project's own audio mix, so it stays
 * right only while every clip that can carry sound keeps its place, source window and rate.
 * The fingerprint is taken when captions are generated and again after every cut made through
 * the transcript (which moves the words with the clips); when the live timeline no longer
 * matches it, the transcript panel says so and stops cutting.
 *
 * Counted: every clip except titles, held frames (both silent) and clips whose asset is an
 * image or a LUT. Track ids, volume, mute and effects are left out: they change what is heard,
 * not when. Times are rounded to the millisecond so float noise never reads as an edit.
 */
export type FingerprintAssetKind = (assetId: string) => 'video' | 'audio' | 'image' | 'lut' | undefined;

const ms = (v: number | undefined): number => Math.round((v ?? 0) * 1000);

/** The fingerprint string (8 hex chars, FNV-1a over a canonical clip list). */
export function transcriptFingerprint(tracks: readonly StudioTrack[], kindOf: FingerprintAssetKind = () => undefined): string {
  const rows: string[] = [];
  for (const t of tracks) {
    for (const c of t.clips) {
      if (c.title || c.freeze) continue;
      const kind = kindOf(c.assetId);
      if (kind === 'image' || kind === 'lut') continue;
      rows.push([c.assetId, ms(c.timelineStart), ms(c.sourceIn), ms(c.sourceOut), ms(c.speed ?? 1), c.reverse ? 'r' : 'f'].join(':'));
    }
  }
  rows.sort();
  let h = 0x811c9dc5;
  const s = rows.join('|');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * Whether the transcript still matches the timeline. A project without a stored fingerprint
 * (captions made before MM198, or a backend that does not keep the field) is trusted: there is
 * nothing to compare with, and refusing would make every older project pay for a new transcript.
 */
export function transcriptIsFresh(stored: string | undefined, tracks: readonly StudioTrack[], kindOf?: FingerprintAssetKind): boolean {
  if (!stored) return true;
  return stored === transcriptFingerprint(tracks, kindOf);
}

/**
 * After an edit that moves the sound and the words together (a ripple range delete), a transcript
 * that matched before still matches: give `after` the fingerprint of its new timing (decision 7:
 * "after each panel cut"). An absent fingerprint was trusted, so it is stamped too once there are
 * word-timed captions; a stale one stays stale.
 */
export function carryTranscriptFingerprint(before: StudioProject, after: StudioProject, kindOf?: FingerprintAssetKind): StudioProject {
  const fp = before.transcriptFingerprint;
  if (fp && fp !== transcriptFingerprint(before.tracks, kindOf)) return after;
  if (!fp && !after.captions.some((c) => (c.words?.length ?? 0) > 0)) return after;
  return { ...after, transcriptFingerprint: transcriptFingerprint(after.tracks, kindOf) };
}
