import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/studio/studioBackend', () => ({
  getActiveStudioBackend: () => {
    throw new Error('studioBackend must not be reached from op tests');
  },
}));

import type { StudioProject } from '@/lib/studioTypes';
import { studioProjectSchema } from '@/lib/studioTypes';
import { lockedViolation } from '@/lib/studioStore';
import { DEFAULT_IMAGE_SECONDS } from '@/lib/studio/timelineOps';
import { clipEnd } from '@/lib/studio/previewEngine';

import { applyStudioOps, type StudioOpsContext } from './applyStudio';
import { studioOpsJsonSchema, studioOpsProblems, STUDIO_OP_NAMES } from './studio';
import { STUDIO_FIXTURE_ASSETS, studioFixture } from './studioFixture';

// MM210 decision 1: add_clip puts a bin file on the timeline by the rules of a drag from the bin.
const BIN: Record<string, { kind: 'video' | 'audio' | 'image' | 'lut'; len: number; ready: boolean; audio: boolean }> = {
  ...Object.fromEntries(Object.entries(STUDIO_FIXTURE_ASSETS).map(([id, a]) => [id, { kind: a.mediaKind, len: a.durationSeconds, ready: true, audio: a.mediaKind !== 'image' }])),
  broll: { kind: 'video', len: 8, ready: true, audio: false },
  grade: { kind: 'lut', len: 0, ready: true, audio: false },
  late: { kind: 'video', len: 10, ready: false, audio: true },
};
let seq = 0;
const ctx: StudioOpsContext = {
  assetKind: (id) => BIN[id]?.kind,
  assetDuration: (id) => BIN[id]?.len,
  assetReady: (id) => BIN[id]?.ready ?? false,
  assetHasAudio: (id) => BIN[id]?.audio ?? false,
  lockedViolation,
  newId: () => `n${++seq}`,
};
function run(ops: unknown[], doc: StudioProject = studioFixture()) {
  seq = 0;
  const before = JSON.stringify(doc);
  const r = applyStudioOps(doc, ops, ctx);
  expect(JSON.stringify(doc), 'input untouched').toBe(before);
  if (r.ok) expect(studioProjectSchema.safeParse(r.project).success).toBe(true);
  return r;
}
const added = (p: StudioProject) => p.tracks.flatMap((t) => t.clips.map((c) => ({ ...c, track: t }))).find((c) => c.id === 'n1')!;

describe('add_clip schema (MM210)', () => {
  it('is in the vocabulary and the exported JSON Schema', () => {
    expect(STUDIO_OP_NAMES).toContain('add_clip');
    const items = studioOpsJsonSchema().items as { anyOf: { properties: { op: { const: string } }; required?: string[] }[] };
    const def = items.anyOf.find((o) => o.properties.op.const === 'add_clip')!;
    expect(def.required).toEqual(['op', 'assetId']);
    expect(Object.keys(def.properties).sort()).toEqual(['assetId', 'op', 'reason', 'sourceIn', 'sourceOut', 'start', 'track']);
  });

  it('refuses a missing id, a bad id, extra fields, a negative start and a reversed range', () => {
    expect(studioOpsProblems([{ op: 'add_clip' }])).not.toEqual([]);
    expect(studioOpsProblems([{ op: 'add_clip', assetId: '../x' }])).not.toEqual([]);
    expect(studioOpsProblems([{ op: 'add_clip', assetId: 'beach', url: 'https://x' }]).join()).toMatch(/unknown parameter|Unrecognized/i);
    expect(studioOpsProblems([{ op: 'add_clip', assetId: 'beach', start: -1 }]).join()).toMatch(/< min 0/);
    expect(studioOpsProblems([{ op: 'add_clip', assetId: 'beach', sourceIn: 6, sourceOut: 2 }]).join()).toMatch(/sourceOut after sourceIn/);
    expect(studioOpsProblems([{ op: 'add_clip', assetId: 'beach', track: 'V1', start: 3, sourceIn: 1, sourceOut: 4 }])).toEqual([]);
  });
});

