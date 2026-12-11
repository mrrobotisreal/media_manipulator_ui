import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

// MM203 decision 7: a recording handed to Darkroom goes into the opened project's bin
// through the normal asset upload, once, after the bin is seeded.

const upload = vi.hoisted(() => vi.fn());
const track = vi.hoisted(() => vi.fn());
const store = vi.hoisted(() => ({ assetsLoaded: false }));
vi.mock('@/i18n/useLocalization', () => ({ useLocalization: () => ({ t: (k: string) => k }) }));
vi.mock('@/lib/useStudioAsset', () => ({ useUploadStudioAsset: () => ({ upload, uploadAsync: vi.fn() }) }));
vi.mock('@/lib/studioStore', () => ({ useStudioStore: (sel: (s: typeof store) => unknown) => sel(store) }));
vi.mock('@/lib/analytics', async (orig) => ({ ...(await orig<typeof import('@/lib/analytics')>()), analytics: { track } }));
vi.mock('@/lib/studio/telemetry', () => ({ studioHost: () => 'mm', editSummary: { increment: vi.fn() } }));
vi.mock('./voiceover-recorder', () => ({ default: () => null }));

import RecordMenu from './record-menu';
import { usePendingStudioRecording } from '@/lib/recorder/pendingStudioRecording';

beforeEach(() => {
  upload.mockReset();
  track.mockReset();
  store.assetsLoaded = false;
  usePendingStudioRecording.setState({ file: null });
});
afterEach(cleanup);

describe('RecordMenu: a recording sent from /tools/recorder', () => {
  it('waits for the bin, then uploads it once as an asset', () => {
    const file = new File(['x'], 'Screen recording 2026-12-10 04.10.00.webm', { type: 'video/webm' });
    usePendingStudioRecording.getState().set(file);
    const { rerender } = render(<RecordMenu projectId="p1" />);
    expect(upload).not.toHaveBeenCalled();
    store.assetsLoaded = true;
    act(() => rerender(<RecordMenu projectId="p1" />));
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload).toHaveBeenCalledWith(file);
    expect(track).toHaveBeenCalledWith('studio_media_imported', expect.objectContaining({ kind: 'video', batchBucket: '1' }), { feature: 'studio' });
    expect(usePendingStudioRecording.getState().file).toBeNull();
    act(() => rerender(<RecordMenu projectId="p1" />));
    expect(upload).toHaveBeenCalledTimes(1);
  });
});
