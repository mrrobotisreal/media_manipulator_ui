import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import en from '@/i18n/locales/en-us/interface/forms.json';
import { TOOL_PAGES } from '@/content/toolPages';
import type { ImageFormPresets } from '@/components/embedded-tool-panel';

// MM218: the background remover saves PNG, WebP or JPG; JPG shows a warning and a white/black
// choice, and the request carries the format and (for JPG only) the fill.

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
vi.mock('@/lib/useDetectFaces', () => ({ default: () => ({ mutateAsync: vi.fn(), reset: vi.fn(), isPending: false }) }));
vi.mock('@/components/image-crop-modal', () => ({ default: () => null }));
vi.mock('@/components/remove-object-overlay', () => ({ default: () => null }));
vi.mock('@/components/face-selection-overlay', () => ({ default: () => null }));

import ImageConversionForm from '@/components/image-conversion-form';

afterEach(cleanup);

const page = TOOL_PAGES.find((p) => p.slug === 'remove-background-from-image')!;
const e = page.embed;
const pagePresets: ImageFormPresets = {
  defaultOutputFormat: e.defaultOutputFormat as ImageFormPresets['defaultOutputFormat'],
  lockedOutputFormat: e.lockedOutputFormat as ImageFormPresets['lockedOutputFormat'],
  allowedOutputFormats: e.allowedOutputFormats,
  defaultAIImageOperation: e.defaultAIImageOperation,
  lockedAIImageOperation: e.lockedAIImageOperation,
};

const formatSelect = () => screen.getByDisplayValue(/^(PNG|WebP|JPG)$/) as HTMLSelectElement;
const optionsOf = (select: HTMLSelectElement) => [...select.options].map((o) => o.value);

async function submit(onSubmit: ReturnType<typeof vi.fn>) {
  await act(async () => {
    fireEvent.submit(document.querySelector('form')!);
  });
  await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  return onSubmit.mock.calls.at(-1)![0] as { format: string; ai: Record<string, unknown> };
}