describe('add_clip engine (MM210)', () => {
  it('video goes after the last clip of the first video track, whole file, with its sound', () => {
    const r = run([{ op: 'add_clip', assetId: 'broll' }]);
    if (!r.ok) throw new Error(r.errors.join());
    const c = added(r.project);
    expect(c.track.id).toBe('tv1');
    expect([c.timelineStart, c.sourceIn, c.sourceOut]).toEqual([24, 0, 8]);
    expect(c.volume).toBeUndefined();
    expect(r.touched).toEqual(['n1']);
    const v = run([{ op: 'add_clip', assetId: 'city', sourceIn: 2, sourceOut: 7 }]);
    expect(v.ok && added(v.project).volume).toBe(1);
  });

  it('audio goes on an audio track; a named track and start are honoured; a taken slot moves to the nearest free one', () => {
    const doc = studioFixture();
    doc.tracks.push({ id: 'ta3', kind: 'audio', index: 2, muted: false, clips: [] });
    const r = run([{ op: 'add_clip', assetId: 'song', track: 'A3', start: 2, sourceIn: 10, sourceOut: 30 }], doc);
    if (!r.ok) throw new Error(r.errors.join());
    expect(added(r.project).track.id).toBe('ta3');
    expect(added(r.project).timelineStart).toBe(2);
    const busy = run([{ op: 'add_clip', assetId: 'broll', track: 'V1', start: 5 }]);
    if (!busy.ok) throw new Error(busy.errors.join());
    expect(added(busy.project).timelineStart).toBe(24);
    const clips = busy.project.tracks[0].clips.sort((a, b) => a.timelineStart - b.timelineStart);
    for (let i = 1; i < clips.length; i++) expect(clips[i].timelineStart).toBeGreaterThanOrEqual(clipEnd(clips[i - 1]) - 1e-9);
  });

  it('an image shows for the default hold, or for sourceOut seconds', () => {
    const r = run([{ op: 'add_clip', assetId: 'still', start: 30 }]);
    expect(r.ok && [added(r.project).sourceIn, added(r.project).sourceOut]).toEqual([0, DEFAULT_IMAGE_SECONDS]);
    const long = run([{ op: 'add_clip', assetId: 'still', sourceOut: 3 }]);
    expect(long.ok && added(long.project).sourceOut).toBe(3);
  });

  it('refuses a file that is not in the bin, with a reason that says Medi cannot add it', () => {
    const r = run([{ op: 'add_clip', assetId: 'stockMusic' }]);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toBe('unknown_id');
      expect(r.errors[0]).toMatch(/no file "stockMusic" in the media bin/);
      expect(r.errors[0]).toMatch(/not in the bin/);
    }
  });

  it('refuses a locked track (named, or every track of the kind) as locked', () => {
    const doc = studioFixture();
    doc.tracks[0].locked = true;
    const named = run([{ op: 'add_clip', assetId: 'broll', track: 'V1' }], doc);
    expect(!named.ok && named.reason).toBe('locked');
    const any = run([{ op: 'add_clip', assetId: 'broll' }], doc);
    expect(!any.ok && any.reason).toBe('locked');
    if (!any.ok) expect(any.errors[0]).toMatch(/every video track is locked/);
    // An unlocked video track above it takes the clip instead.
    doc.tracks.push({ id: 'tv2', kind: 'video', index: 1, muted: false, clips: [] });
    const up = run([{ op: 'add_clip', assetId: 'broll' }], doc);
    expect(up.ok && added(up.project).track.id).toBe('tv2');
  });

  it('follows the bin drop rules: kind must match the track, LUTs are never placed, unready files wait', () => {
    expect(run([{ op: 'add_clip', assetId: 'song', track: 'V1' }]).ok).toBe(false);
    expect(run([{ op: 'add_clip', assetId: 'broll', track: 'A1' }]).ok).toBe(false);
    const lut = run([{ op: 'add_clip', assetId: 'grade' }]);
    expect(!lut.ok && lut.errors[0]).toMatch(/LUT/);
    const late = run([{ op: 'add_clip', assetId: 'late' }]);
    expect(!late.ok && late.errors[0]).toMatch(/still uploading/);
  });

  it('refuses in/out points past the end of the file', () => {
    expect(run([{ op: 'add_clip', assetId: 'broll', sourceOut: 9 }]).ok).toBe(false);
    expect(run([{ op: 'add_clip', assetId: 'broll', sourceIn: 8 }]).ok).toBe(false);
  });

  it('three clips in one batch assemble end to end', () => {
    const doc = studioFixture();
    doc.tracks[0].clips = [];
    const r = run([
      { op: 'add_clip', assetId: 'beach', sourceIn: 2, sourceOut: 9 },
      { op: 'add_clip', assetId: 'city', sourceIn: 0, sourceOut: 7 },
      { op: 'add_clip', assetId: 'broll', sourceIn: 0, sourceOut: 6 },
    ], doc);
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.project.tracks[0].clips.map((c) => [c.assetId, c.timelineStart, clipEnd(c)])).toEqual([
      ['beach', 0, 7],
      ['city', 7, 14],
      ['broll', 14, 20],
    ]);
  });
});
