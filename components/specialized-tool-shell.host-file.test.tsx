/**
 * The home converter runs Extract audio and Compress on the file it already holds: the shell
 * takes that file (`initialFile`), skips its own dropzone / file row / quota chip, and the
 * panels submit exactly what their /tools pages submit.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import panels from '@/i18n/locales/en-us/interface/panels.json';

const h = vi.hoisted(() => ({ specialized: vi.fn(), convert: vi.fn() }));

vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({
    t: (key: string) => {
      const found = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], panels);
      return typeof found === 'string' ? found : key;
    },
    formatFileSize: (n: number) => `${n} B`,
    formatNumber: (n: number) => String(n),
    language: { code: 'en-US' },
  }),
}));
vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => null }));
vi.mock('@/lib/reviews/pageGuard', () => ({ useReviewPageGuard: () => undefined }));
vi.mock('@/components/quota-chip', () => ({ QuotaChip: () => <div data-testid="quota-chip" /> }));
vi.mock('@/components/results/result-panel', () => ({ ResultPanel: () => null }));
vi.mock('@/components/feedback/failed-job-feedback', () => ({ FailedJobFeedback: () => null }));
vi.mock('@/lib/useGetJobStatus', () => ({ default: () => ({ data: undefined }) }));
vi.mock('@/lib/analytics', () => ({
  EVENTS: new Proxy({}, { get: (_t, k) => String(k) }),
  normalizeMediaKind: (k: string) => k,
  safeFileExtension: (n: string) => n.slice(n.lastIndexOf('.') + 1),
  trackFileChoice: vi.fn(),
  useToolAnalytics: () => ({ track: vi.fn(), setMediaKind: vi.fn() }),
}));
vi.mock('@/lib/useSpecializedMediaTool', () => ({
  default: () => ({ mutate: h.specialized, isPending: false, uploadProgress: 0 }),
}));
vi.mock('@/lib/useConvertFile', () => ({
  default: () => ({ mutate: h.convert, isPending: false, uploadProgress: 0 }),
}));

import ExtractAudioPanel from './extract-audio-panel';
import VideoCompressorPanel from './video-compressor-panel';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const clip = () => new File(['x'], 'clip.mov', { type: 'video/quicktime' });

describe('specialized panels with a host-chosen file', () => {
  it('extract audio: no dropzone, no file row, no quota chip; submits the chosen file', () => {
    const file = clip();
    render(<ExtractAudioPanel file={file} />);
    expect(screen.queryByText(panels.specializedToolShell.selectFile)).toBeNull();
    expect(screen.queryByLabelText(panels.specializedToolShell.removeFile)).toBeNull();
    expect(screen.queryByTestId('quota-chip')).toBeNull();

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'wav' } });
    fireEvent.click(screen.getByRole('button', { name: panels.extractAudio.submit }));
    expect(h.specialized).toHaveBeenCalledWith({ file, options: { mode: 'extract_audio', format: 'wav' } });
  });

  it('compress: submits the compressor request for the chosen file', () => {
    const file = clip();
    render(<VideoCompressorPanel file={file} />);
    expect(screen.queryByText(panels.specializedToolShell.selectFile)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: panels.videoCompressor.submit }));
    expect(h.convert).toHaveBeenCalledTimes(1);
    const { file: sent, options } = h.convert.mock.calls[0][0];
    expect(sent).toBe(file);
    expect(options).toMatchObject({ format: 'mp4', crf: 26, videoCodec: 'h264', stripAudio: false });
  });

  it('without a host file the /tools pages keep their dropzone and quota chip', () => {
    render(<ExtractAudioPanel />);
    expect(screen.getByText(panels.specializedToolShell.selectFile)).toBeTruthy();
    expect(screen.getByTestId('quota-chip')).toBeTruthy();
  });
});