describe('MM218: background remover formats on its tool page', () => {
  it('the page offers exactly PNG, WebP and JPG, starting on PNG, and is no longer locked', () => {
    expect(e.lockedOutputFormat).toBeUndefined();
    expect(e.allowedOutputFormats).toEqual(['png', 'webp', 'jpg']);
    expect(page.supportedFormats?.supportedOutputFormats).toEqual(['png', 'webp', 'jpg']);
    render(<ImageConversionForm onSubmit={vi.fn()} isLoading={false} presets={pagePresets} />);
    const select = formatSelect();
    expect(optionsOf(select)).toEqual(['png', 'webp', 'jpg']);
    expect(select.value).toBe('png');
    expect(select.disabled).toBe(false);
    // The AI note no longer says the format is skipped (it is honoured here).
    expect(screen.getByText(en.imageForm.ai.aiActiveNoteCutout)).toBeTruthy();
    expect(screen.queryByText(en.imageForm.ai.aiActiveNote)).toBeNull();
  });

  it('shows the warning and the colour choice only for JPG', async () => {
    render(<ImageConversionForm onSubmit={vi.fn()} isLoading={false} presets={pagePresets} />);
    const warning = en.imageForm.ai.background.jpgWarning;
    expect(screen.queryByText(warning)).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: en.imageForm.ai.background.fillLabel })).toBeNull();

    fireEvent.change(formatSelect(), { target: { value: 'webp' } });
    await waitFor(() => expect(formatSelect().value).toBe('webp'));
    expect(screen.queryByText(warning)).toBeNull();

    fireEvent.change(formatSelect(), { target: { value: 'jpg' } });
    await screen.findByText(warning);
    const group = screen.getByRole('radiogroup', { name: en.imageForm.ai.background.fillLabel });
    const radios = [...group.querySelectorAll('input[type="radio"]')] as HTMLInputElement[];
    expect(radios.map((r) => r.value)).toEqual(['white', 'black']);
    expect(radios.find((r) => r.checked)?.value).toBe('white');

    fireEvent.change(formatSelect(), { target: { value: 'png' } });
    await waitFor(() => expect(screen.queryByText(warning)).toBeNull());
  });

  it('a JPG request carries the format and the fill the visitor picked', async () => {
    const onSubmit = vi.fn();
    render(<ImageConversionForm onSubmit={onSubmit} isLoading={false} presets={pagePresets} />);
    fireEvent.change(formatSelect(), { target: { value: 'jpg' } });
    const black = (await screen.findByText(en.imageForm.ai.background.fill.black)).closest('label')!.querySelector('input')!;
    fireEvent.click(black);
    const data = await submit(onSubmit);
    expect(data.format).toBe('jpg');
    expect(data.ai).toMatchObject({ enabled: true, operation: 'remove_background', backgroundFill: 'black' });
  });

  it('a JPG request left on the default fill sends white', async () => {
    const onSubmit = vi.fn();
    render(<ImageConversionForm onSubmit={onSubmit} isLoading={false} presets={pagePresets} />);
    fireEvent.change(formatSelect(), { target: { value: 'jpg' } });
    await screen.findByText(en.imageForm.ai.background.jpgWarning);
    const data = await submit(onSubmit);
    expect(data.ai.backgroundFill).toBe('white');
  });

  it.each(['png', 'webp'])('a %s request carries the format and no fill', async (format) => {
    const onSubmit = vi.fn();
    render(<ImageConversionForm onSubmit={onSubmit} isLoading={false} presets={pagePresets} />);
    // Pick JPG and black first, then switch away: the fill must not leak into the request.
    fireEvent.change(formatSelect(), { target: { value: 'jpg' } });
    fireEvent.click((await screen.findByText(en.imageForm.ai.background.fill.black)).closest('label')!.querySelector('input')!);
    fireEvent.change(formatSelect(), { target: { value: format } });
    const data = await submit(onSubmit);
    expect(data.format).toBe(format);
    expect(data.ai.operation).toBe('remove_background');
    expect(data.ai).not.toHaveProperty('backgroundFill');
  });

  it('a Medi prefill opens on its cutout format and fill', async () => {
    const onSubmit = vi.fn();
    render(
      <ImageConversionForm
        onSubmit={onSubmit}
        isLoading={false}
        presets={{ ...pagePresets, options: { format: 'jpg', backgroundFill: 'black' } }}
      />,
    );
    expect(formatSelect().value).toBe('jpg');
    await screen.findByText(en.imageForm.ai.background.jpgWarning);
    const data = await submit(onSubmit);
    expect(data).toMatchObject({ format: 'jpg', ai: { backgroundFill: 'black' } });
  });
});

describe('MM218: the generic image converter', () => {
  it('choosing Remove Background offers the three cutout formats and starts on PNG', async () => {
    render(<ImageConversionForm onSubmit={vi.fn()} isLoading={false} presets={{ defaultOutputFormat: 'jpg' }} />);
    const select = screen.getByDisplayValue('JPG') as HTMLSelectElement;
    expect(optionsOf(select)).toEqual(['jpg', 'png', 'webp', 'gif', 'avif', 'pdf', 'svg', 'ico']);
    fireEvent.change(screen.getByDisplayValue(en.imageForm.ai.operations.none), { target: { value: 'remove_background' } });
    await waitFor(() => expect(optionsOf(formatSelect())).toEqual(['png', 'webp', 'jpg']));
    expect(formatSelect().value).toBe('png');
  });

  it('AI Upscale still writes PNG', async () => {
    const onSubmit = vi.fn();
    render(<ImageConversionForm onSubmit={onSubmit} isLoading={false} presets={{ defaultOutputFormat: 'jpg' }} />);
    fireEvent.change(screen.getByDisplayValue(en.imageForm.ai.operations.none), { target: { value: 'ai_upscale' } });
    await waitFor(() => expect(formatSelect().value).toBe('png'));
    expect(screen.getByText(en.imageForm.ai.aiActiveNote)).toBeTruthy();
    const data = await submit(onSubmit);
    expect(data.format).toBe('png');
    expect(data.ai).not.toHaveProperty('backgroundFill');
  });
});
