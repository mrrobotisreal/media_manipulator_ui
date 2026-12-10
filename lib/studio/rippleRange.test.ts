import { describe, expect, it } from 'vitest';
import type { StudioCaptionCue, StudioClip, StudioProject } from '@/lib/studioTypes';
import { studioFixture } from '@/lib/assistant/ops/studioFixture';
import { clipEnd } from '@/lib/studio/previewEngine';
import { mapTimeThroughCut, normalizeRanges, planRippleDelete, shiftLane, wordInRange } from './rippleRange';

const ids = () => {
  let n = 0;
  return () => `n${(n += 1)}`;
};

function plan(p: StudioProject, start: number, end: number) {
  const res = planRippleDelete(p, [{ start, end }], { newId: ids() });
  if (!res.ok) throw new Error(`expected ok, got ${res.reason}`);
  return res;
}

const track = (p: StudioProject, id: string) => p.tracks.find((t) => t.id === id)!;
const spans = (p: StudioProject, id: string) =>
  track(p, id).clips.map((c) => [c.id, round(c.timelineStart), round(clipEnd(c)), round(c.sourceIn), round(c.sourceOut)]);
const round = (v: number) => Math.round(v * 1000) / 1000;

function cue(id: string, words: Array<[string, number, number]>): StudioCaptionCue {
  return {
    id,
    startSeconds: words[0][1],
    endSeconds: words[words.length - 1][2],
    text: words.map((w) => w[0]).join(' '),
    words: words.map(([text, startSeconds, endSeconds]) => ({ text, startSeconds, endSeconds })),
  };
}

describe('normalizeRanges', () => {
  it('sorts, clamps, merges touching ranges and drops empty ones', () => {
    expect(
      normalizeRanges([
        { start: 5, end: 6 },
        { start: -1, end: 1 },
        { start: 5.5, end: 7 },
        { start: 9, end: 9 },
        { start: 3, end: 2 },
        { start: Number.NaN, end: 4 },
      ]),
    ).toEqual([
      { start: 0, end: 1 },
      { start: 5, end: 7 },
    ]);
  });
});

describe('mapTimeThroughCut', () => {
  it('keeps earlier times, collapses inside times onto the start, moves later ones left', () => {
    const r = { start: 2, end: 5 };
    expect(mapTimeThroughCut(1, r)).toBe(1);
    expect(mapTimeThroughCut(3, r)).toBe(2);
    expect(mapTimeThroughCut(8, r)).toBe(5);
  });
});

