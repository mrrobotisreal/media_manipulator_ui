/**
 * The recording journal (MM203 decision 5): each slice MediaRecorder hands over (one a
 * second) is also written to IndexedDB in this browser, so a page that crashes or closes
 * mid-recording does not lose what was already recorded. On the next visit the recorder
 * offers it back once; it is then deleted.
 *
 * Measured 2026-12-10 in Chromium: a 1 s slice is written in 1 ms (median), 10 ms at the
 * 95th percentile and 18 ms at worst, off the main path, so the journal is always on. It
 * never leaves the browser.
 *
 * One recording at a time: starting a new journal clears the previous one. Records:
 *   { key: 'meta', mode, mime, startedAt, updatedAt, slices }   and   { key: 's:<n>', bytes }
 */
import { idbRun, isArrayBuffer, readBytes, type StoreSpec } from './idb';
import { isRecorderMode, type RecorderMode } from './types';

const SPEC: StoreSpec = { db: 'mm-recorder-journal', store: 'slices', keyPath: 'key' };

/** A journal older than this is dropped rather than offered (a forgotten tab). */
export const JOURNAL_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

interface Meta {
  key: 'meta';
  mode: RecorderMode;
  mime: string;
  startedAt: number;
  updatedAt: number;
  slices: number;
}

export interface Recovered {
  blob: Blob;
  mode: RecorderMode;
  mime: string;
  startedAt: number;
  /** Wall-clock seconds between the start and the last slice written. */
  approxSec: number;
}

async function clearAll(): Promise<void> {
  await idbRun(SPEC, 'readwrite', (s) => s.clear());
}

/**
 * Appends slices in order; writes are chained so a slow write never reorders them. Every
 * method is best-effort: a browser without IndexedDB (or with it blocked) records normally,
 * only without the safety net.
 */
export class RecordingJournal {
  private chain: Promise<unknown> = Promise.resolve();
  private n = 0;
  private alive = true;

  private constructor(
    private readonly meta: Omit<Meta, 'key' | 'updatedAt' | 'slices'>,
    private readonly now: () => number,
  ) {}

  static async begin(mode: RecorderMode, mime: string, now: () => number = Date.now): Promise<RecordingJournal> {
    const j = new RecordingJournal({ mode, mime, startedAt: now() }, now);
    await clearAll();
    await j.writeMeta();
    return j;
  }

  private writeMeta() {
    const rec: Meta = { key: 'meta', ...this.meta, updatedAt: this.now(), slices: this.n };
    return idbRun(SPEC, 'readwrite', (s) => s.put(rec));
  }

  /** Queue one slice. Resolves when it (and every slice before it) is stored. */
  append(slice: Blob): Promise<void> {
    if (!this.alive || slice.size === 0) return Promise.resolve();
    const n = this.n++;
    const next = this.chain.then(async () => {
      if (!this.alive) return;
      let bytes: ArrayBuffer;
      try {
        bytes = await readBytes(slice);
      } catch {
        return;
      }
      await idbRun(SPEC, 'readwrite', (s) => s.put({ key: `s:${n}`, bytes }));
      await this.writeMeta();
    });
    this.chain = next;
    return next.then(() => undefined);
  }

  /** Wait for every queued slice to be stored. */
  flush(): Promise<void> {
    return this.chain.then(() => undefined);
  }

  /** The recording is safely in the visitor's hands: drop the journal. */
  async discard(): Promise<void> {
    this.alive = false;
    await this.chain.catch(() => undefined);
    await clearAll();
  }
}

/**
 * A recording left by a page that closed mid-recording, or null. Reading does not delete:
 * call `dropRecovered()` once the visitor has it (or declines it).
 */
export async function findRecovered(now: number = Date.now()): Promise<Recovered | null> {
  const all = await idbRun<unknown[]>(SPEC, 'readonly', (s) => s.getAll() as IDBRequest<unknown[]>);
  if (!all || all.length === 0) return null;
  const meta = all.find((r): r is Meta => (r as Meta)?.key === 'meta');
  const slices = all
    .filter((r): r is { key: string; bytes: ArrayBuffer } => typeof (r as { key?: unknown })?.key === 'string' && (r as { key: string }).key.startsWith('s:'))
    .map((r) => ({ n: Number(r.key.slice(2)), bytes: r.bytes }))
    .filter((r) => Number.isInteger(r.n) && isArrayBuffer(r.bytes))
    .sort((a, b) => a.n - b.n);
  if (!meta || !isRecorderMode(meta.mode) || slices.length === 0 || now - meta.updatedAt > JOURNAL_MAX_AGE_MS) {
    if (meta || slices.length) await clearAll();
    return null;
  }
  // Only a gap-free prefix is a playable file (a slice is never meaningful without the ones before it).
  const prefix: ArrayBuffer[] = [];
  for (let i = 0; i < slices.length && slices[i].n === i; i++) prefix.push(slices[i].bytes);
  if (prefix.length === 0) {
    await clearAll();
    return null;
  }
  const mime = typeof meta.mime === 'string' ? meta.mime : '';
  return {
    blob: new Blob(prefix, { type: mime || (meta.mode === 'audio' ? 'audio/webm' : 'video/webm') }),
    mode: meta.mode,
    mime,
    startedAt: meta.startedAt,
    approxSec: Math.max(0, (meta.updatedAt - meta.startedAt) / 1000),
  };
}

/** Forget the recovered recording. */
export async function dropRecovered(): Promise<void> {
  await clearAll();
}
