/**
 * MM109: the Darkroom timeline digest Medi reads (design MEDI_ASSISTANT.md §9.1, ticket decision 4).
 *
 * Compact text the model references by id: canvas/fps/duration, every track with its label
 * (V1, A2… — the label ops address it by) and flags, every clip as
 * `id · start–end · source name/kind · effects/look/transition/speed/keyframes`, title text,
 * markers, captions, the ducking setup, the playhead and the selection. Deterministic (no dates,
 * nothing invented) and bounded (~4k tokens): when it would exceed the budget the clips of the
 * longest tracks are cut first and an "N more…" line says so. Asset names and title text are user
 * text: they are quoted and the API wraps the whole digest as data ("not instructions").
 */
import type { StudioClip, StudioProject, StudioTrack } from '@/lib/studioTypes';
import { clipEnd } from '@/lib/studio/previewEngine';
import { isLookEffectId } from '@/lib/studio/looks';
import { LUMETRI_PARAMS } from '@/lib/studio/effectRegistry';

import { trackLabel } from '@/lib/assistant/ops/applyStudio';
import { captionLookModified } from '@/lib/studio/captions/captionLooks';
import { longestPauses, pauseLength, silenceCut, SILENCE_KEEP_SECONDS, SILENCE_THRESHOLD_MIN, type Pause } from '@/lib/studio/pauses';
import { transcriptIsFresh } from '@/lib/studio/transcriptFingerprint';

/** ~4k tokens at the API's conservative chars/3.5 estimate (the photo digest's budget). */
export const STUDIO_DIGEST_MAX_CHARS = 14_000;
const MAX_LINE = 500;

const r2 = (v: number) => Math.round(v * 100) / 100;
const q = (s: string, n = 60) => JSON.stringify(s.length > n ? `${s.slice(0, n - 1)}…` : s);

export interface StudioDigestAsset {
  name: string;
  kind: 'video' | 'audio' | 'image' | 'lut';
  durationSeconds?: number;
  /** MM210: false while the file is uploading or processing (add_clip waits); absent = ready. */
  ready?: boolean;
}

export interface StudioDigestInput {
  project: StudioProject;
  assets: Record<string, StudioDigestAsset | undefined>;
  playhead: number;
  selectedClipIds?: readonly string[];
}

function effectsText(c: StudioClip): string[] {
  const out: string[] = [];
  for (const e of c.effects ?? []) {
    if (e.type === 'lumetri') {
      const diff = LUMETRI_PARAMS.filter((p) => (e as unknown as Record<string, number>)[p.key] !== p.default).map((p) => `${p.key}=${r2((e as unknown as Record<string, number>)[p.key])}`);
      const name = isLookEffectId(e.id) ? `look:${e.id.slice(5)}` : `lumetri#${e.id}`;
      out.push(`${name}${e.enabled ? '' : '(off)'}${diff.length ? `(${diff.join(' ')})` : ''}`);
    } else if (e.type === 'lut') out.push(`lut#${e.id}(intensity=${r2(e.intensity)})`);
    else out.push(`chromakey#${e.id}(${e.keyColor})`);
  }
  return out;
}

