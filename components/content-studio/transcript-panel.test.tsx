import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

// MM198 acceptance 3: the transcript panel. Selecting words and pressing Delete calls the ripple
// action once; "Remove silences" with three gaps makes one undo entry; a stale transcript stops
// cutting and offers fresh captions.
vi.mock('@/lib/studio/studioBackend', async (orig) => ({
  ...(await orig<typeof import('@/lib/studio/studioBackend')>()),
  getActiveStudioBackend: () => {
    throw new Error('studioBackend must not be reached');
  },
}));
vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({ t: (k: string, v?: Record<string, unknown>) => (v && 'count' in v ? `${k}:${v.count}` : k), language: { code: 'en-US' } }),
}));
const track = vi.fn();
vi.mock('@/lib/analytics', async (orig) => ({ ...(await orig<typeof import('@/lib/analytics')>()), analytics: { track: (...a: unknown[]) => track(...a) } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), message: vi.fn(), error: vi.fn() } }));

import { useStudioStore } from '@/lib/studioStore';
import { studioFixture } from '@/lib/assistant/ops/studioFixture';
import { captionGenerateBridge } from '@/lib/studio/editorBridges';
import type { StudioProject } from '@/lib/studioTypes';
import { TranscriptPanel } from './transcript-panel';

const store = () => useStudioStore.getState();
const original = useStudioStore.getState().rippleDeleteRanges;
/** A spy that still runs the real action (zustand copies state props, so vi.spyOn would leak). */
const spyRipple = () => {
  const spy = vi.fn(original);
  useStudioStore.setState({ rippleDeleteRanges: spy });
  return spy;
};
const w = (text: string, startSeconds: number, endSeconds: number) => ({ text, startSeconds, endSeconds });

function load(edit?: (p: StudioProject) => void) {
  const p = studioFixture();
  // Three gaps over a second: 1.5–3, 4–5.5, 6.5–8.
  p.captions = [
    { id: 'c1', startSeconds: 0.5, endSeconds: 4, text: 'so um we', words: [w('so', 0.5, 1), w('um', 1.1, 1.5), w('we', 3, 4)] },
    { id: 'c2', startSeconds: 5.5, endSeconds: 10, text: 'went there today', words: [w('went', 5.5, 6.5), w('there', 8, 9), w('today', 9.1, 10)] },
  ];
  edit?.(p);
  store().loadProject(p);
}

beforeEach(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  load();
  track.mockClear();
});
afterEach(() => {
  cleanup();
  useStudioStore.setState({ rippleDeleteRanges: original });
  store().closeProject();
  vi.restoreAllMocks();
});

const word = (text: string) => screen.getByRole('button', { name: text });

describe('transcript panel', () => {
  it('select words and press Delete: calls the ripple action once with first start to last end', () => {
    const spy = spyRipple();
    render(<TranscriptPanel />);
    fireEvent.click(word('so'));
    expect(store().playhead).toBe(0.5);
    fireEvent.click(word('um'), { shiftKey: true });
    fireEvent.keyDown(word('um'), { key: 'Delete' });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith([{ start: 0.5, end: 1.5 }]);
    expect(store().past.length).toBe(1);
    expect(store().project!.captions[0].text).toBe('we');
    expect(track).toHaveBeenCalledWith(
      'studio_transcript_cut',
      expect.objectContaining({ source: 'ui', kind: 'words', wordsBucket: '2-5', secondsBucket: '1-5s' }),
      expect.anything(),
    );
  });

  it('shows pause chips that select and cut like words, keeping the breath', () => {
    const spy = spyRipple();
    render(<TranscriptPanel />);
    const chips = screen.getAllByRole('button', { name: /contentStudio\.transcript\.pause/ });
    expect(chips).toHaveLength(3);
    fireEvent.click(chips[0]);
    fireEvent.keyDown(chips[0], { key: 'Backspace' });
    expect(spy).toHaveBeenCalledWith([{ start: 1.65, end: 2.85 }]);
  });

  it('"Remove silences" with three gaps makes one undo entry', () => {
    render(<TranscriptPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'contentStudio.transcript.removeSilences' }));
    const box = screen.getByTestId('remove-silences');
    expect(within(box).getAllByRole('checkbox')).toHaveLength(3);
    const before = JSON.stringify(store().project);
    fireEvent.click(within(box).getByRole('button', { name: 'contentStudio.transcript.silencesApply:3' }));
    expect(store().past.length).toBe(1);
    // 3 gaps of 1.5 s, minus 0.15 s kept each side = 1.2 s each.
    expect(store().duration).toBeCloseTo(24 - 3.6);
    expect(track).toHaveBeenCalledWith(
      'studio_silences_removed',
      expect.objectContaining({ foundBucket: '1-10', removedBucket: '1-10', savedSecondsBucket: '1-5s', thresholdBucket: '0.6-1s' }),
      expect.anything(),
    );
    store().undo();
    expect(JSON.stringify(store().project)).toBe(before);
  });

  it('an unticked pause is left alone', () => {
    const spy = spyRipple();
    render(<TranscriptPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'contentStudio.transcript.removeSilences' }));
    const box = screen.getByTestId('remove-silences');
    fireEvent.click(within(box).getAllByRole('checkbox')[1]);
    fireEvent.click(within(box).getByRole('button', { name: 'contentStudio.transcript.silencesApply:2' }));
    expect(spy).toHaveBeenCalledWith([
      { start: 1.65, end: 2.85 },
      { start: 6.65, end: 7.85 },
    ]);
  });

  it('a stale transcript stops cutting and offers fresh captions', () => {
    load((p) => {
      p.transcriptFingerprint = 'deadbeef';
    });
    const spy = spyRipple();
    const generate = vi.spyOn(captionGenerateBridge, 'request').mockReturnValue(true);
    render(<TranscriptPanel />);
    expect(screen.getByTestId('transcript-stale')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'contentStudio.transcript.removeSilences' })).toBeNull();
    fireEvent.click(word('so'));
    fireEvent.keyDown(word('so'), { key: 'Delete' });
    expect(spy).not.toHaveBeenCalled();
    expect(store().past.length).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'contentStudio.transcript.generateAgain' }));
    expect(generate).toHaveBeenCalledWith(null);
  });

  it('without word timings it says why and offers to generate captions', () => {
    load((p) => {
      p.captions = [{ id: 'c1', startSeconds: 0, endSeconds: 2, text: 'plain' }];
    });
    const generate = vi.spyOn(captionGenerateBridge, 'request').mockReturnValue(true);
    render(<TranscriptPanel />);
    expect(screen.getByText('contentStudio.transcript.noWordTimings')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'contentStudio.transcript.generate' }));
    expect(generate).toHaveBeenCalledWith(null);
  });

  it('search marks matching words', () => {
    render(<TranscriptPanel />);
    fireEvent.change(screen.getByPlaceholderText('contentStudio.transcript.search'), { target: { value: 'THERE' } });
    expect(screen.getByText('contentStudio.transcript.matches:1')).toBeTruthy();
    expect(word('there').className).toContain('bg-premium');
  });
});
