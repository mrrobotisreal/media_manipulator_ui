import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import forms from '@/i18n/locales/en-us/interface/forms.json';
import panels from '@/i18n/locales/en-us/interface/panels.json';
import core from '@/i18n/locales/en-us/interface/_core.json';
import type { ImageFormPresets } from '@/components/embedded-tool-panel';

// MM185: the compress-image page aims at a size in KB for JPG and WebP. Chips set it, PNG gets a
// note, a file already under it is stopped, and the request carries targetSizeBytes and the tags.

const h = vi.hoisted(() => ({ track: vi.fn() }));
const strings = { ...forms, ...panels, ...core };

vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const k = key.replace(/^interface:/, '');
      const found = k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown> | undefined)?.[p], strings);
      const text = typeof found === 'string' ? found : key;
      return text.replace(/\{\{(\w+)\}\}/g, (_, n: string) => String(opts?.[n] ?? ''));
    },
    formatNumber: (n: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat('en-US', o).format(n),
  }),
}));
vi.mock('@/lib/analytics', async (orig) => ({
  ...(await orig<typeof import('@/lib/analytics')>()),
  useToolAnalytics: () => ({ track: h.track, setMediaKind: vi.fn() }),
}));
vi.mock('react-i18next', () => ({ Trans: ({ i18nKey }: { i18nKey: string }) => <>{i18nKey}</> }));
vi.mock('@/components/info-tooltip', () => ({ default: () => null }));
vi.mock('@/lib/useDetectFaces', () => ({ default: () => ({ mutateAsync: vi.fn(), reset: vi.fn(), isPending: false }) }));
vi.mock('@/components/image-crop-modal', () => ({ default: () => null }));
vi.mock('@/components/remove-object-overlay', () => ({ default: () => null }));
vi.mock('@/components/face-selection-overlay', () => ({ default: () => null }));

import ImageConversionForm from '@/components/image-conversion-form';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const presets: ImageFormPresets = { defaultOutputFormat: 'jpg', targetSize: true };
const photo = (size: number) => Object.defineProperty(new File(['x'], 'photo.jpg', { type: 'image/jpeg' }), 'size', { value: size });
const chip = (name: string) => screen.getByRole('radio', { name });
const sizeInput = () => screen.getByTestId('image-target-field').querySelector('input') as HTMLInputElement;
const formatSelect = () => screen.getByDisplayValue(/^(JPG|PNG|WebP)$/) as HTMLSelectElement;

async function submit() {
  await act(async () => {
    fireEvent.submit(document.querySelector('form')!);
  });
}

describe('MM185: image target size', () => {
  it('only the compress-image page shows the field', () => {
    render(<ImageConversionForm onSubmit={vi.fn()} isLoading={false} presets={{ defaultOutputFormat: 'jpg' }} />);
    expect(screen.queryByTestId('image-target')).toBeNull();
  });

  it('a chip sets the KB, disables the quality number and sends targetSizeBytes with its preset', async () => {
    const onSubmit = vi.fn();
    render(<ImageConversionForm onSubmit={onSubmit} isLoading={false} presets={presets} file={photo(900_000)} />);
    fireEvent.click(chip('100 KB'));
    await waitFor(() => expect(sizeInput().value).toBe('100'));
    expect(chip('100 KB').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText(panels.compressTarget.image.qualityByTarget)).toBeTruthy();
    await submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    const [data, compress] = onSubmit.mock.calls.at(-1)!;
    expect(data.targetSizeBytes).toBe(100_000);
    expect(compress).toEqual({ compress_mode: 'target_size', target_size_bytes: 100_000, target_preset: '100kb' });
  });

  it('a typed size is custom; an empty field compresses by quality', async () => {
    const onSubmit = vi.fn();
    render(<ImageConversionForm onSubmit={onSubmit} isLoading={false} presets={presets} file={photo(900_000)} />);
    fireEvent.change(sizeInput(), { target: { value: '150' } });
    await submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][1]).toEqual({ compress_mode: 'target_size', target_size_bytes: 150_000, target_preset: 'custom' });
    fireEvent.change(sizeInput(), { target: { value: '' } });
    await submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
    expect(onSubmit.mock.calls[1][0].targetSizeBytes).toBeUndefined();
    expect(onSubmit.mock.calls[1][1]).toEqual({ compress_mode: 'quality' });
  });

  it('PNG output shows the JPG/WebP note and sends no target', async () => {
    const onSubmit = vi.fn();
    render(<ImageConversionForm onSubmit={onSubmit} isLoading={false} presets={presets} file={photo(900_000)} />);
    fireEvent.click(chip('200 KB'));
    fireEvent.change(formatSelect(), { target: { value: 'png' } });
    await screen.findByTestId('image-target-format');
    await submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0].targetSizeBytes).toBeUndefined();
    expect(onSubmit.mock.calls[0][1]).toEqual({ compress_mode: 'quality' });
  });

  it('a photo already under the target is stopped with file_rejected', async () => {
    const onSubmit = vi.fn();
    render(<ImageConversionForm onSubmit={onSubmit} isLoading={false} presets={presets} file={photo(40_000)} />);
    fireEvent.click(chip('50 KB'));
    await screen.findByTestId('target-already-under');
    await submit();
    await waitFor(() => expect(h.track).toHaveBeenCalled());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(h.track).toHaveBeenCalledWith(
      'file_rejected',
      expect.objectContaining({ reason: 'already_under_target', size_bytes: 40_000, limit_bytes: 50_000 }),
      expect.anything(),
    );
  });
});
