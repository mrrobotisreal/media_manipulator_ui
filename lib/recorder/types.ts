/** Shared recorder vocabulary (MM203). */
import type {
  RecorderAudioProp,
  RecorderFinalizeProp,
  RecorderStoppedByProp,
  RecorderSurfaceProp,
} from '@/lib/analytics/events';

/** `?mode=` on /tools/recorder, and the analytics `mode`. */
export type RecorderMode = 'screen' | 'camera' | 'audio';
export const RECORDER_MODES: readonly RecorderMode[] = ['screen', 'camera', 'audio'];

export function isRecorderMode(v: unknown): v is RecorderMode {
  return v === 'screen' || v === 'camera' || v === 'audio';
}

export type RecorderSurface = RecorderSurfaceProp;
export type RecorderAudio = RecorderAudioProp;
export type RecorderStoppedBy = RecorderStoppedByProp;
export type RecorderFinalize = RecorderFinalizeProp;
export type RecorderContainer = 'webm' | 'mp4';

/**
 * Why a recording could not start. `denied`: the visitor (or the browser's saved choice)
 * refused; `os_blocked`: the operating system refused (macOS screen recording); `host_blocked`:
 * the page is framed by a site that did not allow it; `not_found`: no camera or microphone;
 * `busy`: the device is in use or failed; `unsupported`: this browser cannot record;
 * `failed`: anything else.
 */
export type RecorderFailure = 'denied' | 'os_blocked' | 'host_blocked' | 'not_found' | 'busy' | 'unsupported' | 'failed';

/** The source a refusal was about, so the help names the right permission. */
export type RecorderPermission = 'screen' | 'camera' | 'microphone';

export interface RecorderOptions {
  /** Screen and camera: record the microphone too. */
  microphone: boolean;
  /** Screen: ask for the shared tab's or system's sound (Chromium browsers only). */
  systemAudio: boolean;
}

/** A finished recording, ready in the browser. */
export interface Recording {
  file: File;
  mode: RecorderMode;
  container: RecorderContainer;
  /** Seconds, from the file when it could be read, else the wall clock. */
  durationSec: number;
  finalize: RecorderFinalize;
  stoppedBy: RecorderStoppedBy;
  audio: RecorderAudio;
}
