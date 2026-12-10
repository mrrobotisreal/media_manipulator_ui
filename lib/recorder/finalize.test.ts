// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as MB from 'mediabunny';

import { BlobSink, finalMime, finalizeRecording, isFragmentedMp4 } from './finalize';

/**
 * A WebM written the way MediaRecorder writes one (append-only: no Duration, no Cues, unknown
 * sizes), with 6 s of fake Opus packets, so the remux is tested on the real library.
 */
async function liveStyleWebm(seconds = 6): Promise<Blob> {
  const target = new MB.BufferTarget();
  const out = new MB.Output({ format: new MB.WebMOutputFormat({ appendOnly: true }), target });
  const src = new MB.EncodedAudioPacketSource('opus');
  out.addAudioTrack(src);
  await out.start();
  const n = Math.round(seconds / 0.02);
  for (let i = 0; i < n; i++) {
    const pkt = new MB.EncodedPacket(new Uint8Array([0xfc, i & 0xff, 1, 2]), 'key', i * 0.02, 0.02);
    await src.add(pkt, i === 0 ? { decoderConfig: { codec: 'opus', numberOfChannels: 1, sampleRate: 48000 } } : undefined);
  }
  await out.finalize();
  return new Blob([target.buffer!], { type: 'audio/webm;codecs=opus' });
}

describe('finalizeRecording (MM203 decision 4)', () => {
  it('rewrites a browser WebM so it states its length and has a seek index, packets unchanged', async () => {
    const raw = await liveStyleWebm(6);
    const before = new MB.Input({ formats: MB.ALL_FORMATS, source: new MB.BlobSource(raw) });
    expect(await before.getDurationFromMetadata()).toBeNull();

    const done = await finalizeRecording(raw, { audioOnly: true });
    expect(done.finalize).toBe('remuxed');
    expect(done.container).toBe('webm');
    expect(done.blob.type).toBe('audio/webm');
    expect(done.durationSec).toBeCloseTo(6, 1);

    const after = new MB.Input({ formats: MB.ALL_FORMATS, source: new MB.BlobSource(done.blob) });
    expect(await after.getDurationFromMetadata()).toBeCloseTo(6, 1);
    const bytes = new Uint8Array(await done.blob.arrayBuffer());
    const has = (id: number[]) => bytes.some((_, i) => id.every((b, k) => bytes[i + k] === b));
    expect(has([0x1c, 0x53, 0xbb, 0x6b])).toBe(true); // Cues
    expect(has([0x11, 0x4d, 0x9b, 0x74])).toBe(true); // SeekHead
    const [a, b] = [await before.getPrimaryAudioTrack(), await after.getPrimaryAudioTrack()];
    let countA = 0;
    let countB = 0;
    for await (const p of new MB.EncodedPacketSink(a!).packets()) countA += p ? 1 : 0;
    for await (const p of new MB.EncodedPacketSink(b!).packets()) countB += p ? 1 : 0;
    expect(countB).toBe(countA);
  });

  it('keeps the browser’s file when it cannot be read', async () => {
    const raw = new Blob([new Uint8Array([1, 2, 3])], { type: 'video/webm' });
    const done = await finalizeRecording(raw, { audioOnly: false });
    expect(done.finalize).toBe('failed');
    expect(done.blob).toBe(raw);
  });

  it('keeps the browser’s file when mediabunny cannot load', async () => {
    const raw = new Blob([new Uint8Array([1])], { type: 'video/mp4' });
    const done = await finalizeRecording(raw, { audioOnly: false }, { load: () => Promise.reject(new Error('offline')) });
    expect(done).toMatchObject({ finalize: 'failed', container: 'mp4', durationSec: null });
  });
});

describe('BlobSink', () => {
  it('appends, pads gaps and applies back-patches in order', async () => {
    const s = new BlobSink();
    s.write(new Uint8Array([1, 2, 3, 4]), 0);
    s.write(new Uint8Array([9]), 6);
    s.write(new Uint8Array([7, 7]), 1);
    s.write(new Uint8Array([8, 8, 8]), 5);
    expect(s.size).toBe(8);
    expect(Array.from(new Uint8Array(await s.toBlob('x/y').arrayBuffer()))).toEqual([1, 7, 7, 4, 0, 8, 8, 8]);
  });
});

describe('helpers', () => {
  it('names the MIME type per container', () => {
    expect(finalMime('mp4', false)).toBe('video/mp4');
    expect(finalMime('mp4', true)).toBe('audio/mp4');
    expect(finalMime('webm', false)).toBe('video/webm');
  });

  it('recognises a fragmented MP4 by its mvex box', async () => {
    expect(await isFragmentedMp4(new Blob([new TextEncoder().encode('....moov....mvex....')]))).toBe(true);
    expect(await isFragmentedMp4(new Blob([new TextEncoder().encode('....moov....stbl....')]))).toBe(false);
  });
});
