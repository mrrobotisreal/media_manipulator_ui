import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import en from '@/i18n/locales/en-us/interface/components.json';
import { describe as describeResult, type DescribableJob } from '@/lib/results/describe';
import { resetResultBlobCache } from '@/lib/results/useResultBlob';
import { resetDownloadStatusesForTests } from '@/lib/results/downloadController';
import { ResultPanel, resetPreviewedForTests } from './result-panel';

const h = vi.hoisted(() => ({
  fetchPreview: vi.fn(),
  save: vi.fn(),
  track: vi.fn(),
  analyticsTrack: vi.fn(),
}));

vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({
    t: (key: string, opts?: Record<string, string>) => {
      const found = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);
      const text = typeof found === 'string' ? found : key;
      return text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => opts?.[k] ?? '');
    },
    formatFileSize: (n: number) => `${n} B`,
    formatNumber: (v: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat('en-US', o).format(v),
    formatDate: () => 'Dec 9, 2026',
    formatTime: () => '9:00 AM',
  }),
}));
vi.mock('@/lib/analytics', async () => {
  const actual = await vi.importActual<typeof import('@/lib/analytics')>('@/lib/analytics');
  return {
    ...actual,
    analytics: { track: h.analyticsTrack },
    useToolAnalytics: () => ({ track: h.track, toolSlug: 'compress-image', setMediaKind: () => undefined }),
  };
});
vi.mock('@/lib/results/previewFetch', () => ({ fetchResultPreview: h.fetchPreview }));
vi.mock('@/lib/results/save', () => ({ saveBlobToDisk: h.save }));
vi.mock('@/components/metadata/metadata-strip', () => ({ MetadataStrip: () => null }));

const file = (bytes: number, name = 'photo.png', type = 'image/png') => new File([new Uint8Array(bytes)], name, { type });
const job = (over: Partial<DescribableJob> = {}): DescribableJob => ({ id: `job-${Math.random().toString(36).slice(2)}`, resultFileName: 'photo_converted.png', ...over });
const sizeLine = () => screen.queryByTestId('result-size');

