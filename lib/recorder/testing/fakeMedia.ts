/**
 * Faked browser media for recorder tests (MM203): tracks that can end, a MediaStream stand-in,
 * a MediaRecorder that hands over one slice on start and one on stop, and a mediaDevices whose
 * calls are recorded so a test can assert which sources each mode asked for.
 */
import { vi } from 'vitest';

export class FakeTrack extends EventTarget {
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

export class FakeStream {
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

export class FakeRecorder {
  static last: FakeRecorder | null = null;
  static isTypeSupported = (m: string) => m.startsWith('video/webm') || m.startsWith('audio/webm');
  state: 'inactive' | 'recording' = 'inactive';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(
    readonly stream: FakeStream,
    readonly opts?: MediaRecorderOptions,
  ) {
    FakeRecorder.last = this;
  }
  get mimeType() {
    return this.opts?.mimeType ?? '';
  }
  start() {
    this.state = 'recording';
    this.ondataavailable?.({ data: new Blob(['slice-1']) });
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['slice-2']) });
    this.onstop?.();
  }
}

export interface FakeMediaDevices {
  getDisplayMedia: ReturnType<typeof vi.fn<(c?: DisplayMediaStreamOptions) => Promise<FakeStream>>>;
  getUserMedia: ReturnType<typeof vi.fn<(c: MediaStreamConstraints) => Promise<FakeStream>>>;
}

/** A mediaDevices that grants everything; replace an implementation to refuse. */
export function fakeMediaDevices(): FakeMediaDevices {
  return {
    getDisplayMedia: vi.fn(async (c?: DisplayMediaStreamOptions) => new FakeStream([new FakeTrack('video'), ...(c?.audio ? [new FakeTrack('audio')] : [])])),
    getUserMedia: vi.fn(async (c: MediaStreamConstraints) =>
      new FakeStream([...(c.video ? [new FakeTrack('video')] : []), ...(c.audio ? [new FakeTrack('audio')] : [])]),
    ),
  };
}

/** A DOMException-shaped refusal. */
export function refusal(name: string, message = 'refused'): Error {
  return Object.assign(new Error(message), { name });
}
