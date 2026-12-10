import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/studio/studioBackend', () => ({
  getActiveStudioBackend: () => {
    throw new Error('studioBackend must not be reached from store unit tests');
  },
}));

import { useStudioStore } from '@/lib/studioStore';
import { STUDIO_FIXTURE_ASSETS, studioFixture } from '@/lib/assistant/ops/studioFixture';
import { transcriptFingerprint } from '@/lib/studio/transcriptFingerprint';
import type { StudioAsset, StudioProject } from '@/lib/studioTypes';

const store = () => useStudioStore.getState();

function load(edit?: (p: StudioProject) => void) {
  const p = studioFixture();
  p.captions = [
    {
      id: 'c1',
      startSeconds: 1,
      endSeconds: 6,
      text: 'so um we went',
      words: [
        { text: 'so', startSeconds: 1, endSeconds: 1.4 },
        { text: 'um', startSeconds: 2, endSeconds: 2.4 },
        { text: 'we', startSeconds: 5, endSeconds: 5.4 },
        { text: 'went', startSeconds: 5.5, endSeconds: 6 },
      ],
    },
  ];
  p.markers = [{ id: 'm1', t: 10, name: 'x', color: 'red' }] as StudioProject['markers'];
  edit?.(p);
  store().loadProject(p);
  store().setAssets(
    Object.entries(STUDIO_FIXTURE_ASSETS).map(
      ([id, a]) => ({ id, projectId: 'proj-1', originalFileName: a.name, s3KeyOriginal: id, mediaKind: a.mediaKind, durationSeconds: a.durationSeconds, hasAudio: a.mediaKind !== 'image', probeJson: {}, createdAt: '' }) as StudioAsset,
    ),
  );
}

beforeEach(() => store().closeProject());

describe('rippleDeleteRanges (MM198 decision 1)', () => {
  it('cuts the range on every track in one undo step; undo restores the document exactly', () => {
    load();
    const before = JSON.stringify(store().project);
    const pastBefore = store().past.length;
    const res = store().rippleDeleteRanges([{ start: 1.9, end: 4.9 }]);
    expect(res).toMatchObject({ ok: true, removedWords: 1 });
    expect(store().past.length).toBe(pastBefore + 1);
    expect(store().dirty).toBe(true);
    expect(store().duration).toBeCloseTo(21);
    expect(store().project!.captions[0].text).toBe('so we went');
    expect(store().project!.markers![0].t).toBeCloseTo(7);
    store().undo();
    expect(JSON.stringify(store().project)).toBe(before);
    store().redo();
    expect(store().project!.captions[0].text).toBe('so we went');
  });

  it('several ranges are still one undo step', () => {
    load();
    const pastBefore = store().past.length;
    const res = store().rippleDeleteRanges([
      { start: 1.5, end: 1.9 },
      { start: 2.5, end: 4.9 },
      { start: 7, end: 8 },
    ]);
    expect(res.ok).toBe(true);
    expect(store().past.length).toBe(pastBefore + 1);
  });

  it('a locked track in the way refuses the whole cut, raises the notice and leaves history alone', () => {
    load((p) => {
      p.tracks[2] = { ...p.tracks[2], locked: true };
    });
    const before = store().project;
    const pastBefore = store().past.length;
    expect(store().rippleDeleteRanges([{ start: 2, end: 4 }])).toEqual({ ok: false, reason: 'locked' });
    expect(store().project).toBe(before);
    expect(store().past.length).toBe(pastBefore);
    expect(store().lockNotice?.trackId).toBe('ta2');
  });

  it('carries a matching transcript fingerprint over to the new timing, and leaves a stale one stale', () => {
    load();
    store().markTranscriptFresh();
    const kind = (id: string) => store().assets[id]?.asset.mediaKind;
    expect(store().project!.transcriptFingerprint).toBe(transcriptFingerprint(store().project!.tracks, kind));
    store().rippleDeleteRanges([{ start: 2, end: 4 }]);
    expect(store().project!.transcriptFingerprint).toBe(transcriptFingerprint(store().project!.tracks, kind));

    load((p) => {
      p.transcriptFingerprint = 'deadbeef';
    });
    store().rippleDeleteRanges([{ start: 2, end: 4 }]);
    expect(store().project!.transcriptFingerprint).toBe('deadbeef');

    // Captions from before MM198 (no fingerprint) were trusted; the first cut stamps them.
    load();
    expect(store().project!.transcriptFingerprint).toBeUndefined();
    store().rippleDeleteRanges([{ start: 2, end: 4 }]);
    expect(store().project!.transcriptFingerprint).toBe(transcriptFingerprint(store().project!.tracks, kind));
  });

  it('toSaveRequest sends the fingerprint', () => {
    load();
    store().markTranscriptFresh();
    expect(store().toSaveRequest()?.transcriptFingerprint).toMatch(/^[0-9a-f]{8}$/);
  });
});
