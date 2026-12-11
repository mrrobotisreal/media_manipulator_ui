/**
 * Asking the browser for the recorder's sources (MM203 decisions 3 and 9).
 *
 * Framework-free and injectable (`CaptureEnv`) so the tests run with fake media. The only
 * rule the caller must keep: call `acquire` straight from the Record button's click
 * handler, because `getDisplayMedia` needs the click's transient activation and is
 * therefore asked first, before anything is awaited.
 *
 *   screen  getDisplayMedia({video, audio: tab/system sound where offered}) then, if asked,
 *           getUserMedia({audio}) for the microphone; two sound sources are mixed into one
 *           track (MediaRecorder records one audio track in every browser).
 *   camera  getUserMedia({video, audio: microphone if asked})
 *   audio   getUserMedia({audio})
 *
 * Nothing is asked before Record is pressed, and every track is stopped when the recording
 * ends or fails.
 */
import type { RecorderAudio, RecorderFailure, RecorderMode, RecorderOptions, RecorderPermission } from './types';

export interface CaptureEnv {
  mediaDevices: Pick<MediaDevices, 'getUserMedia'> & { getDisplayMedia?: MediaDevices['getDisplayMedia'] };
  /** Builds the mixer when two sound sources must become one track. */
  createAudioContext?: () => AudioContext;
  /** True inside an iframe (the CreaTV embed), where a refusal is the host's. */
  embedded?: boolean;
}

export interface Capture {
  /** What MediaRecorder records: at most one video and one audio track. */
  stream: MediaStream;
  /** The sound actually captured. */
  audio: RecorderAudio;
  /** The source the visitor can end from the browser's own UI (shared screen, camera). */
  videoTrack: MediaStreamTrack | null;
  /** The microphone track, for the level meter. */
  micTrack: MediaStreamTrack | null;
  /** Stops every track and closes the mixer. Idempotent. */
  stop: () => void;
}

export class CaptureError extends Error {
  constructor(
    readonly failure: RecorderFailure,
    readonly permission: RecorderPermission,
  ) {
    super(`recorder capture failed: ${failure} (${permission})`);
    this.name = 'CaptureError';
  }
}

/** True when this browser can record at all. */
export function canRecord(env: { mediaDevices?: unknown; MediaRecorder?: unknown }): boolean {
  return !!env.mediaDevices && typeof (env.mediaDevices as MediaDevices).getUserMedia === 'function' && typeof env.MediaRecorder === 'function';
}

/** True when the browser offers screen capture to pages (not phones' Chrome and Firefox). */
export function canCaptureScreen(env: { mediaDevices?: unknown }): boolean {
  return !!env.mediaDevices && typeof (env.mediaDevices as MediaDevices).getDisplayMedia === 'function';
}

/**
 * True when the browser can capture a tab's or the system's sound with the screen. Only
 * Chromium browsers do (MDN browser-compat-data, read 2026-12-10: Chrome 74+, not Firefox or
 * Safari); `CaptureController` (Chrome 109+, Chromium only) is the feature that tells them apart.
 */
export function canCaptureSystemAudio(win: { CaptureController?: unknown } | undefined): boolean {
  return !!win && typeof win.CaptureController === 'function';
}

/** Which modes this browser can offer, in page order. */
export function availableModes(env: { mediaDevices?: unknown; MediaRecorder?: unknown }): RecorderMode[] {
  if (!canRecord(env)) return [];
  return canCaptureScreen(env) ? ['screen', 'camera', 'audio'] : ['camera', 'audio'];
}

/** Map a getUserMedia / getDisplayMedia rejection onto what the help can explain. */
export function classifyCaptureError(err: unknown, embedded: boolean): RecorderFailure {
  const name = (err as { name?: string } | null)?.name ?? '';
  const message = String((err as { message?: string } | null)?.message ?? '');
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    if (embedded) return 'host_blocked';
    // Chrome on macOS without the system's Screen Recording permission rejects with
    // NotAllowedError "Permission denied by system".
    if (/by system/i.test(message)) return 'os_blocked';
    return 'denied';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'not_found';
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'busy';
  if (name === 'TypeError' || name === 'NotSupportedError') return 'unsupported';
  return 'failed';
}

const SCREEN_VIDEO: MediaTrackConstraints = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } };
const CAMERA_VIDEO: MediaTrackConstraints = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
const MIC_AUDIO: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true };

/** The getDisplayMedia options for screen mode. */
export function displayMediaOptions(systemAudio: boolean): DisplayMediaStreamOptions & Record<string, unknown> {
  // suppressLocalAudioPlayback is a Chromium audio constraint missing from TypeScript's DOM types.
  const audio = systemAudio ? ({ suppressLocalAudioPlayback: false } as MediaTrackConstraints) : false;
  return {
    video: SCREEN_VIDEO,
    audio,
    // Hints for Chromium; other browsers ignore them.
    systemAudio: systemAudio ? 'include' : 'exclude',
    selfBrowserSurface: 'exclude',
    surfaceSwitching: 'include',
  };
}

