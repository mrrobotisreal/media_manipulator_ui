import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import en from '@/i18n/locales/en-us/interface/forms.json';
import { DeepLinkContext, readDeepLinkOptions } from '@/lib/assistant/toolOptions/useDeepLink';
import { encodeOptions } from '@/lib/assistant/toolOptions/codec';
import { optionsSpecForTool, specInputOf } from '@/lib/assistant/toolOptions/registry';
import { TOOL_PAGES } from '@/content/toolPages';
import type { OptionValues } from '@/lib/assistant/toolOptions/codec';

// MM200: "Label speakers" and "Number of speakers" show only while GET /api/features says
// `speakers`; "Word timings (JSON)" shows with the JSON format; a ?o= link fills all three.

const h = vi.hoisted(() => ({ features: vi.fn() }));
vi.mock('@/lib/features/api', () => ({ fetchPublicFeatures: h.features }));
vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const k = key.replace(/^interface:/, '');
      const found = k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown> | undefined)?.[p], en);
      const text = typeof found === 'string' ? found : key;
      return text.replace(/\{\{(\w+)\}\}/g, (_, n: string) => String(opts?.[n] ?? ''));
    },
  }),
}));
vi.mock('react-i18next', () => ({ Trans: ({ i18nKey }: { i18nKey: string }) => <>{i18nKey}</> }));
vi.mock('@/components/info-tooltip', () => ({ default: () => null }));

import TranscribeForm from '@/components/transcribe-form';

afterEach(() => {
  cleanup();
  h.features.mockReset();
});

const switchOn = (on: boolean) => h.features.mockResolvedValue({ reviews: false, feedback: false, speakers: on });

function renderForm(onSubmit = vi.fn(), link?: OptionValues) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <DeepLinkContext.Provider value={link}>
        <TranscribeForm mediaKind="audio" isLoading={false} onSubmit={onSubmit} />
      </DeepLinkContext.Provider>
    </QueryClientProvider>,
  );
  return onSubmit;
}

async function submit(onSubmit: ReturnType<typeof vi.fn>) {
  await act(async () => {
    fireEvent.submit(document.querySelector('form')!);
  });
  return onSubmit.mock.calls.at(-1)![0];
}

const pickFormat = (label: RegExp) => fireEvent.click(screen.getByRole('radio', { name: label }));

describe('MM200: speaker labels on the transcription form', () => {
  it('is hidden when the endpoint says off, and the request carries nothing about speakers', async () => {
    switchOn(false);
    const onSubmit = renderForm();
    await waitFor(() => expect(h.features).toHaveBeenCalled());
    expect(screen.queryByLabelText(/Label speakers/)).toBeNull();
    expect(screen.queryByText('Number of speakers')).toBeNull();
    expect(await submit(onSubmit)).toEqual({ mode: 'transcribe', format: 'vtt', language: undefined });
  });

  it('is hidden when the API has no features endpoint or it fails', async () => {
    h.features.mockResolvedValue(null);
    renderForm();
    await waitFor(() => expect(h.features).toHaveBeenCalled());
    expect(screen.queryByLabelText(/Label speakers/)).toBeNull();
    cleanup();
    h.features.mockRejectedValue(new Error('offline'));
    renderForm();
    await waitFor(() => expect(h.features).toHaveBeenCalledTimes(2));
    expect(screen.queryByLabelText(/Label speakers/)).toBeNull();
  });

  it('shows when the endpoint says on; ticking it adds Number of speakers (automatic by default)', async () => {
    switchOn(true);
    const onSubmit = renderForm();
    const box = await screen.findByLabelText(/Label speakers/);
    expect(screen.queryByLabelText('Number of speakers')).toBeNull();
    fireEvent.click(box);
    const count = screen.getByLabelText('Number of speakers') as HTMLSelectElement;
    expect([...count.options].map((o) => o.value)).toEqual(['auto', '2', '3', '4', '5', '6', '7', '8']);
    expect(await submit(onSubmit)).toEqual({ mode: 'transcribe', format: 'vtt', language: undefined, speakers: true });
    fireEvent.change(count, { target: { value: '3' } });
    expect(await submit(onSubmit)).toEqual({ mode: 'transcribe', format: 'vtt', language: undefined, speakers: true, speakerCount: 3 });
  });

  it('Word timings (JSON) shows only with the JSON format and is sent only with it', async () => {
    switchOn(false);
    const onSubmit = renderForm();
    await waitFor(() => expect(h.features).toHaveBeenCalled());
    expect(screen.queryByLabelText(/Word timings/)).toBeNull();
    pickFormat(/Structured JSON/);
    fireEvent.click(screen.getByLabelText(/Word timings \(JSON\)/));
    expect(await submit(onSubmit)).toEqual({ mode: 'transcribe', format: 'json', language: undefined, wordTimings: true });
    pickFormat(/Plain Text/);
    expect(await submit(onSubmit)).toEqual({ mode: 'transcribe', format: 'txt', language: undefined });
  });

  it('a deep link carries speakers, the count and word timings', async () => {
    switchOn(true);
    const page = TOOL_PAGES.find((p) => p.slug === 'transcribe-video')!;
    const spec = optionsSpecForTool(page);
    const search = `?o=${encodeOptions({ format: 'json', speakers: true, speakerCount: 4, wordTimings: true })}`;
    const link = readDeepLinkOptions(search, specInputOf(page));
    expect(spec.kind).toBe('options');
    expect(link).toEqual({ format: 'json', speakers: true, speakerCount: 4, wordTimings: true });
    const onSubmit = renderForm(vi.fn(), link);
    expect(((await screen.findByLabelText(/Label speakers/)) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Number of speakers') as HTMLSelectElement).value).toBe('4');
    expect((screen.getByLabelText(/Word timings/) as HTMLInputElement).checked).toBe(true);
    expect(await submit(onSubmit)).toEqual({ mode: 'transcribe', format: 'json', language: undefined, speakers: true, speakerCount: 4, wordTimings: true });
  });

  it('a deep link asking for speakers while the switch is off sends nothing about speakers', async () => {
    switchOn(false);
    const onSubmit = renderForm(vi.fn(), { speakers: true, speakerCount: 2 });
    await waitFor(() => expect(h.features).toHaveBeenCalled());
    expect(await submit(onSubmit)).toEqual({ mode: 'transcribe', format: 'vtt', language: undefined });
  });
});
