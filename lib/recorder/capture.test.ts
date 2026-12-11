import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CaptureError,
  acquire,
  availableModes,
  canCaptureSystemAudio,
  classifyCaptureError,
  containerOf,
  pickRecorderMime,
  type CaptureEnv,
} from './capture';

// Faked browser media (MM203 acceptance 2): tracks are plain objects, MediaStream a tiny stand-in.
type FakeTrack = { kind: 'audio' | 'video'; label: string; stop: ReturnType<typeof vi.fn> };
const track = (kind: 'audio' | 'video', label: string): FakeTrack => ({ kind, label, stop: vi.fn() });

class FakeStream {
  constructor(private readonly tracks: FakeTrack[] = []) {}
  getTracks() {
    return this.tracks;
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video');
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio');
  }
}

const refusal = (name: string, message = 'no') => Object.assign(new Error(message), { name });

function env(over: Partial<{ display: () => Promise<unknown>; user: (c: MediaStreamConstraints) => Promise<unknown>; embedded: boolean; mixer: boolean }> = {}) {
  const screenTrack = track('video', 'screen');
  const tabAudio = track('audio', 'tab');
  const cam = track('video', 'cam');
  const mic = track('audio', 'mic');
  const mixed = track('audio', 'mixed');
  const getDisplayMedia = vi.fn<(o?: unknown) => Promise<unknown>>(over.display ?? (async () => new FakeStream([screenTrack, tabAudio])));
  const getUserMedia = vi.fn(
    over.user ??
      (async (c: MediaStreamConstraints) => new FakeStream([...(c.video ? [cam] : []), ...(c.audio ? [mic] : [])])),
  );
  const close = vi.fn(async () => undefined);
  const connect = vi.fn();
  const e: CaptureEnv = {
    mediaDevices: { getDisplayMedia, getUserMedia } as unknown as CaptureEnv['mediaDevices'],
    embedded: over.embedded,
    createAudioContext:
      over.mixer === false
        ? undefined
        : () =>
            ({
              createMediaStreamDestination: () => ({ stream: new FakeStream([mixed]) }),
              createMediaStreamSource: () => ({ connect }),
              close,
            }) as unknown as AudioContext,
  };
  return { e, getDisplayMedia, getUserMedia, screenTrack, tabAudio, cam, mic, mixed, close, connect };
}

beforeEach(() => vi.stubGlobal('MediaStream', FakeStream));
afterEach(() => vi.unstubAllGlobals());

describe('acquire: each mode asks for the right sources', () => {
  it('screen with microphone and tab sound: display first, then the mic, mixed into one track', async () => {
    const f = env();
    const cap = await acquire('screen', { microphone: true, systemAudio: true }, f.e);
    expect(f.getDisplayMedia).toHaveBeenCalledTimes(1);
    const opts = f.getDisplayMedia.mock.calls[0][0] as Record<string, unknown>;
    expect(opts.video).toBeTruthy();
    expect(opts.audio).toBeTruthy();
    expect(opts.systemAudio).toBe('include');
    expect(f.getUserMedia).toHaveBeenCalledTimes(1);
    expect(f.getUserMedia.mock.calls[0][0]).toMatchObject({ audio: expect.anything() });
    expect(f.getUserMedia.mock.calls[0][0].video).toBeUndefined();
    expect(f.getDisplayMedia.mock.invocationCallOrder[0]).toBeLessThan(f.getUserMedia.mock.invocationCallOrder[0]);
    expect(cap.audio).toBe('mic_system');
    expect((cap.stream as unknown as FakeStream).getTracks()).toEqual([f.screenTrack, f.mixed]);
    cap.stop();
    for (const t of [f.screenTrack, f.tabAudio, f.mic]) expect(t.stop).toHaveBeenCalled();
    expect(f.close).toHaveBeenCalled();
  });

  it('screen without sound options asks for no audio at all', async () => {
    const f = env({ display: async () => new FakeStream([track('video', 's')]) });
    const cap = await acquire('screen', { microphone: false, systemAudio: false }, f.e);
    expect((f.getDisplayMedia.mock.calls[0][0] as Record<string, unknown>).audio).toBe(false);
    expect(f.getUserMedia).not.toHaveBeenCalled();
    expect(cap.audio).toBe('none');
  });

  it('camera asks once for camera and microphone together; without the microphone, video only', async () => {
    const f = env();
    const cap = await acquire('camera', { microphone: true, systemAudio: true }, f.e);
    expect(f.getDisplayMedia).not.toHaveBeenCalled();
    expect(f.getUserMedia).toHaveBeenCalledTimes(1);
    expect(f.getUserMedia.mock.calls[0][0]).toMatchObject({ video: expect.anything(), audio: expect.anything() });
    expect(cap.audio).toBe('mic');
    const g = env();
    const silent = await acquire('camera', { microphone: false, systemAudio: false }, g.e);
    expect(g.getUserMedia.mock.calls[0][0].audio).toBe(false);
    expect(silent.audio).toBe('none');
  });

  it('audio asks for the microphone only', async () => {
    const f = env();
    const cap = await acquire('audio', { microphone: true, systemAudio: true }, f.e);
    expect(f.getDisplayMedia).not.toHaveBeenCalled();
    expect(f.getUserMedia).toHaveBeenCalledTimes(1);
    expect(f.getUserMedia.mock.calls[0][0].video).toBeUndefined();
    expect(cap.audio).toBe('mic');
    expect(cap.videoTrack).toBeNull();
  });

  it('a browser that does not offer the tab sound records the microphone alone', async () => {
    const f = env({ display: async () => new FakeStream([track('video', 's')]) });
    const cap = await acquire('screen', { microphone: true, systemAudio: true }, f.e);
    expect(cap.audio).toBe('mic');
  });
});

