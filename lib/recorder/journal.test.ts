import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { JOURNAL_MAX_AGE_MS, RecordingJournal, dropRecovered, findRecovered } from './journal';
import { FakeIDBFactory, throwingIndexedDb } from '@/lib/vector/testing/fakeIndexedDb';

const original = globalThis.indexedDB;
const install = (f: unknown) => Object.defineProperty(globalThis, 'indexedDB', { value: f, configurable: true, writable: true });
const text = async (b: Blob) => new TextDecoder().decode(await b.arrayBuffer());

beforeEach(() => install(new FakeIDBFactory()));
afterEach(() => install(original));

describe('recording journal (MM203 decision 5)', () => {
  it('keeps every slice in order so a closed page can be recovered once', async () => {
    let t = 1000;
    const j = await RecordingJournal.begin('screen', 'video/webm;codecs=vp8,opus', () => t);
    for (const part of ['ab', 'cd', 'ef']) {
      t += 1000;
      void j.append(new Blob([part]));
    }
    await j.flush();
    const got = await findRecovered(t);
    expect(got?.mode).toBe('screen');
    expect(got?.mime).toBe('video/webm;codecs=vp8,opus');
    expect(await text(got!.blob)).toBe('abcdef');
    expect(got?.approxSec).toBe(3);
    await dropRecovered();
    expect(await findRecovered(t)).toBeNull();
  });

  it('a finished recording leaves nothing behind', async () => {
    const j = await RecordingJournal.begin('audio', 'audio/webm');
    await j.append(new Blob(['x']));
    await j.discard();
    expect(await findRecovered()).toBeNull();
  });

  it('a new recording replaces an old journal', async () => {
    const a = await RecordingJournal.begin('camera', 'video/webm');
    await a.append(new Blob(['old']));
    const b = await RecordingJournal.begin('audio', 'audio/webm');
    await b.append(new Blob(['new']));
    const got = await findRecovered();
    expect(got?.mode).toBe('audio');
    expect(await text(got!.blob)).toBe('new');
  });

  it('drops a journal older than a week, or one with no slices', async () => {
    const j = await RecordingJournal.begin('screen', 'video/webm', () => 0);
    await j.append(new Blob(['x']));
    expect(await findRecovered(JOURNAL_MAX_AGE_MS + 1)).toBeNull();
    await RecordingJournal.begin('screen', 'video/webm');
    expect(await findRecovered()).toBeNull();
  });

  it('records on without the safety net when IndexedDB is blocked', async () => {
    install(throwingIndexedDb);
    const j = await RecordingJournal.begin('audio', 'audio/webm');
    await expect(j.append(new Blob(['x']))).resolves.toBeUndefined();
    expect(await findRecovered()).toBeNull();
  });
});
