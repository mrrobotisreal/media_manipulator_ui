/**
 * Make a recording usable before it is offered (MM203 decision 4): it must have a length and
 * be scrubbable.
 *
 * What the browsers hand over (measured in Chromium 2026-12-10; Firefox and Safari from
 * their documentation and bug trackers the same day, see the ticket's session log):
 *   - Chrome / Edge: WebM (VP8 + Opus) with no Duration and no Cues; asked for MP4 it writes
 *     a fragmented MP4 whose header duration is wrong (0.04 s for a 60 s file).
 *   - Firefox: WebM (VP8 + Opus) with no Cues (bug 1283464, open) and no MP4 at all
 *     (bug 1631143, open).
 *   - Safari 18.4+: WebM (VP8/VP9 + Opus) or fragmented MP4 (WebKit, 2025-03-31); older Safari
 *     MP4 only.
 *
 * The cheapest fix is to rewrite the container and copy every packet unchanged (mediabunny's
 * Conversion in copy mode, no decoding, no encoding): WebM gains Duration, a SeekHead and Cues;
 * MP4 becomes a plain MP4 with its sample tables. A 79 MB recording took 187 ms. The output
 * goes through a blob-backed sink, not mediabunny's BufferTarget, which held about four times
 * the file in memory while growing.
 *
 * Best-effort: if anything fails, the browser's own file is kept (`finalize: 'failed'`), so the
 * visitor never loses a recording to this step.
 */
import { containerOf } from './capture';
import type { RecorderContainer, RecorderFinalize } from './types';

export interface FinalizedRecording {
  blob: Blob;
  container: RecorderContainer;
  finalize: RecorderFinalize;
  /** Seconds read from the file, or null when it could not be read. */
  durationSec: number | null;
}

/** Positional writes (mediabunny's StreamTarget) collected into Blob parts, patches applied at the end. */
export class BlobSink {
  private parts: { start: number; blob: Blob }[] = [];
  private patches: { pos: number; data: Uint8Array }[] = [];
  private end = 0;

  write(data: Uint8Array, position: number): void {
    if (data.byteLength === 0) return;
    if (position > this.end) this.append(new Uint8Array(position - this.end));
    if (position >= this.end) {
      this.append(data);
      return;
    }
    const inside = Math.min(data.byteLength, this.end - position);
    this.patches.push({ pos: position, data: data.slice(0, inside) });
    if (inside < data.byteLength) this.append(data.subarray(inside));
  }

  private append(data: Uint8Array) {
    // The Blob constructor copies the bytes, so the writer may reuse its buffer.
    this.parts.push({ start: this.end, blob: new Blob([data as Uint8Array<ArrayBuffer>]) });
    this.end += data.byteLength;
  }

  get size(): number {
    return this.end;
  }

  toBlob(type: string): Blob {
    let pieces = this.parts.slice();
    for (const p of this.patches) {
      const pEnd = p.pos + p.data.byteLength;
      const next: { start: number; blob: Blob }[] = [];
      for (const piece of pieces) {
        const s = piece.start;
        const e = s + piece.blob.size;
        if (e <= p.pos || s >= pEnd) {
          next.push(piece);
          continue;
        }
        if (s < p.pos) next.push({ start: s, blob: piece.blob.slice(0, p.pos - s) });
        const from = Math.max(s, p.pos);
        const to = Math.min(e, pEnd);
        next.push({ start: from, blob: new Blob([p.data.slice(from - p.pos, to - p.pos)]) });
        if (e > pEnd) next.push({ start: pEnd, blob: piece.blob.slice(pEnd - s) });
      }
      pieces = next;
    }
    return new Blob(
      pieces.map((x) => x.blob),
      { type },
    );
  }
}

