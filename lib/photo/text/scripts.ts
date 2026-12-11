/**
 * Script of a code point, in the caption catalogue's vocabulary (MM121) plus
 * `latin` / `other`, for font fallback (design APERTURE_CONTENT_LAYERS.md §6.1)
 * and the `photo_text_edited.scripts` analytics prop (§12.2). Range tables,
 * not a Unicode database: the fonts only cover these scripts.
 */
export type TextScript = 'latin' | 'latin_ext' | 'cyrillic' | 'greek' | 'hebrew' | 'arabic' | 'devanagari' | 'han' | 'hangul' | 'other';

const RANGES: [number, number, TextScript][] = [
  [0x0000, 0x024f, 'latin'],
  [0x0250, 0x02af, 'latin_ext'],
  [0x0370, 0x03ff, 'greek'],
  [0x0400, 0x052f, 'cyrillic'],
  [0x0590, 0x05ff, 'hebrew'],
  [0x0600, 0x06ff, 'arabic'],
  [0x0750, 0x077f, 'arabic'],
  [0x08a0, 0x08ff, 'arabic'],
  [0x0900, 0x097f, 'devanagari'],
  [0x1100, 0x11ff, 'hangul'],
  [0x1e00, 0x1eff, 'latin_ext'],
  [0x1f00, 0x1fff, 'greek'],
  [0x2e80, 0x2fdf, 'han'],
  [0x3000, 0x303f, 'han'],
  [0x3040, 0x30ff, 'han'],
  [0x3130, 0x318f, 'hangul'],
  [0x3400, 0x4dbf, 'han'],
  [0x4e00, 0x9fff, 'han'],
  [0xa960, 0xa97f, 'hangul'],
  [0xac00, 0xd7af, 'hangul'],
  [0xd7b0, 0xd7ff, 'hangul'],
  [0xf900, 0xfaff, 'han'],
  [0xfb1d, 0xfb4f, 'hebrew'],
  [0xfb50, 0xfdff, 'arabic'],
  [0xfe70, 0xfeff, 'arabic'],
  [0xff00, 0xffef, 'han'],
  [0x20000, 0x2fa1f, 'han'],
];

export function scriptOf(cp: number): TextScript {
  let lo = 0;
  let hi = RANGES.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [a, b, s] = RANGES[mid];
    if (cp < a) hi = mid - 1;
    else if (cp > b) lo = mid + 1;
    else return s;
  }
  return 'other';
}

/** A code point that carries no script of its own (spaces, digits, common punctuation and symbols). */
export const isNeutral = (ch: string): boolean => /[\s\p{P}\p{S}\p{N}]/u.test(ch) && !/\p{L}/u.test(ch);

/** The analytics vocabulary (photo_text_edited.scripts, closed list). */
export type AnalyticsScript = 'latin' | 'cyrillic' | 'greek' | 'hebrew' | 'arabic' | 'devanagari' | 'cjk' | 'hangul' | 'other';

/** Distinct scripts of the letters in `text`, in a fixed order, comma-joined (never the text). */
export function textScriptsProp(text: string): string {
  const seen = new Set<AnalyticsScript>();
  for (const ch of text) {
    if (!/\p{L}/u.test(ch)) continue;
    const s = scriptOf(ch.codePointAt(0) as number);
    seen.add(s === 'latin_ext' ? 'latin' : s === 'han' ? 'cjk' : (s as AnalyticsScript));
  }
  const order: AnalyticsScript[] = ['latin', 'cyrillic', 'greek', 'hebrew', 'arabic', 'devanagari', 'cjk', 'hangul', 'other'];
  return order.filter((s) => seen.has(s)).join(',');
}