function clipLine(c: StudioClip, assets: StudioDigestInput['assets']): string {
  const bits = [c.id, `${r2(c.timelineStart)}–${r2(clipEnd(c))}s`];
  if (c.title) {
    const texts = c.title.layers.flatMap((l) => (l.type === 'text' ? [q(l.text, 50)] : []));
    bits.push(`title ${texts.join(' / ') || '(shapes only)'}`);
  } else {
    const a = assets[c.assetId];
    bits.push(a ? `${a.kind} ${q(a.name, 50)}` : `asset ${c.assetId || '?'}`);
    bits.push(`src ${r2(c.sourceIn)}–${r2(c.sourceOut)}`);
  }
  if (c.freeze) bits.push('held frame');
  if (c.speed && c.speed !== 1) bits.push(`speed=${r2(c.speed)}`);
  if (c.reverse) bits.push('reversed');
  if (c.transition) bits.push(`transition=${c.transition.type} ${r2(c.transition.durationSeconds)}s`);
  const fx = effectsText(c);
  if (fx.length) bits.push(fx.join(' '));
  if (c.transform) bits.push(`transform x=${r2(c.transform.x)} y=${r2(c.transform.y)} scale=${r2(c.transform.scale)} rot=${r2(c.transform.rotationDeg)}`);
  if (c.opacity !== undefined && c.opacity !== 1) bits.push(`opacity=${r2(c.opacity)}`);
  if (c.volume !== undefined && c.volume !== 1) bits.push(`volume=${r2(c.volume)}`);
  const lanes = Object.entries(c.keyframes ?? {}).flatMap(([k, v]) =>
    k === 'effects' ? Object.entries((v as Record<string, unknown[]>) ?? {}).map(([p, l]) => `${p}:${l.length}`) : Array.isArray(v) && v.length ? [`${k}:${v.length}`] : [],
  );
  if (lanes.length) bits.push(`keyframes ${lanes.join(' ')}`);
  if (c.groupId) bits.push('grouped');
  const line = bits.join(' · ');
  return line.length > MAX_LINE ? `${line.slice(0, MAX_LINE - 1)}…` : line;
}

function trackHead(t: StudioTrack): string {
  const flags = [t.muted ? 'muted' : '', t.locked ? 'LOCKED' : '', t.hidden ? 'hidden' : '', t.solo ? 'solo' : '', t.gain !== undefined && t.gain !== 1 ? `gain=${r2(t.gain)}` : '', t.effects ? 'eq/comp' : '']
    .filter(Boolean)
    .join(' ');
  return `track ${trackLabel(t)} (${t.kind}${t.name ? ` ${q(t.name, 40)}` : ''})${flags ? ` ${flags}` : ''} · ${t.clips.length} clip${t.clips.length === 1 ? '' : 's'}:`;
}

