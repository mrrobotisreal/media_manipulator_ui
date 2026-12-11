import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import en from '@/i18n/locales/en-us/interface/forms.json';
import { TOOL_PAGES } from '@/content/toolPages';
import type { ImageFormPresets } from '@/components/embedded-tool-panel';
import { encodeOptions } from '@/lib/assistant/toolOptions/codec';
import { optionsSpecForTool, specInputOf } from '@/lib/assistant/toolOptions/registry';
import { readDeepLinkOptions } from '@/lib/assistant/toolOptions/useDeepLink';

// MM195: the upscaler offers 8x only while GET /api/features says `upscale8x`, and greys out any
// size whose result would pass `upscaleMaxOutputPixels` for the chosen image, with the reason.

vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const k = key.replace(/^interface:/, '');
      const found = k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown> | undefined)?.[p], en);
      const text = typeof found === 'string' ? found : key;
      return text.replace(/\{\{(\w+)\}\}/g, (_, n: string) => String(opts?.[n] ?? ''));
    },
    formatNumber: (n: number) => String(n),
  }),
}));
vi.mock('react-i18next', () => ({ Trans: ({ i18nKey }: { i18nKey: string }) => <>{i18nKey}</> }));
vi.mock('@/components/info-tooltip', () => ({ default: () => null }));
vi.mock('@/lib/useDetectFaces', () => ({ default: () => ({ mutateAsync: vi.fn(), reset: vi.fn(), isPending: false }) }));
vi.mock('@/components/image-crop-modal', () => ({ default: () => null }));
vi.mock('@/components/remove-object-overlay', () => ({ default: () => null }));
vi.mock('@/components/face-selection-overlay', () => ({ default: () => null }));

const h = vi.hoisted(() => ({
  features: null as null | Record<string, unknown>,
  size: null as null | { width: number; height: number },
}));
vi.mock('@/lib/features/api', () => ({ fetchPublicFeatures: async () => h.features }));
vi.mock('@/lib/useImagePixelSize', () => ({ useImagePixelSize: (_url: string | undefined, enabled: boolean) => (enabled ? h.size : null) }));

import ImageConversionForm from '@/components/image-conversion-form';

const LIMIT = 67108864;
const featuresOn = (methods: Record<string, string> = { 'realesrgan-x4plus': 'x4x4half', 'realesrgan-x4plus-anime': 'x4x4half', 'realesr-animevideov3': 'x4x2' }) => ({
  reviews: false, feedback: false, stems6: false, speakers: false, connector: false,
  upscale8x: true, upscale8xMethod: methods, upscaleMaxOutputPixels: LIMIT,
});
const featuresOff = () => ({ ...featuresOn(), upscale8x: false, upscale8xMethod: {} });

afterEach(cleanup);
beforeEach(() => {
  h.features = featuresOff();
  h.size = { width: 640, height: 360 };
});

const page = TOOL_PAGES.find((p) => p.slug === 'ai-image-upscaler')!;
const presetsFor = (options?: ImageFormPresets['options']): ImageFormPresets => ({
  defaultOutputFormat: page.embed.defaultOutputFormat as ImageFormPresets['defaultOutputFormat'],
  defaultAIImageOperation: page.embed.defaultAIImageOperation,
  lockedAIImageOperation: page.embed.lockedAIImageOperation,
  options,
});

const up = en.imageForm.ai.upscale;
const group = () => screen.getByRole('radiogroup', { name: up.scaleLabel });
const radios = () => [...group().querySelectorAll('input[type="radio"]')] as HTMLInputElement[];
const radio = (s: number) => radios().find((r) => r.value === String(s));
const submitButton = () => screen.getByRole('button', { name: en.imageForm.submit }) as HTMLButtonElement;

function renderForm(presets = presetsFor()) {
  const onSubmit = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ImageConversionForm onSubmit={onSubmit} isLoading={false} presets={presets} imageUrl="blob:upscale-test" />
    </QueryClientProvider>,
  );
  return {
    go: async () => {
      await act(async () => { fireEvent.submit(document.querySelector('form')!); });
      await waitFor(() => expect(onSubmit).toHaveBeenCalled());
      return onSubmit.mock.calls.at(-1)![0] as { format: string; ai: Record<string, unknown> };
    },
    onSubmit,
  };
}

