/**
 * One recording, start to file (MM203). Framework-free so the tests drive it with fake
 * media: `startRecording` asks for the sources, runs MediaRecorder with a 1 s timeslice,
 * journals every slice, stops itself at the time limit or when the browser's own "Stop
 * sharing" ends the source, and hands back a finished, finalized `Recording` exactly once
 * through `onFinished`.
 *
 * Nothing here talks to a server.
 */
import { acquire, containerOf, pickRecorderMime, type Capture, type CaptureEnv } from './capture';
import { finalizeRecording, finalMime, type FinalizeDeps } from './finalize';
import { RecordingJournal } from './journal';
import { AUDIO_BITS_PER_SECOND, TIMESLICE_MS, VIDEO_BITS_PER_SECOND, limitFor } from './limits';
import { recordingFileName } from './naming';
import type { Recording, RecorderMode, RecorderOptions, RecorderStoppedBy } from './types';

type MediaRecorderCtor = {
  new (stream: MediaStream, options?: MediaRecorderOptions): MediaRecorder;
  isTypeSupported?: (type: string) => boolean;
};

export interface SessionEnv extends CaptureEnv {
  MediaRecorder: MediaRecorderCtor;
  now?: () => number;
  /** Keep a crash journal in IndexedDB (default true). */
  journal?: boolean;
  finalize?: FinalizeDeps;
}

export interface SessionCallbacks {
  /** Every 250 ms while recording. */
  onTick?: (elapsedMs: number) => void;
  /** The recorder stopped (any reason) and the file is being prepared. */
  onStopping?: (by: RecorderStoppedBy) => void;
  /** Exactly once: the finished recording, or null when nothing was recorded. */
  onFinished: (recording: Recording | null) => void;
}

export interface ActiveRecording {
  capture: Capture;
  mime: string;
  startedAt: number;
  /** Ask the recording to stop (the visitor pressed Stop). */
  stop: (by?: RecorderStoppedBy) => void;
  /** Stop and throw everything away (no onFinished with a file). */
  cancel: () => void;
}

/**
 * Ask for the sources and start recording. Rejects with a `CaptureError` when a permission
 * is refused (nothing is running then). Call it from the Record click.
 */
export async function startRecording(
  mode: RecorderMode,
  options: RecorderOptions,
  fileLabel: string,
  env: SessionEnv,
  cb: SessionCallbacks,
): Promise<ActiveRecording> {
  const now = env.now ?? Date.now;
  const capture = await acquire(mode, options, env);
  const mime = pickRecorderMime(mode, env.MediaRecorder.isTypeSupported?.bind(env.MediaRecorder));
  const bitrate = mode === 'audio' ? { audioBitsPerSecond: AUDIO_BITS_PER_SECOND } : { videoBitsPerSecond: VIDEO_BITS_PER_SECOND, audioBitsPerSecond: AUDIO_BITS_PER_SECOND };
  let rec: MediaRecorder;
  try {
    rec = new env.MediaRecorder(capture.stream, mime ? { mimeType: mime, ...bitrate } : bitrate);
  } catch {
    try {
      rec = new env.MediaRecorder(capture.stream);
    } catch (err) {
      capture.stop();
      throw err;
    }
  }

  const journal = env.journal === false ? null : await RecordingJournal.begin(mode, rec.mimeType || mime, now).catch(() => null);
  const chunks: Blob[] = [];
  let stoppedBy: RecorderStoppedBy = 'user';
  let finished = false;
  let cancelled = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  const startedAt = now();

  const finish = async () => {
    if (finished) return;
    finished = true;
    if (timer) clearInterval(timer);
    capture.stop();
    if (cancelled) {
      await journal?.discard();
      cb.onFinished(null);
      return;
    }
    cb.onStopping?.(stoppedBy);
    const wallSec = (now() - startedAt) / 1000;
    const recordedMime = rec.mimeType || mime;
    const container = containerOf(recordedMime);
    const audioOnly = mode === 'audio';
    const raw = new Blob(chunks, { type: recordedMime || finalMime(container, audioOnly) });
    chunks.length = 0;
    if (raw.size === 0) {
      await journal?.discard();
      cb.onFinished(null);
      return;
    }
    await journal?.flush();
    const done = await finalizeRecording(raw, { audioOnly }, env.finalize);
    const file = new File([done.blob], recordingFileName(fileLabel, done.container, audioOnly, new Date(startedAt)), { type: done.blob.type });
    await journal?.discard();
    cb.onFinished({
      file,
      mode,
      container: done.container,
      durationSec: done.durationSec ?? wallSec,
      finalize: done.finalize,
      stoppedBy,
      audio: capture.audio,
    });
  };

  const requestStop = (by: RecorderStoppedBy) => {
    if (finished || rec.state === 'inactive') return;
    stoppedBy = by;
    try {
      rec.stop();
    } catch {
      void finish();
    }
  };

  rec.ondataavailable = (e: BlobEvent) => {
    if (!e.data || e.data.size === 0) return;
    chunks.push(e.data);
    void journal?.append(e.data);
  };
  rec.onstop = () => void finish();
  rec.onerror = () => {
    stoppedBy = 'error';
    if (rec.state === 'inactive') void finish();
    else requestStop('error');
  };
  // The browser's own "Stop sharing" bar, or the camera / microphone going away.
  const ended = () => requestStop('source_ended');
  capture.videoTrack?.addEventListener?.('ended', ended);
  if (!capture.videoTrack) capture.micTrack?.addEventListener?.('ended', ended);

  rec.start(TIMESLICE_MS);
  const limit = limitFor(mode);
  timer = setInterval(() => {
    const elapsed = now() - startedAt;
    cb.onTick?.(elapsed);
    if (elapsed >= limit) requestStop('limit');
  }, 250);

  return {
    capture,
    mime: rec.mimeType || mime,
    startedAt,
    stop: (by = 'user') => requestStop(by),
    cancel: () => {
      cancelled = true;
      if (rec.state === 'inactive') void finish();
      else requestStop('user');
    },
  };
}

/**
 * Turn a journal left by a closed page into a finished recording (decision 5). The slices
 * were the start of a live file, so the remux gives it a length and seek points.
 */
export async function recoverRecording(
  blob: Blob,
  mode: RecorderMode,
  approxSec: number,
  fileLabel: string,
  startedAt: number,
  deps?: FinalizeDeps,
): Promise<Recording> {
  const audioOnly = mode === 'audio';
  const done = await finalizeRecording(blob, { audioOnly }, deps);
  return {
    file: new File([done.blob], recordingFileName(fileLabel, done.container, audioOnly, new Date(startedAt)), { type: done.blob.type }),
    mode,
    container: done.container,
    durationSec: done.durationSec ?? approxSec,
    finalize: done.finalize,
    stoppedBy: 'recovered',
    audio: 'none',
  };
}
