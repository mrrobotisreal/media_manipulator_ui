import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import en from '@/i18n/locales/en-us/interface/forms.json';
import { TOOL_PAGES } from '@/content/toolPages';
import { encodeOptions } from '@/lib/assistant/toolOptions/codec';
import { optionsSpecForTool, specInputOf } from '@/lib/assistant/toolOptions/registry';
import { readDeepLinkOptions } from '@/lib/assistant/toolOptions/useDeepLink';

vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({
    t: (key: string, opts?: Record<string, string | number>) => {
      const k = key.replace(/^interface:/, '');
      const found = k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown> | undefined)?.[p], en);
      const text = typeof found === 'string' ? found : key;
      return text.replace(/\{\{(\w+)\}\}/g, (_, n: string) => String(opts?.[n] ?? ''));
    },
    formatDuration: () => '',
    formatFileSize: (n: number) => `${Math.round(n / (1024 * 1024))} MB`,
  }),
}));
vi.mock('react-i18next', () => ({ Trans: ({ i18nKey }: { i18nKey: string }) => <>{i18nKey}</> }));
vi.mock('@/components/conversion-options', () => ({ default: () => null }));
vi.mock('@/components/advanced-audio-effects', () => ({ default: () => null }));
vi.mock('@/components/media-trim-modal', () => ({ default: () => null }));
vi.mock('@/components/info-tooltip', () => ({ default: () => null }));

const features = vi.hoisted(() => ({ stems6: false }));
vi.mock('@/lib/features/api', () => ({
  fetchPublicFeatures: async () => ({ reviews: false, feedback: false, stems6: features.stems6 }),
}));

import AudioConversionForm from './audio-conversion-form';
import type { AudioFormPresets } from './embedded-tool-panel';

afterEach(cleanup);
beforeEach(() => { features.stems6 = false; });

const page = TOOL_PAGES.find((t) => t.slug === 'remove-vocals-from-song')!;
const pagePresets = (options?: AudioFormPresets['options']): AudioFormPresets => ({
  aiOperation: 'remove_vocals',
  hideOperationSelect: true,
  vocalModes: true,
  stemFormat: 'auto',
  options,
});

const renderForm = (presets: AudioFormPresets) => {
  const onSubmit = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AudioConversionForm onSubmit={onSubmit} isLoading={false} presets={presets} fileName="Song.mp3" fileType="audio/mpeg" />
    </QueryClientProvider>,
  );
  return {
    go: async () => {
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: en.audioForm.submit })); });
      await waitFor(() => expect(onSubmit).toHaveBeenCalled());
      return onSubmit.mock.calls[0][0];
    },
  };
};

const modes = en.audioForm.vocalModes;
const countRadios = () =>
  Array.from(screen.getByTestId('stem-count').querySelectorAll('input[type="radio"]')).map((r) => (r as HTMLInputElement).value);

