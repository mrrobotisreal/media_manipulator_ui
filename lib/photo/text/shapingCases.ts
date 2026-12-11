/**
 * The shaping golden cases (MM221, design APERTURE_CONTENT_LAYERS.md §6.5 item
 * 1). `scripts/photo-goldens.ts` writes `fixtures/shaping/<name>.json` (the
 * expected `shaped` block for these inputs) and `shaping.test.ts` re-shapes
 * every case and compares byte for byte, so a harfbuzzjs or bidi-js bump, a
 * font change or a shaper change fails until the goldens are regenerated on
 * purpose. The API copies the files and checks every stored outline against
 * its TTFs (`internal/photo` conformance test).
 */
import type { ContentBox } from '@/lib/photo/photoTypes';

export interface ShapingCase {
  params: Record<string, unknown>;
  box?: Partial<ContentBox>;
  /** Output aspect (width / height). */
  aspect?: number;
  /** What the case pins (documentation only). */
  note: string;
}

const BOX: ContentBox = { x: 0.5, y: 0.5, w: 0.6, h: 0.3, rotate: 0 };
export const shapingBox = (c: ShapingCase): ContentBox => ({ ...BOX, ...c.box });

export const SHAPING_CASES: Record<string, ShapingCase> = {
  'latin-kerning-ligature': { params: { text: 'office AVATAR Wave', family: 'Open Sans' }, note: 'kerning pairs (AV, Wa) and the ffi ligature (Open Sans has it; the catalogue Inter build has no liga)' },
  'latin-letter-spacing': { params: { text: 'office spaced', family: 'Inter', letterSpacing: 0.12 }, note: 'letter spacing adds to every advance and turns ligatures off' },
  'latin-wrap-box': {
    params: { text: 'The quick brown fox jumps over the lazy dog near the riverbank', family: 'Open Sans', size: 0.05 },
    box: { w: 0.35 },
    note: 'greedy wrap at the box width',
  },
  'align-left-top': { params: { text: 'Left and top\nsecond line', family: 'Lora', align: 'left', vAlign: 'top' }, note: 'left/top anchor' },
  'align-right-bottom': { params: { text: 'Right, bottom\nshort', family: 'Montserrat', align: 'right', vAlign: 'bottom', weight: 700 }, note: 'right/bottom anchor, bold' },
  'align-center-hard-breaks': { params: { text: 'One\n\nThree after an empty line', family: 'Poppins', wrap: 'none' }, note: 'hard breaks, an empty paragraph, wrap none' },
  'cyrillic': { params: { text: 'Съешь же ещё этих мягких булок', family: 'Inter' }, note: 'Cyrillic in the primary family' },
  'greek': { params: { text: 'Ξεσκεπάζω την ψυχοφθόρα βδελυγμία', family: 'Noto Sans' }, note: 'Greek' },
  'hebrew-rtl': { params: { text: 'שלום עולם', family: 'Inter' }, note: 'Hebrew falls back to Noto Sans Hebrew, right to left' },
  'arabic-joining-number': { params: { text: 'مرحبا بالعالم 2026', family: 'Inter' }, note: 'Arabic joining, RTL, a Latin number inside' },
  'mixed-bidi': { params: { text: 'Price: 40 شيكل today', family: 'Open Sans' }, note: 'LTR paragraph with an RTL run' },
  'devanagari': { params: { text: 'नमस्ते दुनिया', family: 'Inter' }, note: 'Devanagari reordering via Noto Sans' },
  'chinese-fallback': { params: { text: '你好，世界。欢迎使用', family: 'Inter', size: 0.08 }, box: { w: 0.4 }, note: 'CJK fallback to Noto Sans SC, per-character breaks, kinsoku' },
  'korean': { params: { text: '안녕하세요 세계', family: 'Montserrat' }, note: 'Hangul fallback to Noto Sans KR' },
  'no-bold-family': { params: { text: 'BANGERS ONLY REGULAR', family: 'Bangers', weight: 700 }, note: 'a family without bold clamps to 400' },
  'emoji-notdef': { params: { text: 'Hi 🙂 there', family: 'Inter' }, note: 'no colour font ships: the emoji is the .notdef box' },
  'uppercase-eszett': { params: { text: 'straße größe', family: 'Open Sans', uppercase: true }, note: 'uppercase before shaping: ß becomes SS' },
  'background-line-mode': {
    params: { text: 'Boxed\nper line', family: 'Oswald', background: { color: '#111111', alpha: 0.7, padding: 0.015, radius: 0.3, mode: 'line' } },
    note: 'background boxes per line',
  },
  'serif-lineheight': { params: { text: 'Merriweather\nloose leading', family: 'Merriweather', lineHeight: 1.8 }, note: 'line height' },
  'mono-long-word': {
    params: { text: 'Supercalifragilisticexpialidocious', family: 'JetBrains Mono', size: 0.06 },
    box: { w: 0.3 },
    note: 'a word wider than the box breaks between graphemes',
  },
  'script-family': { params: { text: 'Dancing with words', family: 'Dancing Script', size: 0.09 }, note: 'script face' },
};