/** True when the first bytes of an MP4 hold an `mvex` box (a fragmented MP4). */
export async function isFragmentedMp4(blob: Blob): Promise<boolean> {
  const head = new Uint8Array(await blob.slice(0, 1 << 20).arrayBuffer());
  for (let i = 0; i + 4 <= head.length; i++) {
    if (head[i] === 0x6d && head[i + 1] === 0x76 && head[i + 2] === 0x65 && head[i + 3] === 0x78) return true; // 'mvex'
  }
  return false;
}

/** The MIME type a finished file carries (base type, no codecs). */
export function finalMime(container: RecorderContainer, audioOnly: boolean): string {
  if (container === 'mp4') return audioOnly ? 'audio/mp4' : 'video/mp4';
  return audioOnly ? 'audio/webm' : 'video/webm';
}

type Mediabunny = typeof import('mediabunny');

export interface FinalizeDeps {
  load?: () => Promise<Mediabunny>;
}

/** Rewrite the container of `raw` (packets copied) so it has a length and seek points. */
export async function finalizeRecording(raw: Blob, opts: { audioOnly: boolean }, deps: FinalizeDeps = {}): Promise<FinalizedRecording> {
  const container = containerOf(raw.type);
  const keep = (durationSec: number | null): FinalizedRecording => ({
    blob: raw.type ? raw : new Blob([raw], { type: finalMime(container, opts.audioOnly) }),
    container,
    finalize: 'failed',
    durationSec,
  });
  if (raw.size === 0) return keep(null);
  let mb: Mediabunny;
  try {
    mb = await (deps.load ?? (() => import('mediabunny')))();
  } catch {
    return keep(null);
  }
  let durationSec: number | null = null;
  try {
    const input = new mb.Input({ formats: [mb.WEBM, mb.MATROSKA, mb.MP4, mb.QTFF], source: new mb.BlobSource(raw) });
    const format = await input.getFormat();
    const isMp4 = /mp4|quicktime/i.test(format.name);
    const kind: RecorderContainer = isMp4 ? 'mp4' : 'webm';
    const computed = await input.computeDuration();
    durationSec = Number.isFinite(computed) && computed > 0 ? computed : null;
    // A plain (not fragmented) MP4 whose header already states the length is usable as it is.
    if (isMp4 && durationSec !== null && !(await isFragmentedMp4(raw))) {
      const meta = await input.getDurationFromMetadata();
      if (meta !== null && Math.abs(meta - durationSec) < 0.5) {
        return { blob: new Blob([raw], { type: finalMime('mp4', opts.audioOnly) }), container: 'mp4', finalize: 'native', durationSec };
      }
    }
    const sink = new BlobSink();
    const writable = new WritableStream<{ type: 'write'; data: Uint8Array; position: number }>({
      write(chunk) {
        sink.write(chunk.data, chunk.position);
      },
    });
    const output = new mb.Output({
      // WebM: not append-only, so Duration, SeekHead and Cues are written. MP4: no fast start,
      // so nothing is held in memory (the index goes at the end, which players handle).
      format: isMp4 ? new mb.Mp4OutputFormat({ fastStart: false }) : new mb.WebMOutputFormat(),
      target: new mb.StreamTarget(writable, { chunked: true }),
    });
    const conversion = await mb.Conversion.init({ input, output, copy: { mode: 'forced' } });
    if (!conversion.isValid || conversion.discardedTracks.length > 0) {
      await conversion.cancel().catch(() => undefined);
      return keep(durationSec);
    }
    await conversion.execute();
    const blob = sink.toBlob(finalMime(kind, opts.audioOnly));
    if (blob.size === 0) return keep(durationSec);
    try {
      const check = new mb.Input({ formats: [mb.WEBM, mb.MATROSKA, mb.MP4, mb.QTFF], source: new mb.BlobSource(blob) });
      const meta = await check.getDurationFromMetadata();
      if (meta !== null && Number.isFinite(meta) && meta > 0) durationSec = meta;
    } catch {
      // keep the input's duration
    }
    return { blob, container: kind, finalize: 'remuxed', durationSec };
  } catch {
    return keep(durationSec);
  }
}