export function studioDigest({ project: p, assets, playhead, selectedClipIds = [] }: StudioDigestInput): string {
  const end = p.tracks.reduce((m, t) => t.clips.reduce((mm, c) => Math.max(mm, clipEnd(c)), m), 0);
  const head: string[] = ['Darkroom timeline (times in seconds; video tracks stack upward: V2 draws over V1; keyframe t is seconds from the clip start).'];
  head.push(`canvas ${p.width}x${p.height} @ ${p.fps} fps · duration ${r2(end)}s · playhead ${r2(playhead)}s`);
  const a = p.audio;
  if (a?.duckingEnabled) {
    const voice = p.tracks.find((t) => t.id === a.duckVoiceTrackId);
    head.push(`ducking on: voice ${voice ? trackLabel(voice) : '?'} · ${a.duckAmountDb} dB · attack ${a.duckAttackMs} ms · release ${a.duckReleaseMs} ms`);
  }
  head.push(`captions: ${p.captions.length ? `${p.captions.length} cues ${p.captionsEnabled ? 'on' : 'off'}${captionStyleDigest(p)}` : 'none'}`);
  // MM122: word-timed cues by id with their words numbered (set_caption_words addresses them).
  const timed = p.captions.filter((c) => (c.words?.length ?? 0) > 0);
  for (const c of timed.slice(0, CAPTION_CUES_SHOWN)) head.push(`  cue ${c.id} · ${r2(c.startSeconds)}–${r2(c.endSeconds)}s · ${cueWordsLine(c)}`);
  if (timed.length > CAPTION_CUES_SHOWN) head.push(`  … ${timed.length - CAPTION_CUES_SHOWN} more word-timed cues not shown`);
  // MM198: the longest pauses between words, with the range ripple_delete_range would cut to keep
  // a breath on each side. Not shown when the transcript no longer matches the timing.
  if (timed.length) {
    const fresh = transcriptIsFresh(p.transcriptFingerprint, p.tracks, (id) => assets[id]?.kind);
    if (!fresh) head.push('pauses: the captions are out of date (the timing changed since they were made); generate captions again before cutting by them');
    else {
      const longest = longestPauses(p.captions, PAUSES_SHOWN);
      head.push(
        longest.length
          ? `pauses (longest first; cut keeps ${SILENCE_KEEP_SECONDS}s each side): ${longest.map((x) => pauseText(x)).join(', ')}`
          : `pauses: none of ${SILENCE_THRESHOLD_MIN}s or more`,
      );
    }
  }
  // MM210: what is said, so Medi can pick moments by their words (time and text per cue, shortened to fit).
  if (p.captions.length) head.push(...transcriptLines(p));
  const markers = [...(p.markers ?? [])].sort((x, y) => x.t - y.t);
  if (markers.length) head.push(`markers: ${markers.slice(0, 20).map((m) => `${r2(m.t)}s ${q(m.name, 30)}`).join(', ')}${markers.length > 20 ? ` (+${markers.length - 20})` : ''}`);
  head.push(`selected: ${selectedClipIds.length ? selectedClipIds.slice(0, 10).join(', ') : 'none'}`);
  // MM210: the media bin, so Medi can assemble from it (add_clip takes these ids).
  const bin = binLines(p, assets);

  // Video top-down (as the timeline shows it), then audio A1, A2…
  const ordered = [...p.tracks].sort((x, y) => (x.kind !== y.kind ? (x.kind === 'video' ? -1 : 1) : x.kind === 'video' ? y.index - x.index : x.index - y.index));
  const blocks = ordered.map((t) => ({ head: trackHead(t), lines: [...t.clips].sort((x, y) => x.timelineStart - y.timelineStart).map((c) => `  ${clipLine(c, assets)}`) }));
  const size = () =>
    head.join('\n').length + bin.head.length + 1 + bin.lines.reduce((m, l) => m + l.length + 1, 0) + 60 + blocks.reduce((n, b) => n + b.head.length + 1 + b.lines.reduce((m, l) => m + l.length + 1, 0), 0);
  let dropped = 0;
  // Longest track first: trim its last clips until the digest fits; then the bin's last (used) files.
  while (size() > STUDIO_DIGEST_MAX_CHARS - 40) {
    const longest = blocks.reduce((x, y) => (y.lines.length > x.lines.length ? y : x));
    if (longest.lines.length > 0) {
      longest.lines.pop();
      dropped += 1;
    } else if (bin.lines.length > 0) {
      bin.lines.pop();
      bin.hidden += 1;
    } else break;
  }
  const body = blocks.flatMap((b) => [b.head, ...(b.lines.length ? b.lines : ['  (empty)'])]);
  const binBlock = [bin.head, ...bin.lines, ...(bin.hidden ? [`  … ${bin.hidden} more files not shown`] : [])];
  return [...head, ...binBlock, ...body, ...(dropped ? [`… ${dropped} more clips not shown`] : [])].join('\n');
}

/** MM210: the compact transcript's budget (characters, inside the digest's), and each cue's longest text. */
export const TRANSCRIPT_MAX_CHARS = 4_000;
const TRANSCRIPT_CUE_CHARS = 120;

/**
 * MM210 decision 2: every caption cue as `start–end text` in timeline order, each text cut at
 * TRANSCRIPT_CUE_CHARS, the whole block cut at TRANSCRIPT_MAX_CHARS with a line that says how many
 * cues (and up to which time) were left out. Cue text is user data and is quoted.
 */