describe('ResultPanel size line (MM182)', () => {
  beforeEach(() => {
    let n = 0;
    Object.assign(URL, { createObjectURL: vi.fn(() => `blob:fake-${++n}`), revokeObjectURL: vi.fn() });
    HTMLMediaElement.prototype.load = vi.fn();
    h.fetchPreview.mockReset();
    h.fetchPreview.mockResolvedValue(new Blob([new Uint8Array(10)]));
    h.save.mockReset();
    h.track.mockReset();
    h.analyticsTrack.mockReset();
  });
  afterEach(() => {
    cleanup();
    resetResultBlobCache();
    resetPreviewedForTests();
    resetDownloadStatusesForTests();
  });

  it('smaller: a compression leads with the saving, accented', async () => {
    const d = describeResult({ job: job({ resultSizeBytes: 1_000 }), originalFile: file(4_000), task: 'compress_image' });
    render(<ResultPanel descriptor={d} />);
    const line = sizeLine()!;
    expect(line.textContent).toBe('Size4000 B to 1000 B, 75% smaller');
    expect(line.getAttribute('data-size-summary')).toBe('smaller');
    expect(line.querySelector('.text-data')).toBeTruthy();
    expect(screen.queryByTestId('result-size-hint')).toBeNull();
    // Never a negative "saved".
    expect(line.textContent).not.toMatch(/-|−/);
  });

  it('smaller on a plain conversion: the two sizes, no percentage', () => {
    const d = describeResult({ job: job({ resultSizeBytes: 1_000 }), originalFile: file(4_000), task: 'png_to_jpg' });
    render(<ResultPanel descriptor={d} />);
    expect(sizeLine()!.textContent).toBe('Size4000 B to 1000 B');
    expect(sizeLine()!.querySelector('.text-data')).toBeNull();
  });

  it('larger: says so, and a compression suggests a lower quality', () => {
    const d = describeResult({ job: job({ resultSizeBytes: 5_000 }), originalFile: file(4_000), task: 'compress_image' });
    render(<ResultPanel descriptor={d} />);
    expect(sizeLine()!.textContent).toBe('Size4000 B to 5000 B, larger than the original');
    expect(screen.getByTestId('result-size-hint').textContent).toBe('Try a lower quality setting for a smaller file.');
  });

  it('larger on a plain conversion: no quality hint', () => {
    const d = describeResult({ job: job({ resultSizeBytes: 5_000 }), originalFile: file(4_000), task: 'jpg_to_png' });
    render(<ResultPanel descriptor={d} />);
    expect(sizeLine()!.textContent).toBe('Size4000 B to 5000 B, larger than the original');
    expect(screen.queryByTestId('result-size-hint')).toBeNull();
  });

  it('equal: the two sizes and, on a compression, the hint (no "0% smaller")', () => {
    const d = describeResult({ job: job({ resultSizeBytes: 4_000 }), originalFile: file(4_000), task: 'compress_image' });
    render(<ResultPanel descriptor={d} />);
    expect(sizeLine()!.textContent).toBe('Size4000 B to 4000 B');
    expect(sizeLine()!.textContent).not.toContain('%');
    expect(screen.getByTestId('result-size-hint')).toBeTruthy();
  });

  it('missing field with a blob: the loaded result bytes stand in (older job, API not yet deployed)', async () => {
    h.fetchPreview.mockResolvedValue(new Blob([new Uint8Array(1_500)]));
    const d = describeResult({ job: job(), originalFile: file(6_000), task: 'compress_image' });
    expect(d.sizeBytes).toBeUndefined();
    render(<ResultPanel descriptor={d} />);
    await waitFor(() => expect(sizeLine()?.textContent).toBe('Size6000 B to 1500 B, 75% smaller'));
    // The image compare's own result stat reads the same number.
    await waitFor(() => expect(screen.getByTestId('image-compare-stats').textContent).toContain('1500 B (−75%)'));
  });

  it('missing field without a blob: no size line at all', async () => {
    const d = describeResult({ job: job({ resultFileName: 'pages.xyz' }), originalFile: file(6_000) });
    render(<ResultPanel descriptor={d} />);
    await waitFor(() => expect(screen.getByTestId('result-stage').textContent).toContain('pages.xyz'));
    expect(sizeLine()).toBeNull();
    expect(h.fetchPreview).not.toHaveBeenCalled();
  });

  it('history result (original unknown): the result size only', () => {
    const d = describeResult({ job: job({ resultSizeBytes: 2_048 }), task: 'compress_image' });
    render(<ResultPanel descriptor={d} surface="history" />);
    expect(sizeLine()!.textContent).toBe('Size2048 B');
    expect(sizeLine()!.getAttribute('data-size-summary')).toBe('resultOnly');
    expect(screen.queryByTestId('result-size-hint')).toBeNull();
  });

  it('home history keeps the original size beside its object URL', () => {
    const d = describeResult({
      job: job({ resultSizeBytes: 250 }),
      original: { file: null, objectUrl: 'blob:orig', fileName: 'clip.mp4', sizeBytes: 1_000, kind: 'video' },
    });
    render(<ResultPanel descriptor={d} surface="home" />);
    expect(sizeLine()!.textContent).toBe('Size1000 B to 250 B');
  });

  it('the size shown equals the downloaded file (fixture)', async () => {
    const bytes = readFileSync(join(process.cwd(), 'lib/photo/fixtures/images/photo.png'));
    const fixture = new Blob([new Uint8Array(bytes)], { type: 'image/png' });
    h.fetchPreview.mockResolvedValue(fixture);
    // resultSizeBytes is what the API now stats from the same file it serves (Go:
    // TestProcessConversionRecordsResultSize); the page loads those bytes for the viewer.
    const d = describeResult({ job: job({ resultSizeBytes: bytes.byteLength }), originalFile: file(bytes.byteLength * 2), task: 'compress_image' });
    render(<ResultPanel descriptor={d} />);
    await waitFor(() => expect(screen.getByTestId('image-compare-stats').textContent).toContain(`${bytes.byteLength} B`));
    expect(sizeLine()!.textContent).toBe(`Size${bytes.byteLength * 2} B to ${bytes.byteLength} B, 50% smaller`);

    fireEvent.click(screen.getByRole('button', { name: /^Download$/ }));
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1));
    const saved = h.save.mock.calls[0][0] as Blob;
    expect(saved.size).toBe(bytes.byteLength);
    const completed = h.track.mock.calls.find((c) => c[0] === 'download_completed');
    expect(completed?.[1].size_bytes).toBe(bytes.byteLength);
  });
});
