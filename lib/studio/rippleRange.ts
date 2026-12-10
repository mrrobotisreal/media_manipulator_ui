import type {
  StudioCaptionCue,
  StudioCaptionWord,
  StudioClip,
  StudioClipKeyframes,
  StudioKeyframe,
  StudioMarker,
  StudioProject,
  StudioTrack,
  StudioVolumeKeyframe,
} from '@/lib/studioTypes';
import { clipEnd, clipTransitionOf, timelineDuration } from '@/lib/studio/previewEngine';
import { splitSourcePoint } from '@/lib/studio/speed';
import { valueAt } from '@/lib/studio/ease';
import { captionUnits } from '@/lib/studio/captions/units';
import { uid } from '@/lib/studio/timelineOps';

/**
 * MM198 decision 1: cut a stretch of TIMELINE time out of the whole project and close the gap
 * (a "ripple range delete", the heart of edit by text). Pure, no store, like `proTrim.ts`.
 *
 * For each range [start, end) (timeline seconds), on every track:
 *   - clips that end before `start` stay; clips that begin after `end` move left by its length;
 *   - a clip crossing an edge is cut there (speed and reverse honoured through
 *     `splitSourcePoint`): the part before `start` keeps the clip's id, the part after `end`
 *     moves to `start` with a new id (or keeps the id when nothing of the clip was before
 *     `start`), and its keyframes are rebased so it plays from where the cut left it;
 *   - what lies inside the range is gone.
 * Caption cues and words inside the range go, later ones move, and a cue cut through keeps
 * the words outside the range (its text is rebuilt from those words). Markers inside the range
 * move to its start; later ones move left. A clip's entrance transition whose overlap the range
 * touches is dropped, and the earlier clip gives up the overlap (a hard cut, the way the
 * timeline looks after deleteSelected closes a gap).
 *
 * Locked tracks: when a locked track has anything at or after the first range's start (it would
 * be cut or would have to move), NOTHING is cut and the locked track is reported: a partial cut
 * would leave that track out of sync with the rest.
 *
 * Several ranges (Remove silences) are applied from the last to the first, so each range's
 * times stay valid, and the result is one document (one undo step in the store).
 */

export interface TimeRange {
  start: number;
  end: number;
}

/** Edges closer than this are the same instant (float noise from speed math). */
export const RANGE_EPS = 1e-3;
/** Pieces shorter than this (well under a frame at 60 fps) are dropped instead of kept as slivers. */
export const MIN_PIECE_SECONDS = 0.01;
/** A cut must remove at least this much time. */
export const MIN_RANGE_SECONDS = 0.01;
/** A cue without word timings shorter than this after the cut is dropped. */
const MIN_CUE_SECONDS = 0.05;

export type RippleDeleteResult =
  | {
      ok: true;
      project: StudioProject;
      /** The normalized ranges that were cut (ascending, merged, in the ORIGINAL timeline's times). */
      ranges: TimeRange[];
      /** Timeline time removed where the project had content (clips, captions or markers). */
      removedSeconds: number;
      /** Caption words removed (cues without word timings count 0). */
      removedWords: number;
    }
  | { ok: false; reason: 'empty' }
  | { ok: false; reason: 'locked'; trackId: string };

export interface RippleDeleteOptions {
  /** Id factory for the right-hand pieces and new group ids (tests pass a deterministic one). */
  newId?: () => string;
}

/** Ranges clamped to >= 0, too-short ones dropped, sorted, overlapping or touching ones merged. */
export function normalizeRanges(ranges: readonly TimeRange[]): TimeRange[] {
  const clean = ranges
    .filter((r) => Number.isFinite(r.start) && Number.isFinite(r.end))
    .map((r) => ({ start: Math.max(0, r.start), end: r.end }))
    .filter((r) => r.end - r.start >= MIN_RANGE_SECONDS)
    .sort((a, b) => a.start - b.start);
  const out: TimeRange[] = [];
  for (const r of clean) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end + RANGE_EPS) last.end = Math.max(last.end, r.end);
    else out.push({ ...r });
  }
  return out;
}

/** Where timeline time `t` lands once `r` is cut out (inside the range collapses onto its start). */
export function mapTimeThroughCut(t: number, r: TimeRange): number {
  if (t <= r.start) return t;
  if (t >= r.end) return t - (r.end - r.start);
  return r.start;
}

