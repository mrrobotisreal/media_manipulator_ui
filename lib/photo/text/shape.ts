/**
 * The text shaper (MM221, design APERTURE_CONTENT_LAYERS.md §6.2-§6.4): text
 * params → `ShapedText` (glyph outlines + placed glyphs), once, in the
 * browser. Every renderer only fills what this produces.
 *
 * Pipeline per paragraph (`\n` = hard break): uppercase (when asked) →
 * bidi levels (bidi-js, auto base direction) → per-character font
 * (the chosen family, else the catalogue fallback for the character's script;
 * spaces, digits, punctuation and marks follow their neighbour) → logical
 * shaping for measurement → greedy line breaking (`lineBreak.ts`) → per line:
 * runs of one level and one font, shaped by HarfBuzz with the right direction
 * and the whole paragraph as context, reordered visually (UAX #9 L2) and
 * placed. Letter spacing is added to every advancing glyph (ligatures off when
 * it is not 0). Nothing here depends on the DOM: the engines and the loaded
 * faces are injected (`engines.ts` in the browser, the npm packages in Node).
 *
 * Units: positions in H units (fractions of the output height) from the
 * anchor (`anchor`: the box edge or centre the alignment hangs on, so the
 * stored positions do not depend on the box size); outlines in font units.
 */
import type { Buffer as HbBuffer, Feature as HbFeature, Font as HbFont } from 'harfbuzzjs';
import type { ContentBox, ShapedText, TextParams } from '@/lib/photo/photoTypes';
import { PHOTO_FONT_FACES, PHOTO_FONT_FALLBACKS, PHOTO_SCRIPT_PRIORITY, type PhotoFontFace } from './fontManifest.generated';
import { pathFromCommands } from './glyphPath';
import { breakLines } from './lineBreak';
import { sha256Hex } from './sha256';
import { isNeutral, scriptOf } from './scripts';

/** Bumped when the shaper's output changes for the same input (part of `shaped.key`). */
export const SHAPER_VERSION = 'mm221-1/harfbuzzjs-1.6.4/bidi-js-1.1.0';

type HbModule = typeof import('harfbuzzjs');
interface BidiApi {
  getEmbeddingLevels(text: string, dir?: 'ltr' | 'rtl' | 'auto'): { levels: Uint8Array; paragraphs: { start: number; end: number; level: number }[] };
}
export interface TextEngines {
  hb: HbModule;
  bidi: BidiApi;
}

/** A face loaded into HarfBuzz. */
export interface LoadedFace {
  meta: PhotoFontFace;
  font: HbFont;
  upem: number;
  ascender: number;
  descender: number;
}
/** Sync lookup of a loaded face; null when it is not loaded (yet). */
export type FaceProvider = (family: string, weight: 400 | 700) => LoadedFace | null;

export function faceMeta(family: string, weight: 400 | 700): PhotoFontFace | null {
  return PHOTO_FONT_FACES.find((f) => f.family === family && f.weight === weight) ?? PHOTO_FONT_FACES.find((f) => f.family === family && f.weight === 400) ?? null;
}

/** Make a LoadedFace from TTF bytes (the caller checked the sha256 against the manifest). */
export function loadFace(hb: HbModule, meta: PhotoFontFace, bytes: Uint8Array | ArrayBuffer): LoadedFace {
  const face = new hb.Face(new hb.Blob(bytes));
  const font = new hb.Font(face);
  const ext = font.hExtents();
  return { meta, font, upem: face.upem, ascender: ext.ascender, descender: -ext.descender };
}

export type ShapeResult = { ok: true; shaped: ShapedText } | { ok: false; missing: { family: string; weight: 400 | 700 }[] };

const round6 = (v: number) => {
  const r = Math.round(v * 1e6) / 1e6;
  return r === 0 ? 0 : r;
};

/** The layout width (H units) a `wrap: box` layer breaks at, for an output of aspect W/H. */
export const wrapWidth = (box: Pick<ContentBox, 'w'>, aspect: number): number => round6(box.w * aspect);