describe('planRippleDelete', () => {
  it('cuts a range inside one clip: splits it, closes the gap, moves later clips', () => {
    const p = studioFixture();
    const res = plan(p, 4, 6);
    expect(spans(res.project, 'tv1')).toEqual([
      ['clipA', 0, 4, 0, 4],
      ['n1', 4, 10, 6, 12],
      ['clipB', 10, 22, 3, 15],
    ]);
    // Every track is cut so sync holds.
    expect(spans(res.project, 'ta1')).toEqual([
      ['voice1', 0, 4, 0, 4],
      ['n2', 4, 22, 6, 24],
    ]);
    expect(res.removedSeconds).toBeCloseTo(2);
    expect(res.ranges).toEqual([{ start: 4, end: 6 }]);
  });

  it('cuts across two clips: the left one is shortened, the right one starts later in its source', () => {
    const res = plan(studioFixture(), 10, 14);
    expect(spans(res.project, 'tv1')).toEqual([
      ['clipA', 0, 10, 0, 10],
      ['clipB', 10, 20, 5, 15],
    ]);
  });

  it('cuts across tracks with clips at different places, including a gap', () => {
    const p = studioFixture();
    track(p, 'ta2').clips = [{ id: 'm1', assetId: 'song', streamIndex: 0, timelineStart: 15, sourceIn: 0, sourceOut: 9 }];
    const res = plan(p, 5, 18);
    expect(spans(res.project, 'ta2')).toEqual([['m1', 5, 11, 3, 9]]);
    expect(spans(res.project, 'tv1')).toEqual([
      ['clipA', 0, 5, 0, 5],
      ['clipB', 5, 11, 9, 15],
    ]);
  });

  it('cuts at a clip edge without leaving slivers', () => {
    const a = plan(studioFixture(), 12, 14);
    expect(spans(a.project, 'tv1')).toEqual([
      ['clipA', 0, 12, 0, 12],
      ['clipB', 12, 22, 5, 15],
    ]);
    const b = plan(studioFixture(), 10, 12);
    expect(spans(b.project, 'tv1')).toEqual([
      ['clipA', 0, 10, 0, 10],
      ['clipB', 10, 22, 3, 15],
    ]);
  });

  it('honours speed and reverse when cutting', () => {
    const p = studioFixture();
    // 2x: 12 timeline seconds play 24 source seconds.
    track(p, 'tv1').clips = [{ id: 'fast', assetId: 'city', streamIndex: 0, timelineStart: 0, sourceIn: 0, sourceOut: 24, speed: 2 }];
    track(p, 'ta1').clips = [{ id: 'rev', assetId: 'voice', streamIndex: 0, timelineStart: 0, sourceIn: 0, sourceOut: 12, reverse: true }];
    const res = plan(p, 4, 6);
    expect(spans(res.project, 'tv1')).toEqual([
      ['fast', 0, 4, 0, 8],
      ['n1', 4, 10, 12, 24],
    ]);
    // Reversed: the left piece plays the tail of the source, the right piece the head.
    expect(spans(res.project, 'ta1')).toEqual([
      ['rev', 0, 4, 8, 12],
      ['n2', 4, 10, 0, 6],
    ]);
  });

  it('drops a transition the cut touches and makes a hard cut', () => {
    const p = studioFixture();
    track(p, 'tv1').clips = [
      { id: 'clipA', assetId: 'beach', streamIndex: 0, timelineStart: 0, sourceIn: 0, sourceOut: 12 },
      { id: 'clipB', assetId: 'city', streamIndex: 0, timelineStart: 11, sourceIn: 3, sourceOut: 15, transition: { type: 'crossDissolve', durationSeconds: 1 } },
    ];
    const res = plan(p, 11.5, 13);
    const clips = track(res.project, 'tv1').clips;
    expect(clips.every((c) => !c.transition && !c.transitionInSeconds)).toBe(true);
    // No overlap is left without a transition to explain it.
    const sorted = [...clips].sort((x, y) => x.timelineStart - y.timelineStart);
    for (let i = 1; i < sorted.length; i += 1) expect(sorted[i].timelineStart).toBeGreaterThanOrEqual(clipEnd(sorted[i - 1]) - 1e-6);
    expect(round(clipEnd(sorted[sorted.length - 1]))).toBe(21.5);
  });

  it('keeps a transition the cut does not touch, and the overlap it explains', () => {
    const p = studioFixture();
    track(p, 'tv1').clips = [
      { id: 'clipA', assetId: 'beach', streamIndex: 0, timelineStart: 0, sourceIn: 0, sourceOut: 12 },
      { id: 'clipB', assetId: 'city', streamIndex: 0, timelineStart: 11, sourceIn: 3, sourceOut: 15, transition: { type: 'crossDissolve', durationSeconds: 1 } },
    ];
    const res = plan(p, 3, 5);
    const clips = track(res.project, 'tv1').clips;
    const b = clips.find((c) => c.id === 'clipB')!;
    expect(b.transition).toEqual({ type: 'crossDissolve', durationSeconds: 1 });
    expect(b.timelineStart).toBe(9);
    expect(clips.map((c) => c.id)).toEqual(['clipA', 'n1', 'clipB']);
  });

  it('refuses the whole cut when a locked track has content in or after the range', () => {
    const p = studioFixture();
    track(p, 'ta2').locked = true;
    expect(planRippleDelete(p, [{ start: 4, end: 6 }])).toEqual({ ok: false, reason: 'locked', trackId: 'ta2' });
    // A locked track whose content ends before the range is not in the way.
    track(p, 'ta2').clips = [{ id: 'm1', assetId: 'song', streamIndex: 0, timelineStart: 0, sourceIn: 0, sourceOut: 3 }];
    const res = planRippleDelete(p, [{ start: 4, end: 6 }]);
    expect(res.ok).toBe(true);
    if (res.ok) expect(track(res.project, 'ta2')).toBe(track(p, 'ta2'));
  });

  it('refuses an empty or reversed range', () => {
    expect(planRippleDelete(studioFixture(), [{ start: 5, end: 5 }])).toEqual({ ok: false, reason: 'empty' });
    expect(planRippleDelete(studioFixture(), [{ start: 6, end: 2 }])).toEqual({ ok: false, reason: 'empty' });
    // Entirely past the end of the project.
    expect(planRippleDelete(studioFixture(), [{ start: 40, end: 50 }])).toEqual({ ok: false, reason: 'empty' });
  });

  it('removes captions and words inside the range, keeps the outside words of a cue cut through, moves later ones', () => {
    const p = studioFixture();
    p.captions = [
      cue('c1', [['Hello', 0.5, 1], ['there', 1.1, 1.5]]),
      cue('c2', [['um', 2, 2.4], ['so', 3, 3.3], ['we', 4.5, 4.8], ['went', 4.9, 5.2]]),
      cue('c3', [['gone', 3.4, 3.9]]),
      cue('c4', [['later', 8, 8.5]]),
    ];
    const res = plan(p, 1.9, 4.2);
    const d = 2.3;
    expect(res.removedWords).toBe(3);
    const [c1, c2, c4] = res.project.captions;
    expect(res.project.captions).toHaveLength(3);
    expect(c1).toBe(p.captions[0]);
    expect(c2.text).toBe('we went');
    expect(c2.startSeconds).toBeCloseTo(1.9);
    expect(c2.endSeconds).toBeCloseTo(5.2 - d);
    expect(c2.words!.map((w) => [w.text, round(w.startSeconds), round(w.endSeconds)])).toEqual([
      ['we', round(4.5 - d), round(4.8 - d)],
      ['went', round(4.9 - d), round(5.2 - d)],
    ]);
    expect(c4.startSeconds).toBeCloseTo(8 - d);
    expect(c4.words![0].endSeconds).toBeCloseTo(8.5 - d);
  });

  it('moves markers: inside the range onto its start, later ones left', () => {
    const p = studioFixture();
    p.markers = [
      { id: 'm1', t: 1, name: 'a', color: 'red' },
      { id: 'm2', t: 5, name: 'b', color: 'red' },
      { id: 'm3', t: 10, name: 'c', color: 'red' },
    ] as StudioProject['markers'];
    const res = plan(p, 4, 6);
    expect(res.project.markers!.map((m) => [m.id, m.t])).toEqual([
      ['m1', 1],
      ['m2', 4],
      ['m3', 8],
    ]);
  });

  it('cuts several ranges at once in the original times (Remove silences)', () => {
    const res = planRippleDelete(
      studioFixture(),
      [
        { start: 10, end: 11 },
        { start: 2, end: 3 },
        { start: 20, end: 22 },
      ],
      { newId: ids() },
    );
    if (!res.ok) throw new Error(res.reason);
    expect(res.removedSeconds).toBeCloseTo(4);
    const v = track(res.project, 'tv1').clips;
    const end = Math.max(...v.map(clipEnd));
    expect(end).toBeCloseTo(20);
    // Source continuity: the piece after 2..3 starts at source 3, the one after 10..11 at 11.
    expect(v.map((c) => [round(c.timelineStart), round(c.sourceIn)])).toEqual([
      [0, 0],
      [2, 3],
      [9, 11],
      [10, 3],
      [17, 13],
    ]);
  });

  it('rebases keyframes on the moved piece so it plays from where the cut left it', () => {
    const p = studioFixture();
    const a = track(p, 'tv1').clips[0] as StudioClip;
    a.keyframes = {
      opacity: [
        { t: 0, value: 0, ease: 'linear' },
        { t: 10, value: 1, ease: 'linear' },
      ],
    };
    a.volumeKeyframes = [
      { t: 0, gain: 1 },
      { t: 8, gain: 0 },
    ];
    const res = plan(p, 3, 5);
    const right = track(res.project, 'tv1').clips.find((c) => c.id === 'n1')!;
    expect(right.keyframes!.opacity).toEqual([
      { t: 0, value: 0.5, ease: 'linear' },
      { t: 5, value: 1, ease: 'linear' },
    ]);
    expect(right.volumeKeyframes).toEqual([
      { t: 0, gain: 0.375 },
      { t: 3, gain: 0 },
    ]);
    // The left piece keeps its keyframes untouched.
    expect(track(res.project, 'tv1').clips[0].keyframes).toBe(a.keyframes);
  });

  it('gives the right piece of a grouped clip a new group shared by its moved partners', () => {
    const p = studioFixture();
    track(p, 'tv1').clips[0].groupId = 'g';
    track(p, 'ta1').clips[0].groupId = 'g';
    const res = plan(p, 4, 6);
    const groups = res.project.tracks.flatMap((t) => t.clips.map((c) => [c.id, c.groupId]));
    expect(groups).toContainEqual(['clipA', 'g']);
    expect(groups).toContainEqual(['voice1', 'g']);
    const rightV = track(res.project, 'tv1').clips[1];
    const rightA = track(res.project, 'ta1').clips[1];
    expect(rightV.groupId).toBeDefined();
    expect(rightV.groupId).not.toBe('g');
    expect(rightA.groupId).toBe(rightV.groupId);
  });

  it('never changes the input document', () => {
    const p = studioFixture();
    p.captions = [cue('c1', [['one', 1, 2], ['two', 5, 6]])];
    const before = JSON.parse(JSON.stringify(p));
    plan(p, 1.5, 5.5);
    expect(p).toEqual(before);
  });
});

describe('shiftLane', () => {
  it('holds the value a hold segment had at the cut', () => {
    expect(
      shiftLane(
        [
          { t: 0, value: 2, ease: 'hold' },
          { t: 4, value: 5, ease: 'linear' },
        ],
        1,
      ),
    ).toEqual([
      { t: 0, value: 2, ease: 'hold' },
      { t: 3, value: 5, ease: 'linear' },
    ]);
  });
  it('keeps a lane that starts after the cut, moved left', () => {
    expect(shiftLane([{ t: 3, value: 1, ease: 'linear' }], 1)).toEqual([{ t: 2, value: 1, ease: 'linear' }]);
  });
});

describe('wordInRange', () => {
  it('counts a straddling word by its middle', () => {
    expect(wordInRange({ startSeconds: 1, endSeconds: 2 }, { start: 1.6, end: 3 })).toBe(false);
    expect(wordInRange({ startSeconds: 1, endSeconds: 2 }, { start: 1.4, end: 3 })).toBe(true);
  });
});
