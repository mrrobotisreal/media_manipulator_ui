import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  RECORDER_HANDOFF_MAX_AGE_MS,
  handoffHref,
  isRecorderHandoff,
  putRecorderHandoff,
  takeRecorderHandoff,
  targetSlug,
  targetsFor,
} from './handoff';
import { FakeIDBFactory, throwingIndexedDb } from '@/lib/vector/testing/fakeIndexedDb';

const original = globalThis.indexedDB;
const install = (f: unknown) => Object.defineProperty(globalThis, 'indexedDB', { value: f, configurable: true, writable: true });
const rec = () => new File([new Uint8Array([1, 2, 3, 4, 5])], 'Screen recording 2026-12-10 14.05.33.webm', { type: 'video/webm' });

beforeEach(() => install(new FakeIDBFactory()));
afterEach(() => install(original));

describe('recorder -> tool hand-off (MM203 decision 6)', () => {
  it('delivers the file once, to the chosen tool only', async () => {
    expect(await putRecorderHandoff(rec(), 'video-trimmer', 1000)).toBe(true);
    // Another tool's page does not take it, and does not destroy it.
    expect(await takeRecorderHandoff('compress-video', 1001)).toBeNull();
    const got = await takeRecorderHandoff('video-trimmer', 1002);
    expect(got?.name).toBe('Screen recording 2026-12-10 14.05.33.webm');
    expect(got?.type).toBe('video/webm');
    expect(got?.size).toBe(5);
    expect(await takeRecorderHandoff('video-trimmer', 1003)).toBeNull();
  });

  it('ignores and deletes a stale record', async () => {
    await putRecorderHandoff(rec(), 'content-studio', 1000);
    expect(await takeRecorderHandoff('content-studio', 1000 + RECORDER_HANDOFF_MAX_AGE_MS + 1)).toBeNull();
    expect(await takeRecorderHandoff('content-studio', 1001)).toBeNull();
  });

  it('reports false when storage is blocked (the page offers the download instead)', async () => {
    install(throwingIndexedDb);
    expect(await putRecorderHandoff(rec(), 'video-trimmer')).toBe(false);
    expect(await takeRecorderHandoff('video-trimmer')).toBeNull();
  });

  it('maps the four next steps to tool pages, audio to the audio tools', () => {
    expect(targetsFor(false)).toEqual(['darkroom', 'trim', 'compress', 'transcribe']);
    expect(targetsFor(true)).toEqual(['darkroom', 'trim', 'transcribe']);
    expect(targetSlug('darkroom', false)).toBe('content-studio');
    expect(targetSlug('trim', false)).toBe('video-trimmer');
    expect(targetSlug('trim', true)).toBe('trim-audio');
    expect(targetSlug('compress', false)).toBe('compress-video');
    expect(targetSlug('transcribe', false)).toBe('transcribe-video');
    expect(targetSlug('transcribe', true)).toBe('transcribe-audio');
    expect(handoffHref('video-trimmer')).toBe('/tools/video-trimmer?handoff=recorder');
    expect(isRecorderHandoff(new URLSearchParams('handoff=recorder'))).toBe(true);
    expect(isRecorderHandoff(new URLSearchParams('handoff=1'))).toBe(false);
  });
});