/** The part of the params that changes `shaped` (colours do not). */
function keyParams(p: TextParams) {
  return {
    text: p.text,
    family: p.family,
    weight: p.weight,
    size: p.size,
    lineHeight: p.lineHeight,
    letterSpacing: p.letterSpacing,
    align: p.align,
    vAlign: p.vAlign,
    wrap: p.wrap,
    uppercase: p.uppercase,
    background: p.background ? { padding: p.background.padding, radius: p.background.radius, mode: p.background.mode } : null,
  };
}

/** `shaped.key`: sha256-16 of the shaping inputs, the fonts used and the shaper version. */
export function shapedKey(p: TextParams, wrapW: number | null, fontHashes: readonly string[]): string {
  return sha256Hex(JSON.stringify({ p: keyParams(p), w: p.wrap === 'box' ? wrapW : null, f: fontHashes, v: SHAPER_VERSION })).slice(0, 16);
}

/** True when the stored outlines still match the params, box and aspect (else the layer must be re-shaped before saving). */
export function shapedIsCurrent(layer: { params: TextParams; box: ContentBox; shaped: ShapedText | null }, aspect: number): boolean {
  const sh = layer.shaped;
  if (!sh) return false;
  return sh.key === shapedKey(layer.params, wrapWidth(layer.box, aspect), sh.fonts.map((f) => f.sha256));
}

/** The family a code point falls back to (catalogue order, MM121 rule), or null (draws the primary's .notdef). */
function fallbackFamily(cp: number): string | null {
  const s = scriptOf(cp);
  if (s === 'latin' || s === 'latin_ext' || s === 'other') return PHOTO_FONT_FALLBACKS[0] ?? null;
  return PHOTO_SCRIPT_PRIORITY.find((x) => x.script === s)?.family ?? null;
}

interface Para {
  text: string;
  levels: Uint8Array;
  /** Face index (into `used`) per UTF-16 unit. */
  faceAt: Int16Array;
}

