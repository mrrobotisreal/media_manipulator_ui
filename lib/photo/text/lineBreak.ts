/**
 * Line breaking for text layers (MM221, design APERTURE_CONTENT_LAYERS.md §6.3
 * `wrap`). Ours, not the browser's: the result is stored in the document, so
 * the server never breaks lines. Greedy over break opportunities:
 *
 * - after a run of white space (the space hangs at the end of the line),
 * - after a hyphen or a slash followed by a letter,
 * - before and after each CJK ideograph, kana or hangul syllable, except
 *   before closing CJK punctuation and after opening punctuation (kinsoku),
 * - at `Intl.Segmenter` word boundaries between two word-like segments of a
 *   script written without spaces (Thai, Lao, Khmer, Myanmar),
 * - and, only when a single word is wider than the box, between graphemes.
 *
 * Indices are UTF-16 offsets into the paragraph (no `\n` inside).
 */
import { scriptOf } from './scripts';

const NO_START = new Set('、。，．,.!?！？）)]］｝」』】〉》〕〗〙〛：；:;…‥ー々ゝゞヽヾーァィゥェォッャュョヮヵヶぁぃぅぇぉっゃゅょゎゕゖ'.split(''));
const NO_END = new Set('（([［｛「『【〈《〔〖〘〚'.split(''));
const isSpace = (ch: string) => /\s/u.test(ch);
const isCjk = (cp: number) => {
  const s = scriptOf(cp);
  return s === 'han' || s === 'hangul';
};
const NO_SPACE_SCRIPT = /[฀-໿က-႟ក-៿]/u;

/** Sorted break opportunities: indices i (0 < i < text.length) where a line may start. */
export function breakOpportunities(text: string): number[] {
  const out = new Set<number>();
  const chars: { ch: string; i: number }[] = [];
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i) as number;
    const ch = String.fromCodePoint(cp);
    chars.push({ ch, i });
    i += ch.length;
  }
  for (let k = 1; k < chars.length; k += 1) {
    const prev = chars[k - 1].ch;
    const cur = chars[k].ch;
    const i = chars[k].i;
    if (isSpace(prev) && !isSpace(cur)) out.add(i);
    else if ((prev === '-' || prev === '/') && /\p{L}/u.test(cur) && k >= 2 && /\p{L}/u.test(chars[k - 2].ch)) out.add(i);
    else if (!isSpace(cur) && !isSpace(prev)) {
      const pc = prev.codePointAt(0) as number;
      const cc = cur.codePointAt(0) as number;
      if ((isCjk(pc) || isCjk(cc)) && !NO_START.has(cur) && !NO_END.has(prev) && !/\p{M}/u.test(cur)) out.add(i);
    }
  }
  if (NO_SPACE_SCRIPT.test(text) && typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter('th', { granularity: 'word' });
    let prevLike = false;
    let prevNoSpace = false;
    for (const s of seg.segment(text)) {
      const noSpace = NO_SPACE_SCRIPT.test(s.segment);
      if (s.index > 0 && s.isWordLike && prevLike && (noSpace || prevNoSpace)) out.add(s.index);
      prevLike = !!s.isWordLike;
      prevNoSpace = noSpace;
    }
  }
  return [...out].sort((a, b) => a - b);
}

/** Grapheme boundaries inside [s, e) (emergency breaks for a word wider than the box). */
export function graphemeBreaks(text: string, s: number, e: number): number[] {
  const out: number[] = [];
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    for (const g of seg.segment(text.slice(s, e))) if (g.index > 0) out.push(s + g.index);
  } else {
    for (let i = s + 1; i < e; i += 1) if (!(text.charCodeAt(i) >= 0xdc00 && text.charCodeAt(i) <= 0xdfff)) out.push(i);
  }
  return out;
}

/** [s, e) without trailing white space. */
export function trimEnd(text: string, s: number, e: number): number {
  let end = e;
  while (end > s && isSpace(text[end - 1])) end -= 1;
  return end;
}

/**
 * Greedy breaking of one paragraph. `width(s, e)` is the advance of [s, e)
 * without trailing white space; `max` the box width (same units). Returns
 * line ranges [s, e) with trailing white space removed. Every paragraph has at
 * least one line (an empty one for an empty paragraph).
 */
export function breakLines(text: string, max: number, width: (s: number, e: number) => number): [number, number][] {
  if (text.length === 0) return [[0, 0]];
  const opps = [...breakOpportunities(text), text.length];
  const lines: [number, number][] = [];
  let start = 0;
  while (start < text.length) {
    let best = -1;
    for (const o of opps) {
      if (o <= start) continue;
      if (width(start, trimEnd(text, start, o)) <= max + 1e-9) best = o;
      else break;
    }
    if (best < 0) {
      const first = opps.find((o) => o > start) ?? text.length;
      // One word wider than the box: break between graphemes, keeping at least one.
      const g = graphemeBreaks(text, start, trimEnd(text, start, first));
      let cut = -1;
      for (const b of g) {
        if (width(start, b) <= max + 1e-9) cut = b;
        else break;
      }
      best = cut > start ? cut : g.find((b) => b > start) ?? first;
    }
    lines.push([start, trimEnd(text, start, best)]);
    start = best;
    while (start < text.length && isSpace(text[start])) start += 1;
  }
  return lines;
}