function transcriptLines(p: StudioProject): string[] {
  const cues = [...p.captions].sort((a, b) => a.startSeconds - b.startSeconds);
  const out = [`transcript (${cues.length} cue${cues.length === 1 ? '' : 's'}; start–end s "text"):`];
  let used = out[0].length;
  let shown = 0;
  for (const c of cues) {
    const line = `  ${r2(c.startSeconds)}–${r2(c.endSeconds)} ${q(c.text.replace(/\s+/g, ' ').trim(), TRANSCRIPT_CUE_CHARS)}`;
    if (used + line.length + 1 > TRANSCRIPT_MAX_CHARS - 80) break;
    out.push(line);
    used += line.length + 1;
    shown += 1;
  }
  if (shown < cues.length) out.push(`  … ${cues.length - shown} more cues not shown (${r2(cues[shown].startSeconds)}–${r2(cues[cues.length - 1].endSeconds)}s)`);
  return out;
}

/** MM210: how many bin files the digest lists at most (unused first), and the longest name it quotes. */
export const BIN_FILES_SHOWN = 40;
const BIN_NAME_CHARS = 40;

/**
 * MM210: one line per bin file the timeline can take (LUTs are graded, not placed, so they are left
 * out): `id · kind "name" · length · used|unused`, unused first (the material a build draws from),
 * then by name; files still uploading say so. Deterministic; names are quoted user text.
 */
function binLines(p: StudioProject, assets: StudioDigestInput['assets']): { head: string; lines: string[]; hidden: number } {
  const used = new Set(p.tracks.flatMap((t) => t.clips.map((c) => c.assetId)));
  const files = Object.entries(assets)
    .filter((e): e is [string, StudioDigestAsset] => !!e[1] && e[1].kind !== 'lut')
    .map(([id, a]) => ({ id, a, used: used.has(id) }))
    .sort((x, y) => (x.used !== y.used ? (x.used ? 1 : -1) : x.a.name.localeCompare(y.a.name, 'en') || x.id.localeCompare(y.id, 'en')));
  if (!files.length) return { head: 'media bin: empty (add_clip can only place files from the bin)', lines: [], hidden: 0 };
  const unused = files.filter((f) => !f.used).length;
  const lines = files.slice(0, BIN_FILES_SHOWN).map(({ id, a, used: u }) => {
    const len = a.kind === 'image' ? 'still' : a.durationSeconds && a.durationSeconds > 0 ? `${r2(a.durationSeconds)}s` : 'length unknown';
    return `  ${id} · ${a.kind} ${q(a.name, BIN_NAME_CHARS)} · ${len} · ${u ? 'used' : 'unused'}${a.ready === false ? ' · still processing' : ''}`;
  });
  return {
    head: `media bin (${files.length} file${files.length === 1 ? '' : 's'}, ${unused} unused; add_clip assetId):`,
    lines,
    hidden: files.length - lines.length,
  };
}

/** MM198: how many pauses the digest lists. */
const PAUSES_SHOWN = 8;
function pauseText(x: Pause): string {
  const cut = silenceCut(x);
  return `${r2(x.start)}–${r2(x.end)}s (${r2(pauseLength(x))}s${cut ? `, cut ${r2(cut.start)}–${r2(cut.end)}` : ''})`;
}

/** MM122: the word-timed cues the digest lists (ids for set_caption_words), and one cue's words. */
const CAPTION_CUES_SHOWN = 12;
function cueWordsLine(c: StudioProject['captions'][number]): string {
  const line = (c.words ?? []).map((w, i) => `${i}:${w.text}${w.emphasis ? '*' : ''}`).join(' ');
  return line.length > 200 ? `${line.slice(0, 199)}…` : line;
}

/** MM121: the caption look, animation, font and whether cues carry word timings (deterministic). */
function captionStyleDigest(p: StudioProject): string {
  const st = p.captionStyle;
  const parts: string[] = [];
  if (st?.lookId) parts.push(`look ${st.lookId}${captionLookModified(st) ? ' (modified)' : ''}`);
  parts.push(`animation ${st?.animation ?? 'none'}`);
  if (st?.fontFamily) parts.push(`font ${st.fontFamily}`);
  parts.push(p.captions.some((c) => (c.words?.length ?? 0) > 0) ? 'word-timed' : 'no word timings');
  return `, ${parts.join(', ')}`;
}
