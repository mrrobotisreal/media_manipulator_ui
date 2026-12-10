import type { StudioCaptionCue } from '@/lib/studioTypes';
import type { TimeRange } from '@/lib/studio/rippleRange';
import { findPauses, PAUSE_CHIP_SECONDS, silenceCut } from '@/lib/studio/pauses';

/**
 * MM198 decision 2 and 3: the transcript panel's model. Word-timed cues become runs of word
 * tokens, with a pause chip before any word that follows a gap of at least `PAUSE_CHIP_SECONDS`.
 * Selection is a span of tokens in reading order; cutting it removes the time from the first
 * token's start to the last one's end (a pause at either edge keeps its breath, as "Remove
 * silences" does).
 */

export type TranscriptToken =
  | { kind: 'word'; key: string; cueId: string; index: number; text: string; start: number; end: number }
  | { kind: 'pause'; key: string; start: number; end: number };

export interface TranscriptBlock {
  cueId: string;
  start: number;
  /** Word-timed cue: its tokens. A cue without word timings is shown as plain text only. */
  tokens: TranscriptToken[];
  text: string;
}

export interface Transcript {
  blocks: TranscriptBlock[];
  /** Every token in reading order (selection indexes into this). */
  tokens: TranscriptToken[];
  /** Word tokens only, sorted by start (the playback highlight searches it). */
  words: Extract<TranscriptToken, { kind: 'word' }>[];
  wordCount: number;
}

export function buildTranscript(cues: readonly StudioCaptionCue[], pauseMin = PAUSE_CHIP_SECONDS): Transcript {
  const sorted = [...cues].sort((a, b) => a.startSeconds - b.startSeconds);
  const pauseBefore = new Map<string, { start: number; end: number }>();
  for (const p of findPauses(sorted, pauseMin)) pauseBefore.set(`${p.beforeCueId}:${p.beforeWordIndex}`, p);
  const blocks: TranscriptBlock[] = [];
  const tokens: TranscriptToken[] = [];
  for (const cue of sorted) {
    const block: TranscriptBlock = { cueId: cue.id, start: cue.startSeconds, tokens: [], text: cue.text };
    (cue.words ?? []).forEach((w, i) => {
      const p = pauseBefore.get(`${cue.id}:${i}`);
      if (p) block.tokens.push({ kind: 'pause', key: `p:${cue.id}:${i}`, start: p.start, end: p.end });
      block.tokens.push({ kind: 'word', key: `w:${cue.id}:${i}`, cueId: cue.id, index: i, text: w.text, start: w.startSeconds, end: w.endSeconds });
    });
    tokens.push(...block.tokens);
    blocks.push(block);
  }
  const words = tokens.filter((t): t is Extract<TranscriptToken, { kind: 'word' }> => t.kind === 'word').sort((a, b) => a.start - b.start);
  return { blocks, tokens, words, wordCount: words.length };
}

/** The word being spoken at `t` (start <= t < end), or null. Binary search over `words`. */
export function wordAt(words: Transcript['words'], t: number): string | null {
  let lo = 0;
  let hi = words.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const w = words[mid];
    if (t < w.start) hi = mid - 1;
    else if (t >= w.end) lo = mid + 1;
    else return w.key;
  }
  return null;
}

export interface TranscriptCut {
  range: TimeRange;
  kind: 'words' | 'pause' | 'mixed';
  words: number;
}

/** What cutting tokens[a..b] (either order) removes, or null when nothing would go. */
export function cutForSelection(tokens: readonly TranscriptToken[], a: number, b: number): TranscriptCut | null {
  const lo = Math.max(0, Math.min(a, b));
  const hi = Math.min(tokens.length - 1, Math.max(a, b));
  if (hi < lo || tokens.length === 0) return null;
  const first = tokens[lo];
  const last = tokens[hi];
  const start = first.kind === 'word' ? first.start : (silenceCut(first)?.start ?? first.start);
  const end = last.kind === 'word' ? last.end : (silenceCut(last)?.end ?? last.end);
  if (!(end - start > 0.01)) return null;
  const span = tokens.slice(lo, hi + 1);
  const words = span.filter((t) => t.kind === 'word').length;
  const kind = words === span.length ? 'words' : words === 0 ? 'pause' : 'mixed';
  return { range: { start, end }, kind, words };
}

/** Case- and punctuation-insensitive form of a word for search. */
export const searchForm = (s: string): string =>
  s
    .toLocaleLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, '');

/** Indexes (into `tokens`) of the words matching `query`: every query word in order, consecutive. */
export function searchTranscript(tokens: readonly TranscriptToken[], query: string): number[] {
  const q = searchForm(query).split(/\s+/).filter(Boolean);
  if (q.length === 0) return [];
  const wordIdx = tokens.flatMap((t, i) => (t.kind === 'word' ? [i] : []));
  const forms = wordIdx.map((i) => searchForm((tokens[i] as Extract<TranscriptToken, { kind: 'word' }>).text));
  const out: number[] = [];
  for (let w = 0; w + q.length <= forms.length; w += 1) {
    let ok = true;
    for (let k = 0; k < q.length && ok; k += 1) {
      const last = k === q.length - 1;
      ok = last ? forms[w + k].startsWith(q[k]) || (q.length === 1 && forms[w + k].includes(q[k])) : forms[w + k] === q[k];
    }
    if (ok) out.push(wordIdx[w]);
  }
  return out;
}

/** m:ss.s for the cue gutter and the silences list. */
export function clock(s: number): string {
  const m = Math.floor(Math.max(0, s) / 60);
  const r = Math.max(0, s) - m * 60;
  return `${m}:${r.toFixed(1).padStart(4, '0')}`;
}

/** One decimal, for "1.4 s". */
export const secondsText = (s: number): string => (Math.round(s * 10) / 10).toFixed(1);