/** The end of everything the project holds in time: clips, captions and markers. */
function contentEnd(p: StudioProject): number {
  let end = timelineDuration(p.tracks);
  for (const c of p.captions) end = Math.max(end, c.endSeconds);
  for (const m of p.markers ?? []) end = Math.max(end, m.t);
  return end;
}

export function planRippleDelete(project: StudioProject, ranges: readonly TimeRange[], opts: RippleDeleteOptions = {}): RippleDeleteResult {
  const list = normalizeRanges(ranges);
  if (list.length === 0) return { ok: false, reason: 'empty' };
  const first = list[0].start;
  for (const t of project.tracks) {
    if (t.locked && t.clips.some((c) => clipEnd(c) > first + RANGE_EPS)) return { ok: false, reason: 'locked', trackId: t.id };
  }
  const newId = opts.newId ?? uid;
  const end = contentEnd(project);
  const removedSeconds = list.reduce((n, r) => n + Math.max(0, Math.min(r.end, end) - r.start), 0);
  if (removedSeconds <= RANGE_EPS) return { ok: false, reason: 'empty' };

  let p = project;
  let removedWords = 0;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const step = cutOnce(p, list[i], newId);
    p = step.project;
    removedWords += step.removedWords;
  }
  return { ok: true, project: p, ranges: list, removedSeconds, removedWords };
}

// --- one range -----------------------------------------------------------------------------

interface Piece {
  clip: StudioClip;
  /** Position in the track's clip array (the result keeps the track's own order). */
  idx: number;
  /** Original start: breaks ties when two pieces start at the same instant (the later clip wins). */
  order: number;
  /** The piece survives on the right of the cut (moved left), so a split group's new id applies. */
  right: boolean;
  /** The cut cut this clip (only cut pieces may give up an overlap). */
  touched: boolean;
}

function cutOnce(p: StudioProject, r: TimeRange, newId: () => string): { project: StudioProject; removedWords: number } {
  const newGroupOf = new Map<string, string>();
  const perTrack = p.tracks.map((t) => cutTrack(t, r, newId, newGroupOf));
  const tracks = perTrack.map((res, i) => {
    if (!res) return p.tracks[i];
    // A grouped clip that was split hands its right-hand side to a new group, and every member
    // of that group that now sits on the right side of the cut joins it (cutTracksAt's rule).
    const clips = res.map((pc) => {
      const g = pc.clip.groupId;
      const ng = g && pc.right ? newGroupOf.get(g) : undefined;
      return ng ? { ...pc.clip, groupId: ng } : pc.clip;
    });
    return { ...p.tracks[i], clips };
  });
  const cap = cutCaptions(p.captions, r);
  const markers = cutMarkers(p.markers, r);
  return {
    project: { ...p, tracks, captions: cap.cues, ...(markers ? { markers } : {}) },
    removedWords: cap.removedWords,
  };
}

/** The clip's piece from timeline time `from` on, moved to `at`, its keyframes rebased. */
function rightPiece(c: StudioClip, from: number, at: number): StudioClip {
  const sp = splitSourcePoint(c, from);
  const reversed = c.reverse === true && !c.freeze;
  const u0 = from - c.timelineStart;
  return rebaseKeyframes(
    {
      ...c,
      timelineStart: Math.max(0, at),
      ...(reversed ? { sourceOut: sp } : { sourceIn: sp }),
      transition: undefined,
      transitionInSeconds: undefined,
    },
    u0,
  );
}

/** The clip cut short at timeline time `to` (keeps id, start, transition and keyframes). */
function leftPiece(c: StudioClip, to: number): StudioClip {
  const sp = splitSourcePoint(c, to);
  const reversed = c.reverse === true && !c.freeze;
  return reversed ? { ...c, sourceIn: sp } : { ...c, sourceOut: sp };
}

function withoutTransition(c: StudioClip): StudioClip {
  if (c.transition === undefined && c.transitionInSeconds === undefined) return c;
  return { ...c, transition: undefined, transitionInSeconds: undefined };
}

/** Whether the range touches the overlap of the clip's entrance transition. */
function transitionTouched(c: StudioClip, r: TimeRange): boolean {
  const tr = clipTransitionOf(c);
  if (!tr) return false;
  const w0 = c.timelineStart;
  const w1 = c.timelineStart + tr.durationSeconds;
  return r.start < w1 - RANGE_EPS && r.end > w0 + RANGE_EPS;
}

