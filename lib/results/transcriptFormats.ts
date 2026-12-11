import type { TranscribeResult } from '@/lib/useTranscribeResult';
import { hasSpeakers, speakerTxt, srtCueTexts, vttCueText } from '@/lib/transcribeSpeakers';
import { formatCaptions, type Cue } from './captions';

export type TranscriptFormat = 'vtt' | 'srt' | 'txt' | 'json';

type RenderableTranscript = Pick<TranscribeResult, 'language' | 'durationSeconds' | 'segments' | 'transcriptText'>;

/** A transcript cue; `speaker` is set when the job ran with "Label speakers" (MM200). */
export interface TranscriptCue extends Cue {
  speaker?: string;
}

/** Segments (seconds) as cues (ms). Without segments the whole text is one cue. */
export function transcriptCues(result: RenderableTranscript): TranscriptCue[] {
  if (result.segments && result.segments.length > 0) {
    return result.segments.map((s, i) => ({
      index: i + 1,
      startMs: Math.round(s.start * 1000),
      endMs: Math.round(s.end * 1000),
      text: s.text.trim(),
      ...(s.speaker ? { speaker: s.speaker } : {}),
    }));
  }
  const text = (result.transcriptText ?? '').trim();
  if (!text) return [];
  return [{ index: 1, startMs: 0, endMs: Math.round((result.durationSeconds ?? 0) * 1000), text }];
}

/**
 * Builds the vtt/srt/txt/json body client-side from the `/transcript/:id` payload. With speaker
 * labels it writes them the way the API's own files do (lib/transcribeSpeakers.ts).
 */
export function renderTranscript(result: RenderableTranscript, format: TranscriptFormat): string {
  switch (format) {
    case 'vtt': {
      const cues = transcriptCues(result);
      return formatCaptions(cues.map((c) => ({ ...c, text: vttCueText(c.text, c.speaker) })), 'vtt');
    }
    case 'srt': {
      const cues = transcriptCues(result);
      const texts = srtCueTexts(cues);
      return formatCaptions(cues.map((c, i) => ({ ...c, text: texts[i] })), 'srt');
    }
    case 'txt':
      if (result.segments && result.segments.length > 0) {
        if (hasSpeakers(result.segments)) return speakerTxt(result.segments);
        return result.segments.map((s) => s.text.trim()).join('\n');
      }
      return result.transcriptText ?? '';
    case 'json':
      return JSON.stringify(
        { language: result.language, durationSeconds: result.durationSeconds, segments: result.segments ?? [] },
        null,
        2,
      );
  }
}
