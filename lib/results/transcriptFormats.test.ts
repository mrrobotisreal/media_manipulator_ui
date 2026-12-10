import { describe, expect, it } from 'vitest';
import { parseCaptions } from './captions';
import { renderTranscript, transcriptCues } from './transcriptFormats';

const result = {
  language: 'ru',
  durationSeconds: 9.5,
  transcriptText: 'ignored when segments exist',
  segments: [
    { id: 0, start: 0.12, end: 2.4, text: ' Привет, мир ' },
    { id: 1, start: 2.4, end: 5.0005, text: 'Second line — “quoted” 日本語' },
    { id: 2, start: 3725.5, end: 3726.25, text: 'Late' },
  ],
};

describe('renderTranscript', () => {
  it('srt', () => {
    expect(renderTranscript(result, 'srt').startsWith('1\n00:00:00,120 --> 00:00:02,400\nПривет, мир\n')).toBe(true);
  });
  it('vtt', () => {
    const out = renderTranscript(result, 'vtt');
    expect(out.startsWith('WEBVTT\n\n00:00:00.120 --> 00:00:02.400\n')).toBe(true);
    expect(out).toContain('01:02:05.500 --> 01:02:06.250');
  });
  it('txt is one segment per line, no timestamps', () => {
    expect(renderTranscript(result, 'txt')).toBe('Привет, мир\nSecond line — “quoted” 日本語\nLate');
  });
  it('json is pretty-printed', () => {
    const out = renderTranscript(result, 'json');
    expect(out).toContain('\n  "language": "ru"');
    expect(JSON.parse(out)).toEqual({ language: 'ru', durationSeconds: 9.5, segments: result.segments });
  });
  it('falls back to transcriptText without segments', () => {
    const bare = { transcriptText: 'Just text', durationSeconds: 3 };
    expect(renderTranscript(bare, 'txt')).toBe('Just text');
    expect(renderTranscript(bare, 'srt')).toContain('00:00:00,000 --> 00:00:03,000\nJust text');
    expect(JSON.parse(renderTranscript(bare, 'json')).segments).toEqual([]);
    expect(renderTranscript({}, 'vtt')).toBe('WEBVTT\n\n');
  });
  it('round trip: srt and vtt parse back to the segments within 1 ms', () => {
    for (const format of ['srt', 'vtt'] as const) {
      const parsed = parseCaptions(renderTranscript(result, format), format);
      expect(parsed.warnings).toEqual([]);
      expect(parsed.cues).toHaveLength(result.segments.length);
      parsed.cues.forEach((cue, i) => {
        expect(Math.abs(cue.startMs - result.segments[i].start * 1000)).toBeLessThanOrEqual(1);
        expect(Math.abs(cue.endMs - result.segments[i].end * 1000)).toBeLessThanOrEqual(1);
        expect(cue.text).toBe(result.segments[i].text.trim());
      });
    }
  });
  it('transcriptCues is empty with no data', () => {
    expect(transcriptCues({})).toEqual([]);
  });
});

describe('MM200: speaker labels in every format, as the API writes them', () => {
  const labelled = {
    language: 'en',
    durationSeconds: 12,
    segments: [
      { id: 0, start: 0, end: 2, text: ' Hello there. ', speaker: 'Speaker 1' },
      { id: 1, start: 2, end: 4, text: 'How are you?', speaker: 'Speaker 1' },
      { id: 2, start: 4, end: 6, text: 'Fine, thanks.', speaker: 'Speaker 2' },
      { id: 3, start: 6, end: 8, text: 'Good.', speaker: 'Speaker 1' },
    ],
  };

  it('vtt names the speaker on every cue with a voice span', () => {
    const out = renderTranscript(labelled, 'vtt');
    expect(out).toContain('00:00:00.000 --> 00:00:02.000\n<v Speaker 1>Hello there.\n');
    expect(out).toContain('<v Speaker 1>How are you?');
    expect(out).toContain('<v Speaker 2>Fine, thanks.');
    // A WebVTT reader keeps the voice span (MM03 parser keeps cue tags verbatim).
    expect(parseCaptions(out, 'vtt').cues[2].text).toBe('<v Speaker 2>Fine, thanks.');
  });

  it('srt writes "Speaker N: " only where the speaker changes', () => {
    const cues = parseCaptions(renderTranscript(labelled, 'srt'), 'srt').cues.map((c) => c.text);
    expect(cues).toEqual(['Speaker 1: Hello there.', 'How are you?', 'Speaker 2: Fine, thanks.', 'Speaker 1: Good.']);
  });

  it('txt is one paragraph per turn, each starting with its speaker', () => {
    expect(renderTranscript(labelled, 'txt')).toBe('Speaker 1: Hello there. How are you?\n\nSpeaker 2: Fine, thanks.\n\nSpeaker 1: Good.');
  });

  it('json keeps speaker on each segment and on each word', () => {
    const withWords = {
      ...labelled,
      segments: [{ ...labelled.segments[0], words: [{ word: ' Hello', start: 0, end: 0.5, probability: 0.9, speaker: 'Speaker 1' }] }],
    };
    const parsed = JSON.parse(renderTranscript(withWords, 'json'));
    expect(parsed.segments[0].speaker).toBe('Speaker 1');
    expect(parsed.segments[0].words[0]).toMatchObject({ word: ' Hello', speaker: 'Speaker 1' });
  });

  it('transcriptCues carries the speaker; a transcript without labels is unchanged', () => {
    expect(transcriptCues(labelled)[2]).toMatchObject({ text: 'Fine, thanks.', speaker: 'Speaker 2' });
    expect(transcriptCues(result)[0]).not.toHaveProperty('speaker');
    expect(renderTranscript(result, 'srt')).not.toContain('Speaker');
  });
});