describe('MM201 vocal remover page: three modes', () => {
  it('the page preset turns the modes on, and opens on Remove vocals', async () => {
    expect(page.embed.preset).toMatchObject({ kind: 'audio', aiOperation: 'remove_vocals', vocalModes: true, format: 'auto' });
    const { go } = renderForm(pagePresets());
    expect((screen.getByRole('radio', { name: new RegExp(modes.modes.remove.label) }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByTestId('stem-count')).toBeNull();
    const data = await go();
    expect(data.ai).toMatchObject({ enabled: true, operation: 'remove_vocals' });
    expect(data.ai.stems).toBeUndefined();
    expect(data.format).toBe('auto');
  });

  it('Isolate vocals submits isolate_vocals', async () => {
    const { go } = renderForm(pagePresets());
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(modes.modes.isolate.label) }));
    const data = await go();
    expect(data.ai).toMatchObject({ enabled: true, operation: 'isolate_vocals' });
  });

  it('Split into stems: 4 by default, says what each stem holds, one job, and submits split_stems with the count and the format', async () => {
    const { go } = renderForm(pagePresets());
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(modes.modes.split.label) }));
    expect(screen.getByTestId('stem-count-holds').textContent).toBe('4 files: vocals, drums, bass, other.');
    expect(screen.getByText(modes.estimateNote)).toBeTruthy();
    expect(screen.getByText(modes.oneJob)).toBeTruthy();
    // The stem "Output format" stays: every stem in the ZIP uses it.
    fireEvent.change(screen.getByTestId('stem-format').querySelector('select')!, { target: { value: 'flac' } });
    const data = await go();
    expect(data.ai).toMatchObject({ enabled: true, operation: 'split_stems', stems: 4 });
    expect(data.format).toBe('flac');
  });

  it('2 stems names vocals and instrumental', async () => {
    const { go } = renderForm(pagePresets());
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(modes.modes.split.label) }));
    fireEvent.click(screen.getByRole('radio', { name: '2' }));
    expect(screen.getByTestId('stem-count-holds').textContent).toBe('2 files: vocals, instrumental.');
    expect(screen.getByText(modes.twoNote)).toBeTruthy();
    const data = await go();
    expect(data.ai).toMatchObject({ operation: 'split_stems', stems: 2 });
  });

  it('6 is not offered while the server has it off', async () => {
    renderForm(pagePresets());
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(modes.modes.split.label) }));
    // Give the features query time to settle.
    await act(async () => { await Promise.resolve(); });
    expect(countRadios()).toEqual(['2', '4']);
  });

  it('6 is offered when GET /api/features says stems6, with the piano warning', async () => {
    features.stems6 = true;
    const { go } = renderForm(pagePresets());
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(modes.modes.split.label) }));
    await waitFor(() => expect(countRadios()).toEqual(['2', '4', '6']));
    fireEvent.click(screen.getByRole('radio', { name: '6' }));
    expect(screen.getByTestId('stem-count-holds').textContent).toBe('6 files: vocals, drums, bass, guitar, piano, other.');
    expect(screen.getByTestId('stem-six-note').textContent).toBe(modes.sixNote);
    const data = await go();
    expect(data.ai).toMatchObject({ operation: 'split_stems', stems: 6 });
  });
});

describe('MM201 deep link: mode, count and format', () => {
  const spec = optionsSpecForTool(page);
  const input = specInputOf(page);

  it('the page schema accepts the mode, the count and the format, and refuses a bad count', () => {
    const ok = encodeOptions({ vocalMode: 'split', stems: 2, stemFormat: 'wav' });
    expect(readDeepLinkOptions(`?o=${ok}`, input)).toEqual({ vocalMode: 'split', stems: 2, stemFormat: 'wav' });
    expect(readDeepLinkOptions(`?o=${encodeOptions({ vocalMode: 'split', stems: 3 })}`, input)).toBeUndefined();
    expect(readDeepLinkOptions(`?o=${encodeOptions({ vocalMode: 'karaoke' })}`, input)).toBeUndefined();
    expect(spec.kind === 'options' ? Object.keys(spec.schema.shape).sort() : []).toEqual(['stemFormat', 'stems', 'vocalMode']);
  });

  it('a link opens the split with its count and format (the format is no longer dropped)', async () => {
    const options = readDeepLinkOptions(`?o=${encodeOptions({ vocalMode: 'split', stems: 2, stemFormat: 'wav' })}`, input);
    const { go } = renderForm(pagePresets(options));
    expect((screen.getByRole('radio', { name: new RegExp(modes.modes.split.label) }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('radio', { name: '2' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByTestId('stem-format').querySelector('select') as HTMLSelectElement).value).toBe('wav');
    const data = await go();
    expect(data.ai).toMatchObject({ operation: 'split_stems', stems: 2 });
    expect(data.format).toBe('wav');
  });

  it('a linked 6 becomes 4 while six stems is off', async () => {
    const options = readDeepLinkOptions(`?o=${encodeOptions({ vocalMode: 'split', stems: 6 })}`, input);
    const { go } = renderForm(pagePresets(options));
    const data = await go();
    expect(data.ai).toMatchObject({ operation: 'split_stems', stems: 4 });
  });

  it('a format-only link on Remove vocals is kept too', async () => {
    const options = readDeepLinkOptions(`?o=${encodeOptions({ stemFormat: 'flac' })}`, input);
    const { go } = renderForm(pagePresets(options));
    const data = await go();
    expect(data.ai).toMatchObject({ operation: 'remove_vocals' });
    expect(data.format).toBe('flac');
  });
});