// Let the features query settle.
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe('MM195 upscaler: which sizes the form offers', () => {
  it('8x is hidden while the endpoint says off; 4x is selected and submitted', async () => {
    const { go } = renderForm();
    await settle();
    expect(radios().map((r) => r.value)).toEqual(['2', '4']);
    expect(radio(4)!.checked).toBe(true);
    expect(screen.queryByTestId('upscale-eight-note')).toBeNull();
    const data = await go();
    expect(data.ai).toMatchObject({ operation: 'ai_upscale', upscaleScale: 4 });
    expect(data.format).toBe('png');
  });

  it('an API from before MM195 (no upscale fields) offers 2x and 4x and sets no limit of its own', async () => {
    h.features = { reviews: false, feedback: false };
    h.size = { width: 6000, height: 4000 };
    renderForm();
    await settle();
    expect(radios().map((r) => r.value)).toEqual(['2', '4']);
    expect(radios().every((r) => !r.disabled)).toBe(true);
    expect(screen.queryByTestId('upscale-limit-note')).toBeNull();
  });

  it('8x is offered when the endpoint says on, says how this model makes it, and submits 8', async () => {
    h.features = featuresOn();
    const { go } = renderForm();
    await waitFor(() => expect(radios().map((r) => r.value)).toEqual(['2', '4', '8']));
    fireEvent.click(radio(8)!);
    await waitFor(() => expect(radio(8)!.checked).toBe(true));
    // 1024 = the side of the largest square at the default limit.
    expect(screen.getByTestId('upscale-eight-note').textContent).toContain('1024 x 1024');
    expect(screen.getByTestId('upscale-eight-method').textContent).toBe(up.method.x4x4half);
    fireEvent.change(screen.getByDisplayValue(up.models['realesrgan-x4plus']), { target: { value: 'realesr-animevideov3' } });
    await waitFor(() => expect(screen.getByTestId('upscale-eight-method').textContent).toBe(up.method.x4x2));
    const data = await go();
    expect(data.ai).toMatchObject({ operation: 'ai_upscale', upscaleScale: 8, upscaleModel: 'realesr-animevideov3' });
  });

  it('8x is disabled with its reason for an image too large for it', async () => {
    h.features = featuresOn();
    h.size = { width: 2000, height: 1500 };
    const { go } = renderForm();
    await waitFor(() => expect(radios().map((r) => r.value)).toEqual(['2', '4', '8']));
    expect(radio(8)!.disabled).toBe(true);
    expect(radio(4)!.disabled).toBe(false);
    expect(screen.getByTestId('upscale-limit-note').textContent).toBe(
      'This image is 2000 x 1500 pixels. Results are limited to 67 megapixels, so the largest size it can take is 4x.',
    );
    const data = await go();
    expect(data.ai).toMatchObject({ upscaleScale: 4 });
  });

  it('the limit counts at 4x too: a large photo runs at 2x, and one too large for 2x cannot be sent', async () => {
    h.size = { width: 3000, height: 3000 };
    const first = renderForm();
    await waitFor(() => expect(radio(4)!.disabled).toBe(true));
    expect(radio(2)!.checked).toBe(true);
    expect(screen.getByTestId('upscale-limit-note').textContent).toContain('the largest size it can take is 2x');
    expect((await first.go()).ai).toMatchObject({ upscaleScale: 2 });
    cleanup();

    h.size = { width: 6000, height: 4000 };
    const second = renderForm();
    await waitFor(() => expect(radios().every((r) => r.disabled)).toBe(true));
    expect(screen.getByTestId('upscale-limit-note').textContent).toContain('Even 2x would pass the limit of 67 megapixels');
    expect(submitButton().disabled).toBe(true);
    await act(async () => { fireEvent.submit(document.querySelector('form')!); });
    expect(second.onSubmit).not.toHaveBeenCalled();
  });
});

describe('MM195 deep link: the size, including 8', () => {
  const input = specInputOf(page);

  it('the page schema round-trips 8 and refuses a size the API does not have', () => {
    expect(readDeepLinkOptions(`?o=${encodeOptions({ upscaleScale: 8 })}`, input)).toEqual({ upscaleScale: 8 });
    expect(readDeepLinkOptions(`?o=${encodeOptions({ upscaleScale: 2 })}`, input)).toEqual({ upscaleScale: 2 });
    expect(readDeepLinkOptions(`?o=${encodeOptions({ upscaleScale: 3 })}`, input)).toBeUndefined();
    expect(readDeepLinkOptions(`?o=${encodeOptions({ upscaleScale: 16 })}`, input)).toBeUndefined();
    const spec = optionsSpecForTool(page);
    expect(spec.kind === 'options' ? Object.keys(spec.schema.shape) : []).toContain('upscaleScale');
  });

  it('a linked 8 opens on 8x while the server has it on', async () => {
    h.features = featuresOn();
    const options = readDeepLinkOptions(`?o=${encodeOptions({ upscaleScale: 8 })}`, input);
    const { go } = renderForm(presetsFor(options));
    await waitFor(() => expect(radio(8)?.checked).toBe(true));
    expect((await go()).ai).toMatchObject({ upscaleScale: 8 });
  });

  it('a linked 8 runs at 4x while 8x is off', async () => {
    const options = readDeepLinkOptions(`?o=${encodeOptions({ upscaleScale: 8 })}`, input);
    const { go } = renderForm(presetsFor(options));
    await settle();
    expect(radios().map((r) => r.value)).toEqual(['2', '4']);
    expect(radio(4)!.checked).toBe(true);
    expect((await go()).ai).toMatchObject({ upscaleScale: 4 });
  });
});