/** One track's pieces after the cut, or null when the track has nothing at or after the range. */
function cutTrack(track: StudioTrack, r: TimeRange, newId: () => string, newGroupOf: Map<string, string>): Piece[] | null {
  const d = r.end - r.start;
  if (!track.clips.some((c) => clipEnd(c) > r.start + RANGE_EPS)) return null;
  const pieces: Piece[] = [];
  const add = (clip: StudioClip, order: number, right: boolean, touched: boolean) =>
    pieces.push({ clip, idx: pieces.length, order, right, touched });
  for (const c of track.clips) {
    const cs = c.timelineStart;
    const ce = clipEnd(c);
    if (ce <= r.start + RANGE_EPS) {
      add(c, cs, false, false);
      continue;
    }
    if (cs >= r.end - RANGE_EPS) {
      add({ ...c, timelineStart: Math.max(0, cs - d) }, cs, true, false);
      continue;
    }
    // The clip crosses the range.
    const hasLeft = r.start - cs >= MIN_PIECE_SECONDS;
    const hasRight = ce - r.end >= MIN_PIECE_SECONDS;
    if (hasLeft) {
      const left = leftPiece(c, r.start);
      add(transitionTouched(c, r) ? withoutTransition(left) : left, cs, false, true);
    }
    if (hasRight) {
      let right = rightPiece(c, r.end, r.start);
      if (hasLeft) {
        right = { ...right, id: newId() };
        if (c.groupId) {
          if (!newGroupOf.has(c.groupId)) newGroupOf.set(c.groupId, newId());
          right = { ...right, groupId: newGroupOf.get(c.groupId) };
        }
      }
      add(right, cs, true, true);
    }
  }
  return resolveOverlaps(pieces);
}

/**
 * Two pieces may now overlap where a transition lost an edge (the dropped transition's two
 * clips both keep part of the old overlap). The later clip wins: the earlier one is cut short
 * at its start, and dropped when that leaves a sliver. Only overlaps the cut created are
 * resolved; one a transition still explains, or one the document already had, is left alone.
 */
function resolveOverlaps(pieces: Piece[]): Piece[] {
  const sorted = [...pieces].sort((a, b) => a.clip.timelineStart - b.clip.timelineStart || a.order - b.order);
  const out: Piece[] = [];
  for (const q of sorted) {
    if (!clipTransitionOf(q.clip)) {
      while (out.length > 0) {
        const top = out[out.length - 1];
        if (clipEnd(top.clip) <= q.clip.timelineStart + RANGE_EPS) break;
        if (!top.touched && !q.touched) break;
        if (q.clip.timelineStart - top.clip.timelineStart < MIN_PIECE_SECONDS) {
          out.pop();
          continue;
        }
        out[out.length - 1] = { ...top, clip: leftPiece(top.clip, q.clip.timelineStart), touched: true };
        break;
      }
    }
    out.push(q);
  }
  return out.sort((a, b) => a.idx - b.idx);
}

// --- keyframes -----------------------------------------------------------------------------

/**
 * A lane as seen from clip-local time `u0` on: later points move left by `u0`, and when points
 * lie before `u0` a point at 0 holds the value the lane had at `u0` (with that segment's ease).
 * Exact for linear and hold segments; an eased segment that the cut splits restarts its curve.
 */
export function shiftLane(lane: StudioKeyframe[], u0: number): StudioKeyframe[] {
  if (u0 <= 0 || lane.length === 0) return lane;
  if (lane[0].t >= u0) return lane.map((k) => ({ ...k, t: k.t - u0 }));
  const after = lane.filter((k) => k.t > u0 + 1e-6).map((k) => ({ ...k, t: k.t - u0 }));
  let ease: StudioKeyframe['ease'] = 'linear';
  for (const k of lane) if (k.t <= u0) ease = k.ease;
  return [{ t: 0, value: valueAt(lane, u0), ease: after.length ? ease : 'linear' }, ...after];
}

function shiftLegacyVolume(kfs: StudioVolumeKeyframe[], u0: number): StudioVolumeKeyframe[] {
  const lane = shiftLane(kfs.map((k) => ({ t: k.t, value: k.gain, ease: 'linear' as const })), u0);
  return lane.map((k) => ({ t: k.t, gain: k.value }));
}

