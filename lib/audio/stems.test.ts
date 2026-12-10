import { describe, expect, it } from 'vitest';

import {
  DEFAULT_STEM_COUNT,
  STEM_NAMES,
  effectiveStemCount,
  isStemArchive,
  modeForOperation,
  offeredStemCounts,
  operationForMode,
  sortStemEntries,
  stemOfEntry,
  stemsZipName,
} from './stems';

describe('MM201 stems vocabulary', () => {
  it('each mode runs one operation, and the page operation opens its mode', () => {
    expect(operationForMode('remove')).toBe('remove_vocals');
    expect(operationForMode('isolate')).toBe('isolate_vocals');
    expect(operationForMode('split')).toBe('split_stems');
    expect(modeForOperation('remove_vocals')).toBe('remove');
    expect(modeForOperation('isolate_vocals')).toBe('isolate');
    expect(modeForOperation('split_stems')).toBe('split');
    expect(modeForOperation(undefined)).toBe('remove');
  });

  it('the counts name the same stems as the API, vocals first and other last', () => {
    expect(STEM_NAMES[2]).toEqual(['vocals', 'instrumental']);
    expect(STEM_NAMES[4]).toEqual(['vocals', 'drums', 'bass', 'other']);
    expect(STEM_NAMES[6]).toEqual(['vocals', 'drums', 'bass', 'guitar', 'piano', 'other']);
  });

  it('6 is offered only while the server has it on; a linked 6 falls back to 4 while it is off', () => {
    expect(offeredStemCounts(false)).toEqual([2, 4]);
    expect(offeredStemCounts(true)).toEqual([2, 4, 6]);
    expect(effectiveStemCount(6, false)).toBe(4);
    expect(effectiveStemCount(6, true)).toBe(6);
    expect(effectiveStemCount(2, false)).toBe(2);
    expect(effectiveStemCount(3, true)).toBe(DEFAULT_STEM_COUNT);
    expect(effectiveStemCount('4', true)).toBe(DEFAULT_STEM_COUNT);
    expect(effectiveStemCount(undefined, true)).toBe(4);
  });

  it('the result is named after the song, like the API', () => {
    expect(stemsZipName('My Song.mp3')).toBe('My Song_stems.zip');
    expect(stemsZipName('track.v2.flac')).toBe('track.v2_stems.zip');
    expect(stemsZipName('noext')).toBe('noext_stems.zip');
    expect(stemsZipName('.mp3')).toBe('.mp3_stems.zip');
  });
});

describe('MM201 stem archives', () => {
  const audio = (path: string) => ({ path, isDir: false, kind: 'audio' });

  it('reads the stem from an entry name; instrumental is never read as something shorter', () => {
    expect(stemOfEntry('My Song_drums.mp3')).toBe('drums');
    expect(stemOfEntry('dir/My Song_instrumental.flac')).toBe('instrumental');
    expect(stemOfEntry('My_Song_other.WAV')).toBe('other');
    expect(stemOfEntry('vocals.wav')).toBe('vocals');
    expect(stemOfEntry('My Song_drumsolo.mp3')).toBeNull();
    expect(stemOfEntry('readme.txt')).toBeNull();
  });

  it('an archive is a stem split only when every file is audio named after a stem', () => {
    expect(isStemArchive([audio('a_vocals.mp3'), audio('a_instrumental.mp3')])).toBe(true);
    expect(isStemArchive([{ path: 'a/', isDir: true, kind: 'other' }, audio('a/a_vocals.mp3'), audio('a/a_bass.mp3')])).toBe(true);
    expect(isStemArchive([audio('a_vocals.mp3')])).toBe(false);
    expect(isStemArchive([audio('a_vocals.mp3'), audio('a_cover.mp3')])).toBe(false);
    expect(isStemArchive([audio('a_vocals.mp3'), { path: 'a_bass.png', isDir: false, kind: 'image' }])).toBe(false);
  });

  it('sorts into the API order', () => {
    const sorted = sortStemEntries([
      audio('s_other.mp3'), audio('s_piano.mp3'), audio('s_bass.mp3'),
      audio('s_vocals.mp3'), audio('s_guitar.mp3'), audio('s_drums.mp3'),
    ]).map((e) => stemOfEntry(e.path));
    expect(sorted).toEqual(['vocals', 'drums', 'bass', 'guitar', 'piano', 'other']);
  });
});
