/**
 * Recorder -> tool hand-off (MM203 decision 6), the same shape as Aperture's
 * (`lib/photo/handoff.ts`): a tool page cannot receive a File through a URL, so the recording
 * waits in a one-record IndexedDB store (`mm-recorder-handoff`) and the chosen tool takes it
 * exactly once when it opens with `?handoff=recorder`. Only then is anything uploaded, by
 * that tool, under its usual limits.
 *
 * The record names the tool it is for, so a stale or foreign page never picks it up, and it
 * is ignored after ten minutes.
 */
import { idbRun, isArrayBuffer, readBytes, type StoreSpec } from './idb';

const SPEC: StoreSpec = { db: 'mm-recorder-handoff', store: 'handoff', keyPath: 'key' };
const KEY = 'pending';
export const RECORDER_HANDOFF_MAX_AGE_MS = 10 * 60 * 1000;
/** The query value a receiving page looks for. */
export const RECORDER_HANDOFF_PARAM = 'handoff';
export const RECORDER_HANDOFF_VALUE = 'recorder';

/** The four next steps (decision 6), each a tool slug and the media it accepts. */
export type RecorderTarget = 'darkroom' | 'trim' | 'compress' | 'transcribe';
export const RECORDER_TARGETS: readonly RecorderTarget[] = ['darkroom', 'trim', 'compress', 'transcribe'];

/** The tool page a next step opens, per recording kind. Audio has no compressor; it is not offered. */
export function targetSlug(target: RecorderTarget, audioOnly: boolean): string | null {
  switch (target) {
    case 'darkroom':
      return 'content-studio';
    case 'trim':
      return audioOnly ? 'trim-audio' : 'video-trimmer';
    case 'compress':
      return audioOnly ? null : 'compress-video';
    case 'transcribe':
      return audioOnly ? 'transcribe-audio' : 'transcribe-video';
  }
}

/** The targets offered for a recording. */
export function targetsFor(audioOnly: boolean): RecorderTarget[] {
  return RECORDER_TARGETS.filter((t) => targetSlug(t, audioOnly) !== null);
}

/** `/tools/<slug>?handoff=recorder` (the caller localizes it). */
export function handoffHref(slug: string): string {
  return `/tools/${slug}?${RECORDER_HANDOFF_PARAM}=${RECORDER_HANDOFF_VALUE}`;
}

/** True when a page was opened to receive a recording. */
export function isRecorderHandoff(search: URLSearchParams | null | undefined): boolean {
  return search?.get(RECORDER_HANDOFF_PARAM) === RECORDER_HANDOFF_VALUE;
}

interface Stored {
  key: string;
  bytes: ArrayBuffer;
  name: string;
  type: string;
  slug: string;
  at: number;
}

/** Store the recording for `slug`; false when storage is unavailable (the caller offers the download instead). */
export async function putRecorderHandoff(file: File, slug: string, now = Date.now()): Promise<boolean> {
  let bytes: ArrayBuffer;
  try {
    bytes = await readBytes(file);
  } catch {
    return false;
  }
  const rec: Stored = { key: KEY, bytes, name: file.name, type: file.type, slug, at: now };
  const r = await idbRun(SPEC, 'readwrite', (s) => s.put(rec));
  return r !== null;
}

/**
 * Take the pending recording if it is for `slug` (read and delete, once). A record for another
 * tool is left alone, so opening the wrong page does not destroy it; a stale one is deleted.
 */
export async function takeRecorderHandoff(slug: string, now = Date.now()): Promise<File | null> {
  const rec = await idbRun<Stored | undefined>(SPEC, 'readonly', (s) => s.get(KEY) as IDBRequest<Stored | undefined>);
  if (!rec) return null;
  const stale = typeof rec.at !== 'number' || now - rec.at > RECORDER_HANDOFF_MAX_AGE_MS || !isArrayBuffer(rec.bytes);
  if (stale) {
    await idbRun(SPEC, 'readwrite', (s) => s.delete(KEY));
    return null;
  }
  if (rec.slug !== slug) return null;
  await idbRun(SPEC, 'readwrite', (s) => s.delete(KEY));
  return new File([rec.bytes], rec.name || 'recording', { type: rec.type });
}
