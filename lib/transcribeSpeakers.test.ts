import { describe, expect, it } from 'vitest';

import { hasSpeakers, MAX_SPEAKER_COUNT, MIN_SPEAKER_COUNT, speakerTxt, srtCueTexts, vttCueText } from './transcribeSpeakers';

describe('transcribeSpeakers (MM200)', () => {
  it('the speaker count bounds are the API\'s (automatic, or 2 to 8)', () => {
    expect([MIN_SPEAKER_COUNT, MAX_SPEAKER_COUNT]).toEqual([2, 8]);
  });

  it('hasSpeakers is true only when a segment names one', () => {
    expect(hasSpeakers(undefined)).toBe(false);
    expect(hasSpeakers([{}, { speaker: '' }])).toBe(false);
    expect(hasSpeakers([{}, { speaker: 'Speaker 1' }])).toBe(true);
  });

  it('vtt cue text uses a voice span, plain text without a speaker', () => {
    expect(vttCueText('Hi', 'Speaker 3')).toBe('<v Speaker 3>Hi');
    expect(vttCueText('Hi', undefined)).toBe('Hi');
  });

  it('srt prefixes at each change of speaker only; unlabelled lines are left alone', () => {
    expect(srtCueTexts([{ text: 'a', speaker: 'Speaker 1' }, { text: 'b', speaker: 'Speaker 1' }, { text: 'c' }, { text: 'd', speaker: 'Speaker 1' }])).toEqual([
      'Speaker 1: a',
      'b',
      'c',
      'd',
    ]);
  });

  it('txt sorts by start, skips empty lines and joins a turn into one paragraph', () => {
    expect(
      speakerTxt([
        { start: 3, text: 'three', speaker: 'Speaker 2' },
        { start: 1, text: 'one', speaker: 'Speaker 1' },
        { start: 2, text: '  ', speaker: 'Speaker 2' },
        { start: 2.5, text: 'two', speaker: 'Speaker 1' },
      ]),
    ).toBe('Speaker 1: one two\n\nSpeaker 2: three');
  });
});
