import { describe, expect, it } from 'vitest';
import { studioFixture } from '@/lib/assistant/ops/studioFixture';
import { transcriptFingerprint, transcriptIsFresh } from './transcriptFingerprint';

describe('transcriptFingerprint', () => {
  it('is stable for the same timing and ignores clip ids and order', () => {
    const a = studioFixture();
    const b = studioFixture();
    b.tracks[0].clips = [...b.tracks[0].clips].reverse().map((c) => ({ ...c, id: `${c.id}-x` }));
    expect(transcriptFingerprint(a.tracks)).toMatch(/^[0-9a-f]{8}$/);
    expect(transcriptFingerprint(a.tracks)).toBe(transcriptFingerprint(b.tracks));
  });

  it('changes when anything that moves the sound changes', () => {
    const base = transcriptFingerprint(studioFixture().tracks);
    const moved = studioFixture();
    moved.tracks[1].clips[0].timelineStart = 1;
    const trimmed = studioFixture();
    trimmed.tracks[2].clips[0].sourceOut = 20;
    const faster = studioFixture();
    faster.tracks[1].clips[0].speed = 1.5;
    for (const p of [moved, trimmed, faster]) expect(transcriptFingerprint(p.tracks)).not.toBe(base);
  });

  it('ignores clips that carry no sound', () => {
    const p = studioFixture();
    const base = transcriptFingerprint(p.tracks, (id) => (id === 'still' ? 'image' : undefined));
    p.tracks[0].clips.push({ id: 'logo', assetId: 'still', streamIndex: 0, timelineStart: 3, sourceIn: 0, sourceOut: 2 });
    expect(transcriptFingerprint(p.tracks, (id) => (id === 'still' ? 'image' : undefined))).toBe(base);
  });
});

describe('transcriptIsFresh', () => {
  it('trusts a project without a stored fingerprint and compares otherwise', () => {
    const p = studioFixture();
    expect(transcriptIsFresh(undefined, p.tracks)).toBe(true);
    expect(transcriptIsFresh(transcriptFingerprint(p.tracks), p.tracks)).toBe(true);
    expect(transcriptIsFresh('deadbeef', p.tracks)).toBe(false);
  });
});
