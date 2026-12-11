/**
 * MM201: "Split into stems" on the vocal remover page.
 *
 * The API (media_manipulator_api `internal/services/stems.go`) owns the operation: one Demucs
 * run, `ai: { operation: 'split_stems', stems: 2 | 4 | 6 }`, returns `<name>_stems.zip` with one
 * file per stem, each in the format `ResolveStemFormat` gives (the same "Same as input" rule as
 * the two vocal operations, `lib/audio/stemFormat.ts`). One AI job per run, whatever the count.
 * Six stems is accepted only while the server's switch is on, which `GET /api/features` reports
 * as `stems6` (`lib/features/useStems6.ts`); the form offers 6 only then.
 *
 * This module is the UI's copy of the vocabulary (counts, stem names, the mode of the page) and
 * the pure helpers the form, the deep link and the result viewer share. No React, no DOM.
 */

/** The page's three modes: the two existing operations and the new split. */
export type VocalMode = 'remove' | 'isolate' | 'split';
export const VOCAL_MODES: readonly VocalMode[] = ['remove', 'isolate', 'split'];

export type StemCount = 2 | 4 | 6;
export const STEM_COUNTS: readonly StemCount[] = [2, 4, 6];
/** The count the split opens with: what most people searching "stem splitter" want. */
export const DEFAULT_STEM_COUNT: StemCount = 4;

export const SPLIT_STEMS_OPERATION = 'split_stems';

/** The stems each count returns, in the ZIP's order (vocals first, other last). */
export const STEM_NAMES: Readonly<Record<StemCount, readonly StemName[]>> = {
  2: ['vocals', 'instrumental'],
  4: ['vocals', 'drums', 'bass', 'other'],
  6: ['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'],
};

export type StemName = 'vocals' | 'instrumental' | 'drums' | 'bass' | 'guitar' | 'piano' | 'other';
const ALL_STEM_NAMES: readonly StemName[] = ['vocals', 'instrumental', 'drums', 'bass', 'guitar', 'piano', 'other'];

export function isVocalMode(v: unknown): v is VocalMode {
  return v === 'remove' || v === 'isolate' || v === 'split';
}

export function isStemCount(v: unknown): v is StemCount {
  return v === 2 || v === 4 || v === 6;
}

/** The AI operation a mode runs. */
export function operationForMode(mode: VocalMode): 'remove_vocals' | 'isolate_vocals' | typeof SPLIT_STEMS_OPERATION {
  if (mode === 'isolate') return 'isolate_vocals';
  if (mode === 'split') return SPLIT_STEMS_OPERATION;
  return 'remove_vocals';
}

/** The mode a page's preset operation opens in. */
export function modeForOperation(op: string | null | undefined): VocalMode {
  if (op === 'isolate_vocals') return 'isolate';
  if (op === SPLIT_STEMS_OPERATION) return 'split';
  return 'remove';
}

/** The counts the form offers: 2 and 4 always, 6 only while the server accepts it. */
export function offeredStemCounts(sixEnabled: boolean): StemCount[] {
  return sixEnabled ? [2, 4, 6] : [2, 4];
}

/**
 * The count to submit. A deep link or a remembered 6 falls back to 4 while six is off, so the
 * form never sends a count the API would refuse.
 */
export function effectiveStemCount(requested: unknown, sixEnabled: boolean): StemCount {
  if (!isStemCount(requested)) return DEFAULT_STEM_COUNT;
  if (requested === 6 && !sixEnabled) return DEFAULT_STEM_COUNT;
  return requested;
}

/** `My Song.mp3` -> `My Song_stems.zip`, the API's result name. */
export function stemsZipName(originalName: string): string {
  const dot = originalName.lastIndexOf('.');
  const base = (dot > 0 ? originalName.slice(0, dot) : originalName) || 'converted';
  return `${base}_stems.zip`;
}

/**
 * Which stem a ZIP entry holds, from its name (`My Song_drums.mp3` -> `drums`), or null for an
 * entry that is not one of ours. The longest match wins, so "instrumental" is never read as
 * something shorter.
 */
export function stemOfEntry(path: string): StemName | null {
  const file = path.split('/').pop() ?? path;
  const base = file.replace(/\.[^.]+$/, '').toLowerCase();
  let best: StemName | null = null;
  for (const name of ALL_STEM_NAMES) {
    if (base === name || base.endsWith(`_${name}`)) {
      if (!best || name.length > best.length) best = name;
    }
  }
  return best;
}

/** True when an archive's files are a stem split: every entry is audio named after a stem. */
export function isStemArchive(entries: ReadonlyArray<{ path: string; isDir: boolean; kind: string }>): boolean {
  const files = entries.filter((e) => !e.isDir);
  return files.length >= 2 && files.every((e) => e.kind === 'audio' && stemOfEntry(e.path) !== null);
}

/** Sort stem entries into the API's order (vocals, ..., other). */
export function sortStemEntries<T extends { path: string }>(entries: readonly T[]): T[] {
  const rank = (e: T) => {
    const s = stemOfEntry(e.path);
    return s ? ALL_STEM_NAMES.indexOf(s) : ALL_STEM_NAMES.length;
  };
  return [...entries].sort((a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path));
}
