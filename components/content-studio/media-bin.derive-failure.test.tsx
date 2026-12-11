import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render as rtlRender, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { createMmBackend } from '@/lib/studio/studioBackend';
import type { StudioAsset } from '@/lib/studioTypes';

// MM227: a failed AI derive leaves nothing in the bin. The API deletes the asset it
// created, so the watcher drops the entry and toasts; a failed upload ingest keeps
// its "Failed" card.
type JobOpts = { onComplete?: () => void; onError?: (msg: string) => void };
const watchers = new Map<string, JobOpts>();
const toastError = vi.fn();

vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({ t: (k: string) => k, formatReadableDuration: () => '0:03', language: { code: 'en-US' } }),
}));
vi.mock('@/lib/studio/studioBackendProvider', () => ({ useStudioBackend: () => createMmBackend() }));
vi.mock('@/lib/analytics', async (orig) => ({
  ...(await orig<typeof import('@/lib/analytics')>()),
  analytics: { track: vi.fn() },
}));
vi.mock('@dnd-kit/core', () => ({
  useDraggable: () => ({ attributes: {}, listeners: {}, setNodeRef: () => {}, isDragging: false }),
  useDroppable: () => ({ setNodeRef: () => {}, isOver: false }),
}));
vi.mock('./record-menu', () => ({ default: () => null }));
vi.mock('@/lib/useStudioJob', () => ({
  useStudioJobProgress: (jobId: string | null, opts: JobOpts) => {
    if (jobId) watchers.set(jobId, opts);
    return null;
  },
}));
vi.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => toastError(...a), success: vi.fn(), loading: vi.fn() } }));

import { useStudioStore } from '@/lib/studioStore';
import MediaBin from './media-bin';

const asset = (id: string, name: string): StudioAsset => ({
  id, projectId: 'p1', originalFileName: name, s3KeyOriginal: `${id}.wav`, mediaKind: 'audio',
  durationSeconds: 3, hasAudio: true, probeJson: {}, createdAt: new Date().toISOString(),
});

const render = (ui: ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_DEPLOY_ROLE', '');
  watchers.clear();
  toastError.mockClear();
  useStudioStore.getState().setAssets([]);
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  useStudioStore.getState().setAssets([]);
});

describe('MediaBin: failed AI derive (MM227)', () => {
  it('drops the derived entry and toasts when its job fails', () => {
    useStudioStore.getState().upsertAsset({
      asset: asset('d1', 'Song — music'), status: 'processing', jobId: 'job-d1', uploadProgress: 100, origin: 'derive',
    });
    render(<MediaBin projectId="p1" />);
    expect(screen.getByText('Song — music')).toBeTruthy();
    act(() => watchers.get('job-d1')!.onError!('unsupported demucs mode'));
    expect(useStudioStore.getState().assets.d1).toBeUndefined();
    expect(screen.queryByText('Song — music')).toBeNull();
    expect(toastError).toHaveBeenCalledWith('error:toasts.audioProcessingFailed', { description: 'toasts.deriveNothingAdded' });
  });

  it('keeps a failed upload ingest as "Failed" (no toast, entry stays)', () => {
    useStudioStore.getState().upsertAsset({ asset: asset('u1', 'take.wav'), status: 'processing', jobId: 'job-u1', uploadProgress: 100 });
    render(<MediaBin projectId="p1" />);
    act(() => watchers.get('job-u1')!.onError!('audio proxy: ffmpeg exit 1'));
    expect(useStudioStore.getState().assets.u1?.status).toBe('failed');
    expect(screen.getByText('contentStudio.mediaBin.failed')).toBeTruthy();
    expect(toastError).not.toHaveBeenCalled();
  });

  it('a derive that succeeds becomes ready and stays', () => {
    useStudioStore.getState().upsertAsset({
      asset: asset('d2', 'Song — vocals'), status: 'processing', jobId: 'job-d2', uploadProgress: 100, origin: 'derive',
    });
    render(<MediaBin projectId="p1" />);
    act(() => watchers.get('job-d2')!.onComplete!());
    expect(useStudioStore.getState().assets.d2?.status).toBe('ready');
    expect(toastError).not.toHaveBeenCalled();
  });
});
