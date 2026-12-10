import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CaptureError } from './capture';
import { findRecovered } from './journal';
import { VIDEO_LIMIT_MS } from './limits';
import { startRecording, type SessionEnv } from './session';
import type { Recording } from './types';
import { completedProps, recorderToolSlug, startedProps } from './analytics';
import { FakeIDBFactory } from '@/lib/vector/testing/fakeIndexedDb';

// Faked browser media: a track that can end, a stream stand-in, and a MediaRecorder that
// hands over one slice per start/stop like the real one with a timeslice.
class FakeTrack extends EventTarget {
  stopped = false;
  constructor(readonly kind: 'audio' | 'video') {
    super();
  }
  stop() {
    this.stopped = true;
  }
  end() {
    this.dispatchEvent(new Event('ended'));
  }
}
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
class FakeRecorder {
  static last: FakeRecorder | null = null;
  static isTypeSupported = (m: string) => m.startsWith('video/webm') || m.startsWith('audio/webm');
  state: 'inactive' | 'recording' = 'inactive';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  timeslice = 0;
  constructor(
    readonly stream: FakeStream,
    readonly opts?: MediaRecorderOptions,
  ) {
    FakeRecorder.last = this;
  }
  get mimeType() {
    return this.opts?.mimeType ?? '';
  }
  start(timeslice: number) {
    this.timeslice = timeslice;
    this.state = 'recording';
    this.ondataavailable?.({ data: new Blob(['slice-1']) });
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['slice-2']) });
    this.onstop?.();
  }
}

const original = globalThis.indexedDB;
let t = 0;
let screen: FakeTrack;
let mic: FakeTrack;

function env(): SessionEnv {
  screen = new FakeTrack('video');
  mic = new FakeTrack('audio');
  return {
    mediaDevices: {
      getDisplayMedia: vi.fn(async () => new FakeStream([screen])),
      getUserMedia: vi.fn(async (c: MediaStreamConstraints) => new FakeStream(c.video ? [screen, ...(c.audio ? [mic] : [])] : [mic])),
    } as unknown as SessionEnv['mediaDevices'],
    MediaRecorder: FakeRecorder as unknown as SessionEnv['MediaRecorder'],
    now: () => t,
    // The remux is tested in finalize.test.ts; here it keeps the bytes and states a length.
    finalize: {
      load: async () => {
        throw new Error('not in this test');
      },
    },
  };
}

beforeEach(() => {
  // Only the recorder's clock is faked; the fake IndexedDB commits on real timeouts.
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  t = 1_000_000;
  vi.stubGlobal('MediaStream', FakeStream);
  Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true, writable: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Object.defineProperty(globalThis, 'indexedDB', { value: original, configurable: true, writable: true });
});

async function settle() {
  for (let i = 0; i < 15; i++) await new Promise((r) => setTimeout(r, 2));
}

describe('startRecording', () => {
  it('records WebM in 1 s slices and hands back one named file when the visitor stops', async () => {
    const done: (Recording | null)[] = [];
    const active = await startRecording('screen', { microphone: true, systemAudio: false }, 'Screen recording', env(), { onFinished: (r) => done.push(r) });
    expect(FakeRecorder.last?.timeslice).toBe(1000);
    expect(FakeRecorder.last?.opts?.mimeType).toBe('video/webm;codecs=vp8,opus');
    expect(FakeRecorder.last?.opts?.videoBitsPerSecond).toBe(2_500_000);
    t += 65_000;
    active.stop();
    await settle();
    expect(done).toHaveLength(1);
    const r = done[0]!;
    expect(await r.file.text()).toBe('slice-1slice-2');
    expect(r.file.name).toMatch(/^Screen recording \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.webm$/);
    expect(r).toMatchObject({ mode: 'screen', container: 'webm', stoppedBy: 'user', finalize: 'failed', audio: 'mic', durationSec: 65 });
    expect(screen.stopped && mic.stopped).toBe(true);
    // The journal is gone once the file is in the visitor's hands.
    expect(await findRecovered(t)).toBeNull();
    // Analytics: buckets only.
    expect(startedProps('screen', 'tool_page', r.audio)).toEqual({ mode: 'screen', surface: 'tool_page', audio: 'mic' });
    expect(completedProps(r, 'tool_page')).toEqual({
      mode: 'screen',
      surface: 'tool_page',
      length_bucket: '60-300',
      size_bucket: '<10mb',
      container: 'webm',
      stopped_by: 'user',
      finalize: 'failed',
    });
    expect(recorderToolSlug('tool_page')).toBe('recorder');
    expect(recorderToolSlug('darkroom')).toBe('content-studio');
  });

  it('stops by itself at the time limit', async () => {
    const done: (Recording | null)[] = [];
    await startRecording('camera', { microphone: false, systemAudio: false }, 'Camera recording', env(), { onFinished: (r) => done.push(r) });
    t += VIDEO_LIMIT_MS;
    await vi.advanceTimersByTimeAsync(300);
    await settle();
    expect(done[0]?.stoppedBy).toBe('limit');
  });

  it('the browser’s own Stop sharing ends the recording and keeps it', async () => {
    const done: (Recording | null)[] = [];
    await startRecording('screen', { microphone: false, systemAudio: false }, 'Screen recording', env(), { onFinished: (r) => done.push(r) });
    screen.end();
    await settle();
    expect(done[0]?.stoppedBy).toBe('source_ended');
  });

  it('cancel throws the recording away', async () => {
    const done: (Recording | null)[] = [];
    const active = await startRecording('audio', { microphone: true, systemAudio: false }, 'Audio recording', env(), { onFinished: (r) => done.push(r) });
    active.cancel();
    await settle();
    expect(done).toEqual([null]);
    expect(await findRecovered(t)).toBeNull();
  });

  it('a refusal starts nothing', async () => {
    const e = env();
    (e.mediaDevices.getDisplayMedia as ReturnType<typeof vi.fn>).mockRejectedValue(Object.assign(new Error('no'), { name: 'NotAllowedError' }));
    FakeRecorder.last = null;
    const err = await startRecording('screen', { microphone: true, systemAudio: false }, 'x', e, { onFinished: () => undefined }).catch((x) => x);
    expect(err).toBeInstanceOf(CaptureError);
    expect(FakeRecorder.last).toBeNull();
  });

  it('a page that closes mid-recording leaves its slices for the next visit', async () => {
    await startRecording('screen', { microphone: false, systemAudio: false }, 'Screen recording', env(), { onFinished: () => undefined });
    await settle();
    const got = await findRecovered(t);
    expect(got?.mode).toBe('screen');
    expect(await got!.blob.text()).toBe('slice-1');
  });
});
