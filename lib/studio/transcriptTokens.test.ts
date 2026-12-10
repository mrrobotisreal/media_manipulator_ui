import { describe, expect, it } from 'vitest';
import type { StudioCaptionCue } from '@/lib/studioTypes';
import { findPauses, longestPauses, silenceCut } from './pauses';
import { buildTranscript, clock, cutForSelection, searchTranscript, wordAt } from './transcriptTokens';

const w = (text: string, startSeconds: number, endSeconds: number) => ({ text, startSeconds, endSeconds });
const cues: StudioCaptionCue[] = [
  { id: 'b', startSeconds: 5, endSeconds: 7, text: 'Never skip it.', words: [w('Never', 5, 5.4), w('skip', 5.5, 6), w('it.', 6.1, 7)] },
  { id: 'a', startSeconds: 0, endSeconds: 3, text: 'So, um, hello', words: [w('So,', 0, 0.4), w('um,', 1.4, 1.7), w('hello', 1.8, 3)] },
  { id: 'c', startSeconds: 8, endSeconds: 9, text: 'plain cue' },
];

describe('pauses', () => {
  it('finds gaps between consecutive words across cues, in time order', () => {
    expect(findPauses(cues, 0.5).map((p) => [p.start, p.end, p.beforeCueId, p.beforeWordIndex])).toEqual([
      [0.4, 1.4, 'a', 1],
      [3, 5, 'b', 0],
    ]);
    expect(longestPauses(cues, 1).map((p) => p.start)).toEqual([3]);
  });
  it('keeps a breath on each side and skips a pause too short to cut', () => {
    expect(silenceCut({ start: 3, end: 5 })).toEqual({ start: 3.15, end: 4.85 });
    expect(silenceCut({ start: 1, end: 1.3 })).toBeNull();
  });
});

describe('buildTranscript', () => {
  const tr = buildTranscript(cues);
  it('groups words by cue in time order and puts a pause chip before the word after a long gap', () => {
    expect(tr.blocks.map((b) => b.cueId)).toEqual(['a', 'b', 'c']);
    expect(tr.blocks[0].tokens.map((t) => (t.kind === 'word' ? t.text : `[${(t.end - t.start).toFixed(1)}]`))).toEqual(['So,', '[1.0]', 'um,', 'hello']);
    expect(tr.blocks[1].tokens[0]).toMatchObject({ kind: 'pause', start: 3, end: 5 });
    expect(tr.blocks[2].tokens).toEqual([]);
    expect(tr.wordCount).toBe(6);
  });
  it('finds the word under the playhead', () => {
    expect(wordAt(tr.words, 1.5)).toBe('w:a:1');
    expect(wordAt(tr.words, 4)).toBeNull();
    expect(wordAt(tr.words, 6.5)).toBe('w:b:2');
  });
  it('turns a selection into the range to cut', () => {
    const i = (key: string) => tr.tokens.findIndex((t) => t.key === key);
    expect(cutForSelection(tr.tokens, i('w:a:1'), i('w:a:1'))).toEqual({ range: { start: 1.4, end: 1.7 }, kind: 'words', words: 1 });
    // A pause on its own keeps its breath.
    expect(cutForSelection(tr.tokens, i('p:b:0'), i('p:b:0'))).toEqual({ range: { start: 3.15, end: 4.85 }, kind: 'pause', words: 0 });
    // Words and a pause, selected backwards.
    expect(cutForSelection(tr.tokens, i('w:b:1'), i('p:b:0'))).toEqual({ range: { start: 3.15, end: 6 }, kind: 'mixed', words: 2 });
  });
  it('searches whole words, case and punctuation aside, with a prefix on the last one', () => {
    const at = (q: string) => searchTranscript(tr.tokens, q).map((i) => (tr.tokens[i] as { text: string }).text);
    expect(at('UM')).toEqual(['um,']);
    expect(at('never sk')).toEqual(['Never']);
    expect(at('zzz')).toEqual([]);
    expect(at('  ')).toEqual([]);
  });
  it('formats clock times', () => {
    expect(clock(83.25)).toBe('1:23.3');
    expect(clock(4)).toBe('0:04.0');
  });
});
