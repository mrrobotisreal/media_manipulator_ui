/**
 * MM200: speaker labels in transcription. The bounds of "Number of speakers" (the API's own:
 * automatic, or 2 to 8) and the one rule every transcript format shares with the API's writers
 * (media_manipulator_api/internal/services/transcribe.go): speakers are named "Speaker 1",
 * "Speaker 2"... in English in every file, in the order they first speak.
 *
 * - VTT names the speaker on every cue with a WebVTT voice span: `<v Speaker 1>Hello`.
 * - SRT and TXT write "Speaker 1: " where the speaker changes; TXT starts a paragraph there.
 * - JSON carries `speaker` on each segment (and on each word when word timings were asked for).
 *
 * No React, no DOM; shared by the form, the Medi option schema and the result viewer.
 */

export const MIN_SPEAKER_COUNT = 2;
export const MAX_SPEAKER_COUNT = 8;

interface SpeakerSegment {
  start: number;
  text: string;
  speaker?: string;
}

/** True when at least one segment names a speaker (the job ran with "Label speakers"). */
export function hasSpeakers(segments: readonly { speaker?: string }[] | undefined): boolean {
  return !!segments?.some((s) => typeof s.speaker === 'string' && s.speaker.trim() !== '');
}

/** The cue text of a VTT file: the voice span, then the words. */
export function vttCueText(text: string, speaker: string | undefined): string {
  return speaker ? `<v ${speaker}>${text}` : text;
}

/**
 * Cue texts for SRT: "Speaker N: " on the first cue of each change of speaker, nothing on the
 * cues that follow by the same speaker (the API's buildSRT).
 */
export function srtCueTexts(segments: readonly { text: string; speaker?: string }[]): string[] {
  let last = '';
  return segments.map((s) => {
    const text = s.text.trim();
    if (s.speaker && s.speaker !== last) {
      last = s.speaker;
      return `${s.speaker}: ${text}`;
    }
    return text;
  });
}

/**
 * The TXT body with speakers: one paragraph per turn, "Speaker N: " at its start, a blank line
 * between turns (the API's buildSpeakerTXT). Empty segments are skipped.
 */
export function speakerTxt(segments: readonly SpeakerSegment[]): string {
  const sorted = [...segments].sort((a, b) => a.start - b.start);
  const turns: string[] = [];
  let current = '';
  let last: string | undefined;
  for (const seg of sorted) {
    const text = seg.text.trim();
    if (!text) continue;
    const speaker = seg.speaker ?? '';
    if (current === '' || speaker !== last) {
      if (current) turns.push(current);
      current = speaker ? `${speaker}: ${text}` : text;
      last = speaker;
    } else {
      current += ` ${text}`;
    }
  }
  if (current) turns.push(current);
  return turns.join('\n\n');
}
