/**
 * File names for recordings (MM203). Built from the mode and the local date and time only;
 * the analytics never see them (they send the extension at most).
 */
import type { RecorderContainer, RecorderMode } from './types';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** `Screen recording 2026-12-10 14.05.33.webm` (the words come from the page's language). */
export function recordingFileName(label: string, container: RecorderContainer, audioOnly: boolean, at: Date): string {
  const stamp = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}.${pad(at.getMinutes())}.${pad(at.getSeconds())}`;
  const ext = container === 'mp4' ? (audioOnly ? 'm4a' : 'mp4') : 'webm';
  // Keep it safe on every OS: no path separators or reserved characters from a translation.
  const safe = label.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Recording';
  return `${safe} ${stamp}.${ext}`;
}

/** The i18n key of the file-name label per mode. */
export function fileLabelKey(mode: RecorderMode): string {
  return `recorder.fileName.${mode}`;
}