function rebaseKeyframes(c: StudioClip, u0: number): StudioClip {
  if (u0 <= 0) return c;
  let out = c;
  if (c.keyframes) {
    const k: StudioClipKeyframes = {};
    for (const [name, lane] of Object.entries(c.keyframes)) {
      if (name === 'effects') {
        const fx: Record<string, StudioKeyframe[]> = {};
        for (const [prop, l] of Object.entries((lane as Record<string, StudioKeyframe[]>) ?? {})) fx[prop] = shiftLane(l, u0);
        k.effects = fx;
      } else if (Array.isArray(lane)) {
        (k as Record<string, StudioKeyframe[]>)[name] = shiftLane(lane, u0);
      }
    }
    out = { ...out, keyframes: k };
  }
  if (c.volumeKeyframes?.length) out = { ...out, volumeKeyframes: shiftLegacyVolume(c.volumeKeyframes, u0) };
  return out;
}

// --- captions and markers ------------------------------------------------------------------

const shiftWord = (w: StudioCaptionWord, r: TimeRange): StudioCaptionWord => {
  const out: StudioCaptionWord = { ...w, startSeconds: mapTimeThroughCut(w.startSeconds, r), endSeconds: mapTimeThroughCut(w.endSeconds, r) };
  if (w.origStartSeconds !== undefined) out.origStartSeconds = mapTimeThroughCut(w.origStartSeconds, r);
  if (w.origEndSeconds !== undefined) out.origEndSeconds = mapTimeThroughCut(w.origEndSeconds, r);
  return out;
};

/** True when the middle of the word lies in the range (a word the cut straddles goes with its larger half). */
export function wordInRange(w: Pick<StudioCaptionWord, 'startSeconds' | 'endSeconds'>, r: TimeRange): boolean {
  const mid = (w.startSeconds + w.endSeconds) / 2;
  return mid >= r.start - RANGE_EPS && mid <= r.end + RANGE_EPS;
}

function cutCaptions(cues: StudioCaptionCue[], r: TimeRange): { cues: StudioCaptionCue[]; removedWords: number } {
  let removedWords = 0;
  const out: StudioCaptionCue[] = [];
  for (const cue of cues) {
    if (cue.endSeconds <= r.start + RANGE_EPS) {
      out.push(cue);
      continue;
    }
    if (cue.startSeconds >= r.end - RANGE_EPS) {
      const d = r.end - r.start;
      out.push({
        ...cue,
        startSeconds: Math.max(0, cue.startSeconds - d),
        endSeconds: Math.max(0, cue.endSeconds - d),
        ...(cue.words ? { words: cue.words.map((w) => shiftWord(w, r)) } : {}),
      });
      continue;
    }
    const startSeconds = mapTimeThroughCut(cue.startSeconds, r);
    const endSeconds = mapTimeThroughCut(cue.endSeconds, r);
    const units = captionUnits(cue.text);
    const words = cue.words ?? [];
    if (words.length === 0 || words.length !== units.length) {
      // No word timings: the cue keeps its text and is cut in time (dropped when nothing is left).
      if (endSeconds - startSeconds >= MIN_CUE_SECONDS) out.push({ ...cue, startSeconds, endSeconds });
      continue;
    }
    const keep = words.map((w) => !wordInRange(w, r));
    const kept = words.filter((_, i) => keep[i]);
    removedWords += words.length - kept.length;
    if (kept.length === 0) continue;
    let text = '';
    units.forEach((u, i) => {
      if (!keep[i]) return;
      text += (text === '' ? '' : u.sep || '') + u.text;
    });
    const next: StudioCaptionCue = { ...cue, text, startSeconds, endSeconds: Math.max(startSeconds, endSeconds) };
    const mapped = kept.map((w) => shiftWord(w, r));
    if (captionUnits(text).length === mapped.length) next.words = mapped;
    else delete next.words;
    out.push(next);
  }
  return { cues: out, removedWords };
}

function cutMarkers(markers: StudioMarker[] | undefined, r: TimeRange): StudioMarker[] | undefined {
  if (!markers) return undefined;
  let changed = false;
  const out = markers.map((m) => {
    const t = mapTimeThroughCut(m.t, r);
    if (t === m.t) return m;
    changed = true;
    return { ...m, t };
  });
  return changed ? out.sort((a, b) => a.t - b.t) : markers;
}