function stopAll(tracks: MediaStreamTrack[]) {
  for (const t of tracks) {
    try {
      t.stop();
    } catch {
      // already stopped
    }
  }
}

/**
 * Ask for the sources of `mode`. Rejects with a `CaptureError` naming what was refused; on
 * any failure every track already granted is stopped first.
 */
export async function acquire(mode: RecorderMode, options: RecorderOptions, env: CaptureEnv): Promise<Capture> {
  const embedded = !!env.embedded;
  const granted: MediaStreamTrack[] = [];
  const fail = (err: unknown, permission: RecorderPermission): never => {
    stopAll(granted);
    throw new CaptureError(classifyCaptureError(err, embedded), permission);
  };

  let video: MediaStreamTrack | null = null;
  let system: MediaStreamTrack | null = null;
  let mic: MediaStreamTrack | null = null;

  if (mode === 'screen') {
    const getDisplayMedia = env.mediaDevices.getDisplayMedia?.bind(env.mediaDevices);
    if (!getDisplayMedia) throw new CaptureError('unsupported', 'screen');
    let display: MediaStream;
    try {
      // First, before any await: the click's transient activation is still valid.
      display = await getDisplayMedia(displayMediaOptions(options.systemAudio));
    } catch (err) {
      return fail(err, 'screen');
    }
    granted.push(...display.getTracks());
    video = display.getVideoTracks()[0] ?? null;
    system = options.systemAudio ? (display.getAudioTracks()[0] ?? null) : null;
    if (!video) return fail({ name: 'NotFoundError' }, 'screen');
    if (options.microphone) {
      try {
        const m = await env.mediaDevices.getUserMedia({ audio: MIC_AUDIO });
        granted.push(...m.getTracks());
        mic = m.getAudioTracks()[0] ?? null;
      } catch (err) {
        return fail(err, 'microphone');
      }
    }
  } else if (mode === 'camera') {
    try {
      const c = await env.mediaDevices.getUserMedia({ video: CAMERA_VIDEO, audio: options.microphone ? MIC_AUDIO : false });
      granted.push(...c.getTracks());
      video = c.getVideoTracks()[0] ?? null;
      mic = c.getAudioTracks()[0] ?? null;
    } catch (err) {
      return fail(err, 'camera');
    }
    if (!video) return fail({ name: 'NotFoundError' }, 'camera');
  } else {
    try {
      const a = await env.mediaDevices.getUserMedia({ audio: MIC_AUDIO });
      granted.push(...a.getTracks());
      mic = a.getAudioTracks()[0] ?? null;
    } catch (err) {
      return fail(err, 'microphone');
    }
    if (!mic) return fail({ name: 'NotFoundError' }, 'microphone');
  }

  let ctx: AudioContext | null = null;
  let audioTrack: MediaStreamTrack | null = mic ?? system;
  if (mic && system && env.createAudioContext) {
    try {
      ctx = env.createAudioContext();
      const dest = ctx.createMediaStreamDestination();
      ctx.createMediaStreamSource(new MediaStream([system])).connect(dest);
      ctx.createMediaStreamSource(new MediaStream([mic])).connect(dest);
      audioTrack = dest.stream.getAudioTracks()[0] ?? mic;
    } catch {
      // No mixer: keep the microphone (the visitor's voice matters more than the tab's sound).
      audioTrack = mic;
      system = null;
    }
  } else if (mic && system) {
    system = null;
  }

  const tracks = [video, audioTrack].filter((t): t is MediaStreamTrack => !!t);
  const stream = new MediaStream(tracks);
  const audio: RecorderAudio = mic && system ? 'mic_system' : mic ? 'mic' : system ? 'system' : 'none';
  let stopped = false;
  return {
    stream,
    audio,
    videoTrack: video,
    micTrack: mic,
    stop: () => {
      if (stopped) return;
      stopped = true;
      stopAll([...granted, ...tracks]);
      void ctx?.close().catch(() => undefined);
    },
  };
}

/** Preferred first. Chromium, Firefox and Safari 18.4+ record WebM; older Safari records MP4. */
export const VIDEO_MIME_CANDIDATES = [
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9,opus',
  'video/webm',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4',
] as const;

export const AUDIO_MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'] as const;

/** First candidate the browser can record for this mode, or '' to let it choose. */
export function pickRecorderMime(mode: RecorderMode, isTypeSupported: ((t: string) => boolean) | undefined): string {
  if (!isTypeSupported) return '';
  for (const mime of mode === 'audio' ? AUDIO_MIME_CANDIDATES : VIDEO_MIME_CANDIDATES) {
    try {
      if (isTypeSupported(mime)) return mime;
    } catch {
      // keep looking
    }
  }
  return '';
}

/** `webm` or `mp4` from a recorder MIME type (anything not MP4 is treated as WebM). */
export function containerOf(mime: string): 'webm' | 'mp4' {
  return /mp4|quicktime|aac/i.test(mime) ? 'mp4' : 'webm';
}
