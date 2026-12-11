'use client';

/**
 * React state around one recording (MM203): the tool page and Darkroom's "Record" both use it.
 * It owns the phase, the clock and the refusal; `lib/recorder/session.ts` owns the media.
 * Nothing here talks to a server: the two recorder events are the only thing sent.
 */
import * as React from 'react';

import { analytics, EVENTS } from '@/lib/analytics';
import { completedProps, recorderToolSlug, startedProps } from '@/lib/recorder/analytics';
import { CaptureError, canCaptureSystemAudio } from '@/lib/recorder/capture';
import { startRecording, type ActiveRecording, type SessionEnv } from '@/lib/recorder/session';
import type { Recording, RecorderFailure, RecorderMode, RecorderOptions, RecorderPermission, RecorderSurface } from '@/lib/recorder/types';

export type RecorderPhase = 'idle' | 'starting' | 'recording' | 'finishing' | 'done' | 'refused';

export interface RecorderRefusal {
  failure: RecorderFailure;
  permission: RecorderPermission;
}

/** The browser's media, or null where it cannot record at all (server render, old browsers). */
export function browserSessionEnv(): SessionEnv | null {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return null;
  const mediaDevices = navigator.mediaDevices;
  const Recorder = (window as { MediaRecorder?: SessionEnv['MediaRecorder'] }).MediaRecorder;
  if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function' || typeof Recorder !== 'function') return null;
  let embedded = false;
  try {
    embedded = window.self !== window.top;
  } catch {
    embedded = true;
  }
  const Ctx = (window as { AudioContext?: typeof AudioContext }).AudioContext;
  return {
    mediaDevices,
    MediaRecorder: Recorder,
    embedded,
    createAudioContext: Ctx ? () => new Ctx() : undefined,
  };
}

/** True when the browser can record the shared tab's or the system's sound (Chromium). */
export function browserCanCaptureSystemAudio(): boolean {
  return typeof window !== 'undefined' && canCaptureSystemAudio(window as unknown as { CaptureController?: unknown });
}

export interface UseRecorderOptions {
  surface: RecorderSurface;
  /** The file-name label for a mode ("Screen recording"), already translated. */
  fileLabel: (mode: RecorderMode) => string;
  /** A finished recording (after `recorder_completed` was sent). */
  onRecorded?: (recording: Recording) => void;
  /** Test seam: the media environment (default: the browser's). */
  env?: () => SessionEnv | null;
}

export interface RecorderControls {
  phase: RecorderPhase;
  mode: RecorderMode | null;
  elapsedMs: number;
  recording: Recording | null;
  refusal: RecorderRefusal | null;
  /** The live stream while recording (for the preview). */
  stream: MediaStream | null;
  start: (mode: RecorderMode, options: RecorderOptions) => Promise<void>;
  stop: () => void;
  cancel: () => void;
  /** Back to idle (forgets the finished recording and any refusal). */
  reset: () => void;
  /** Show a recording that did not come from `start` (a recovered one). */
  adopt: (recording: Recording) => void;
}

export function useRecorder({ surface, fileLabel, onRecorded, env = browserSessionEnv }: UseRecorderOptions): RecorderControls {
  const [phase, setPhase] = React.useState<RecorderPhase>('idle');
  const [mode, setMode] = React.useState<RecorderMode | null>(null);
  const [elapsedMs, setElapsedMs] = React.useState(0);
  const [recording, setRecording] = React.useState<Recording | null>(null);
  const [refusal, setRefusal] = React.useState<RecorderRefusal | null>(null);
  const [stream, setStream] = React.useState<MediaStream | null>(null);
  const activeRef = React.useRef<ActiveRecording | null>(null);
  const mountedRef = React.useRef(true);
  const cbRef = React.useRef({ fileLabel, onRecorded });
  React.useEffect(() => {
    cbRef.current = { fileLabel, onRecorded };
  });

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeRef.current?.cancel();
      activeRef.current = null;
    };
  }, []);

  const track = React.useCallback(
    (name: typeof EVENTS.RECORDER_STARTED | typeof EVENTS.RECORDER_COMPLETED, props: Record<string, unknown>) => {
      analytics.track(name, props as never, {
        tool_slug: recorderToolSlug(surface),
        ...(surface === 'darkroom' ? { feature: 'studio' } : {}),
      });
    },
    [surface],
  );

  const start = React.useCallback(
    async (nextMode: RecorderMode, options: RecorderOptions) => {
      if (activeRef.current) return;
      setRefusal(null);
      setRecording(null);
      setElapsedMs(0);
      setMode(nextMode);
      const media = env();
      if (!media) {
        setRefusal({ failure: 'unsupported', permission: nextMode === 'screen' ? 'screen' : nextMode === 'camera' ? 'camera' : 'microphone' });
        setPhase('refused');
        return;
      }
      setPhase('starting');
      try {
        const active = await startRecording(nextMode, options, cbRef.current.fileLabel(nextMode), media, {
          onTick: (ms) => {
            if (mountedRef.current) setElapsedMs(ms);
          },
          onStopping: () => {
            if (mountedRef.current) {
              setPhase('finishing');
              setStream(null);
            }
          },
          onFinished: (done) => {
            activeRef.current = null;
            if (!mountedRef.current) return;
            setStream(null);
            if (!done) {
              setPhase('idle');
              setElapsedMs(0);
              return;
            }
            track(EVENTS.RECORDER_COMPLETED, completedProps(done, surface) as unknown as Record<string, unknown>);
            setRecording(done);
            setPhase('done');
            cbRef.current.onRecorded?.(done);
          },
        });
        if (!mountedRef.current) {
          active.cancel();
          return;
        }
        activeRef.current = active;
        setStream(active.capture.stream);
        setPhase('recording');
        track(EVENTS.RECORDER_STARTED, startedProps(nextMode, surface, active.capture.audio) as unknown as Record<string, unknown>);
      } catch (err) {
        if (!mountedRef.current) return;
        const r: RecorderRefusal =
          err instanceof CaptureError
            ? { failure: err.failure, permission: err.permission }
            : { failure: 'failed', permission: nextMode === 'screen' ? 'screen' : nextMode === 'camera' ? 'camera' : 'microphone' };
        setRefusal(r);
        setPhase('refused');
      }
    },
    [env, surface, track],
  );

  const stop = React.useCallback(() => activeRef.current?.stop('user'), []);
  const cancel = React.useCallback(() => activeRef.current?.cancel(), []);
  const reset = React.useCallback(() => {
    activeRef.current?.cancel();
    activeRef.current = null;
    setRecording(null);
    setRefusal(null);
    setStream(null);
    setElapsedMs(0);
    setPhase('idle');
  }, []);
  const adopt = React.useCallback(
    (r: Recording) => {
      track(EVENTS.RECORDER_COMPLETED, completedProps(r, surface) as unknown as Record<string, unknown>);
      setMode(r.mode);
      setRecording(r);
      setRefusal(null);
      setPhase('done');
    },
    [surface, track],
  );

  return { phase, mode, elapsedMs, recording, refusal, stream, start, stop, cancel, reset, adopt };
}