describe('refusals', () => {
  it('a refused screen share is a CaptureError naming the screen; nothing else is asked', async () => {
    const f = env({ display: async () => Promise.reject(refusal('NotAllowedError')) });
    const err = await acquire('screen', { microphone: true, systemAudio: false }, f.e).catch((e) => e);
    expect(err).toBeInstanceOf(CaptureError);
    expect(err.failure).toBe('denied');
    expect(err.permission).toBe('screen');
    expect(f.getUserMedia).not.toHaveBeenCalled();
  });

  it('a refused microphone after the screen stops the shared screen and names the microphone', async () => {
    const screenTrack = track('video', 's');
    const f = env({
      display: async () => new FakeStream([screenTrack]),
      user: async () => Promise.reject(refusal('NotAllowedError')),
    });
    const err = await acquire('screen', { microphone: true, systemAudio: false }, f.e).catch((e) => e);
    expect(err.permission).toBe('microphone');
    expect(screenTrack.stop).toHaveBeenCalled();
  });

  it('classifies the browsers’ errors', () => {
    expect(classifyCaptureError(refusal('NotAllowedError'), false)).toBe('denied');
    expect(classifyCaptureError(refusal('NotAllowedError', 'Permission denied by system'), false)).toBe('os_blocked');
    expect(classifyCaptureError(refusal('NotAllowedError'), true)).toBe('host_blocked');
    expect(classifyCaptureError(refusal('NotFoundError'), false)).toBe('not_found');
    expect(classifyCaptureError(refusal('NotReadableError'), false)).toBe('busy');
    expect(classifyCaptureError(refusal('TypeError'), false)).toBe('unsupported');
    expect(classifyCaptureError(new Error('?'), false)).toBe('failed');
  });

  it('no getDisplayMedia (phones): screen is unsupported', async () => {
    const f = env();
    const e = { ...f.e, mediaDevices: { getUserMedia: f.getUserMedia } as unknown as CaptureEnv['mediaDevices'] };
    const err = await acquire('screen', { microphone: false, systemAudio: false }, e).catch((x) => x);
    expect(err.failure).toBe('unsupported');
  });
});

describe('what the browser can offer', () => {
  it('hides screen mode where the browser has no screen capture, and everything without MediaRecorder', () => {
    const rec = function MediaRecorder() {};
    expect(availableModes({ mediaDevices: { getUserMedia() {}, getDisplayMedia() {} }, MediaRecorder: rec })).toEqual(['screen', 'camera', 'audio']);
    expect(availableModes({ mediaDevices: { getUserMedia() {} }, MediaRecorder: rec })).toEqual(['camera', 'audio']);
    expect(availableModes({ mediaDevices: { getUserMedia() {} } })).toEqual([]);
    expect(availableModes({})).toEqual([]);
  });

  it('offers the tab or system sound only where CaptureController exists (Chromium)', () => {
    expect(canCaptureSystemAudio({ CaptureController: function () {} })).toBe(true);
    expect(canCaptureSystemAudio({})).toBe(false);
  });

  it('prefers WebM and falls back to MP4 (older Safari)', () => {
    expect(pickRecorderMime('screen', () => true)).toBe('video/webm;codecs=vp8,opus');
    expect(pickRecorderMime('screen', (t) => t.startsWith('video/mp4'))).toBe('video/mp4;codecs=avc1,mp4a.40.2');
    expect(pickRecorderMime('audio', (t) => t === 'audio/mp4')).toBe('audio/mp4');
    expect(pickRecorderMime('audio', undefined)).toBe('');
    expect(containerOf('video/mp4;codecs=avc1')).toBe('mp4');
    expect(containerOf('audio/webm;codecs=opus')).toBe('webm');
    expect(containerOf('')).toBe('webm');
  });
});