export function shapeText(input: { params: TextParams; box: ContentBox; aspect: number }, engines: TextEngines, provide: FaceProvider): ShapeResult {
  const { hb, bidi } = engines;
  const p = input.params;
  const primary = provide(p.family, p.weight);
  const missing = new Map<string, { family: string; weight: 400 | 700 }>();
  const need = (family: string, weight: 400 | 700) => {
    const m = faceMeta(family, weight);
    if (m) missing.set(`${m.family}|${m.weight}`, { family: m.family, weight: m.weight });
  };
  if (!primary) {
    need(p.family, p.weight);
    return { ok: false, missing: [...missing.values()] };
  }
  const used: LoadedFace[] = [primary];
  const faceIndex = (f: LoadedFace) => {
    let i = used.indexOf(f);
    if (i < 0) {
      used.push(f);
      i = used.length - 1;
    }
    return i;
  };
  const has = (f: LoadedFace, cp: number) => f.font.nominalGlyph(cp) !== undefined;
  const text = p.uppercase ? p.text.toUpperCase() : p.text;
  const paraTexts = text.split('\n');
  const paras: Para[] = [];
  for (const pt of paraTexts) {
    const levels = pt.length ? bidi.getEmbeddingLevels(pt, 'auto').levels : new Uint8Array(0);
    const faceAt = new Int16Array(pt.length).fill(-1);
    // Pass 1: letters choose a face; neutral characters wait.
    for (let i = 0; i < pt.length; ) {
      const cp = pt.codePointAt(i) as number;
      const n = cp > 0xffff ? 2 : 1;
      const ch = String.fromCodePoint(cp);
      if (!isNeutral(ch) && !/\p{M}/u.test(ch)) {
        let pick: LoadedFace | null = has(primary, cp) ? primary : null;
        if (!pick) {
          const fam = fallbackFamily(cp);
          if (fam) {
            const f = provide(fam, p.weight);
            if (!f) need(fam, p.weight);
            else if (has(f, cp)) pick = f;
          }
        }
        const idx = faceIndex(pick ?? primary);
        for (let k = 0; k < n; k += 1) faceAt[i + k] = idx;
      }
      i += n;
    }
    // Pass 2: marks and neutrals follow the previous letter's face if it has them, else the next, else the primary.
    for (let i = 0; i < pt.length; ) {
      const cp = pt.codePointAt(i) as number;
      const n = cp > 0xffff ? 2 : 1;
      if (faceAt[i] < 0) {
        let idx = -1;
        for (let j = i - 1; j >= 0; j -= 1) {
          if (faceAt[j] >= 0) {
            if (has(used[faceAt[j]], cp) || /\p{M}/u.test(String.fromCodePoint(cp))) idx = faceAt[j];
            break;
          }
        }
        if (idx < 0) {
          for (let j = i + n; j < pt.length; j += 1) {
            if (faceAt[j] >= 0) {
              if (has(used[faceAt[j]], cp)) idx = faceAt[j];
              break;
            }
          }
        }
        if (idx < 0) idx = has(primary, cp) ? 0 : 0;
        for (let k = 0; k < n; k += 1) faceAt[i + k] = idx;
      }
      i += n;
    }
    paras.push({ text: pt, levels, faceAt });
  }
  if (missing.size) return { ok: false, missing: [...missing.values()] };

  const size = p.size;
  const spacingEm = p.letterSpacing;
  const features: HbFeature[] = spacingEm !== 0 ? [new hb.Feature('liga', 0), new hb.Feature('clig', 0)] : [];
  const buf: HbBuffer = new hb.Buffer();

  /** Shape [s, e) of `para` with one face and one direction; glyphs come back in visual order. */
  const shapeRun = (para: Para, s: number, e: number, face: LoadedFace, rtl: boolean) => {
    buf.reset();
    buf.addText(para.text, s, e - s);
    buf.setDirection(rtl ? hb.Direction.RTL : hb.Direction.LTR);
    buf.guessSegmentProperties();
    hb.shape(face.font, buf, features);
    const infos = buf.getGlyphInfos();
    const pos = buf.getGlyphPositions();
    return infos.map((g, i) => ({ gid: g.codepoint, cluster: g.cluster, ax: pos[i].xAdvance, dx: pos[i].xOffset, dy: pos[i].yOffset }));
  };
  /** Split [s, e) into maximal runs of one level and one face. */
  const runsOf = (para: Para, s: number, e: number) => {
    const out: { s: number; e: number; level: number; face: number }[] = [];
    let i = s;
    while (i < e) {
      const level = para.levels[i] ?? 0;
      const face = para.faceAt[i];
      let j = i + 1;
      while (j < e && (para.levels[j] ?? 0) === level && para.faceAt[j] === face) j += 1;
      out.push({ s: i, e: j, level, face });
      i = j;
    }
    return out;
  };
  const scaleOf = (face: LoadedFace) => size / face.upem;
  const spacing = spacingEm * size;

  // Measurement: per UTF-16 index, the advance (H units) of the glyphs whose cluster starts there.
  const measure = (para: Para): Float64Array => {
    const adv = new Float64Array(para.text.length + 1);
    for (const r of runsOf(para, 0, para.text.length)) {
      const face = used[r.face];
      const sc = scaleOf(face);
      for (const g of shapeRun(para, r.s, r.e, face, r.level % 2 === 1)) adv[g.cluster] += g.ax * sc + (g.ax !== 0 ? spacing : 0);
    }
    return adv;
  };

  const maxW = p.wrap === 'box' ? wrapWidth(input.box, input.aspect) : Infinity;
  const lineH = p.lineHeight * size;
  const asc = (primary.ascender / primary.upem) * size;
  const desc = (primary.descender / primary.upem) * size;
  const baselineInLine = (lineH - (asc + desc)) / 2 + asc;

  type Placed = { face: number; x0: number; items: [string, number, number][] };
  const lines: { width: number; runs: Placed[] }[] = [];
  const glyphs: Record<string, string> = {};
  const glyphKey = (face: number, gid: number) => {
    const key = `${face}:${gid}`;
    if (!(key in glyphs)) glyphs[key] = pathFromCommands(used[face].font.glyphToJson(gid));
    return key;
  };

  for (const para of paras) {
    const adv = measure(para);
    const prefix = new Float64Array(para.text.length + 1);
    for (let i = 0; i < para.text.length; i += 1) prefix[i + 1] = prefix[i] + adv[i];
    const ranges = maxW === Infinity ? [[0, para.text.replace(/\s+$/u, '').length] as [number, number]] : breakLines(para.text, maxW, (s, e) => prefix[e] - prefix[s]);
    for (const [s, e] of ranges) {
      const runs = runsOf(para, s, e);
      // UAX #9 L2: from the highest level down to the lowest odd level, reverse runs at that level or higher.
      const order = runs.map((_, i) => i);
      const maxLevel = runs.reduce((m, r) => Math.max(m, r.level), 0);
      const minOdd = runs.reduce((m, r) => (r.level % 2 === 1 ? Math.min(m, r.level) : m), Infinity);
      for (let lv = maxLevel; lv >= minOdd && lv > 0; lv -= 1) {
        for (let i = 0; i < order.length; ) {
          if (runs[order[i]].level >= lv) {
            let j = i;
            while (j < order.length && runs[order[j]].level >= lv) j += 1;
            const seg = order.slice(i, j).reverse();
            order.splice(i, j - i, ...seg);
            i = j;
          } else i += 1;
        }
      }
      let pen = 0;
      const placed: Placed[] = [];
      for (const ri of order) {
        const r = runs[ri];
        const face = used[r.face];
        const sc = scaleOf(face);
        const run: Placed = { face: r.face, x0: round6(pen), items: [] };
        let local = 0;
        for (const g of shapeRun(para, r.s, r.e, face, r.level % 2 === 1)) {
          run.items.push([glyphKey(r.face, g.gid), round6(local + g.dx * sc), round6(-g.dy * sc)]);
          local += g.ax * sc + (g.ax !== 0 ? spacing : 0);
        }
        pen += local;
        if (run.items.length) placed.push(run);
      }
      // Trailing letter spacing does not count toward the line width.
      const width = pen > 0 && spacing !== 0 ? Math.max(0, pen - spacing) : pen;
      lines.push({ width, runs: placed });
    }
  }

  const blockW = lines.reduce((m, l) => Math.max(m, l.width), 0);
  const blockH = lines.length * lineH;
  const anchorX = p.align === 'left' ? -1 : p.align === 'right' ? 1 : 0;
  const anchorY = p.vAlign === 'top' ? -1 : p.vAlign === 'bottom' ? 1 : 0;
  const top = anchorY === -1 ? 0 : anchorY === 1 ? -blockH : -blockH / 2;
  const lineLeft = (w: number) => (anchorX === -1 ? 0 : anchorX === 1 ? -w : -w / 2);
  const runsOut: ShapedText['runs'] = [];
  lines.forEach((l, i) => {
    const baseline = top + i * lineH + baselineInLine;
    const left = lineLeft(l.width);
    for (const r of l.runs) runsOut.push({ font: r.face, size: round6(size), x0: round6(left + r.x0), y0: round6(baseline), items: r.items });
  });
  const bg: [number, number, number, number, number][] = [];
  if (p.background) {
    const pad = p.background.padding;
    const rect = (x: number, y: number, w: number, h: number) => {
      const W = w + 2 * pad;
      const Hh = h + 2 * pad;
      bg.push([round6(x - pad), round6(y - pad), round6(W), round6(Hh), round6(p.background!.radius * Math.min(W, Hh))]);
    };
    if (p.background.mode === 'line') lines.forEach((l, i) => l.width > 0 && rect(lineLeft(l.width), top + i * lineH, l.width, lineH));
    else if (blockW > 0) rect(lineLeft(blockW), top, blockW, blockH);
  }
  const fonts = used.map((f) => ({ family: f.meta.family, weight: f.meta.weight, sha256: f.meta.sha256, upem: f.upem }));
  const shaped: ShapedText = {
    v: 1,
    key: shapedKey(p, maxW === Infinity ? null : maxW, fonts.map((f) => f.sha256)),
    fonts,
    anchor: { x: anchorX, y: anchorY },
    glyphs,
    runs: runsOut,
    bg,
    bounds: { w: round6(blockW), h: round6(blockH) },
  };
  return { ok: true, shaped };
}
