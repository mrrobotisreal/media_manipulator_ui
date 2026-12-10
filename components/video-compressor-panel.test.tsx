/**
 * MM185: the compressor's Target size mode. The shell is stubbed so the form renders for a picked
 * file straight away; useConvertFile is stubbed so the request the panel builds is what is checked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import panels from '@/i18n/locales/en-us/interface/panels.json';
import core from '@/i18n/locales/en-us/interface/_core.json';

const h = vi.hoisted(() => ({
  mutate: vi.fn(),
  onError: null as ((e: Error) => void) | null,
  track: vi.fn(),
  fileSize: 80_000_000,
}));

vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({
    t: (key: string, opts?: Record<string, string | number>) => {
      const found = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], { ...panels, ...core });
      const text = typeof found === 'string' ? found : key;
      return text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(opts?.[k] ?? ''));
    },
    formatNumber: (n: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat('en-US', o).format(n),
    language: { code: 'en-US' },
  }),
}));
vi.mock('@/lib/analytics', () => ({
  EVENTS: { FILE_REJECTED: 'file_rejected' },
  normalizeMediaKind: (k: string) => k,
  safeFileExtension: (n: string) => n.slice(n.lastIndexOf('.') + 1),
  useToolAnalytics: () => ({ track: h.track, setMediaKind: vi.fn() }),
}));
vi.mock('@/lib/useConvertFile', () => ({
  default: (_onSuccess: unknown, onError?: (e: Error) => void) => {
    h.onError = onError ?? null;
    return { mutate: h.mutate, isPending: false, uploadProgress: 0 };
  },
}));
vi.mock('@/components/specialized-tool-shell', () => ({
  default: (p: { renderForm: (a: unknown) => React.ReactNode }) => (
    <div data-testid="shell">
      {p.renderForm({
        file: Object.defineProperty(new File(['x'], 'clip.mp4', { type: 'video/mp4' }), 'size', { value: h.fileSize }),
        isProcessing: false,
      })}
    </div>
  ),
}));

import VideoCompressorPanel, { PRESET_HASH_EVENT } from './video-compressor-panel';

const submit = () => fireEvent.click(screen.getByRole('button', { name: panels.videoCompressor.submit }));
const targetMode = () => fireEvent.click(screen.getByRole('radio', { name: new RegExp(panels.compressTarget.modes.target) }));
const sizeInput = () => screen.getByTestId('video-target-field').querySelector('input') as HTMLInputElement;
const chip = (name: string) => screen.getByRole('radio', { name: new RegExp(`^${name}`) });
const lastRequest = () => h.mutate.mock.calls.at(-1)![0] as { options: Record<string, unknown>; compress: Record<string, unknown> };

beforeEach(() => {
  h.fileSize = 80_000_000;
  window.history.replaceState(null, '', '/tools/compress-video');
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('VideoCompressorPanel: Quality / Target size switch', () => {
  it('opens in Quality mode and sends a CRF level, tagged compress_mode=quality', () => {
    render(<VideoCompressorPanel />);
    expect(screen.getByTestId('compress-quality')).toBeTruthy();
    expect(screen.queryByTestId('compress-target')).toBeNull();
    submit();
    const req = lastRequest();
    expect(req.options.targetSizeBytes).toBeUndefined();
    expect(req.options.crf).toBeDefined();
    expect(req.compress).toEqual({ compress_mode: 'quality' });
  });

  it('Target size hides level, resolution and CRF and blocks submit until a size is set', () => {
    render(<VideoCompressorPanel />);
    targetMode();
    expect(screen.getByTestId('compress-target')).toBeTruthy();
    expect(screen.queryByTestId('compress-quality')).toBeNull();
    expect(screen.queryByText(panels.videoCompressor.crfLabel)).toBeNull();
    expect(screen.queryByText(panels.videoCompressor.resolutionLabel)).toBeNull();
    expect((screen.getByRole('button', { name: panels.videoCompressor.submit }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('VideoCompressorPanel: presets', () => {
  it('a chip sets the size, shows its number, and the request carries targetSizeBytes without a CRF', () => {
    render(<VideoCompressorPanel />);
    targetMode();
    const discord = chip('Discord');
    expect(discord.textContent).toContain('20');
    fireEvent.click(discord);
    expect(sizeInput().value).toBe('20');
    expect(discord.getAttribute('aria-checked')).toBe('true');
    submit();
    const req = lastRequest();
    expect(req.options.targetSizeBytes).toBe(20_000_000);
    expect(req.options.crf).toBeUndefined();
    expect(req.compress).toEqual({ compress_mode: 'target_size', target_size_bytes: 20_000_000, target_preset: 'discord' });
  });

  it('typing a preset size lights its chip; any other size is custom', () => {
    render(<VideoCompressorPanel />);
    targetMode();
    fireEvent.change(sizeInput(), { target: { value: '64' } });
    expect(chip('WhatsApp').getAttribute('aria-checked')).toBe('true');
    fireEvent.change(sizeInput(), { target: { value: '30' } });
    expect(chip('WhatsApp').getAttribute('aria-checked')).toBe('false');
    submit();
    expect(lastRequest().compress).toEqual({ compress_mode: 'target_size', target_size_bytes: 30_000_000, target_preset: 'custom' });
  });

  it('a file already under the target is stopped in the browser with file_rejected', () => {
    h.fileSize = 12_000_000;
    render(<VideoCompressorPanel />);
    targetMode();
    fireEvent.click(chip('Email'));
    expect(screen.getByTestId('target-already-under')).toBeTruthy();
    submit();
    expect(h.mutate).not.toHaveBeenCalled();
    expect(h.track).toHaveBeenCalledWith(
      'file_rejected',
      expect.objectContaining({ reason: 'already_under_target', size_bytes: 12_000_000, limit_bytes: 25_000_000 }),
      expect.anything(),
    );
  });
});

describe('VideoCompressorPanel: page anchors and ?o= links', () => {
  it('a page opened at #whatsapp opens Target size with the WhatsApp chip', () => {
    window.history.replaceState(null, '', '/tools/compress-video#whatsapp');
    render(<VideoCompressorPanel />);
    expect(screen.getByTestId('compress-target')).toBeTruthy();
    expect(chip('WhatsApp').getAttribute('aria-checked')).toBe('true');
  });

  it('a chip writes its anchor; the section link event selects the chip', () => {
    render(<VideoCompressorPanel />);
    targetMode();
    fireEvent.click(chip('Discord'));
    expect(window.location.hash).toBe('#discord');
    act(() => {
      window.history.replaceState(null, '', '/tools/compress-video#email');
      window.dispatchEvent(new Event(PRESET_HASH_EVENT));
    });
    expect(chip('Email').getAttribute('aria-checked')).toBe('true');
    expect(sizeInput().value).toBe('25');
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(panels.compressTarget.modes.quality) }));
    expect(window.location.hash).toBe('');
  });

  it('?o= targetMB opens Target size with that size; ?o= preset wins over targetMB', () => {
    render(<VideoCompressorPanel presets={{ options: { targetMB: 8 } }} />);
    expect(sizeInput().value).toBe('8');
    submit();
    expect(lastRequest().options.targetSizeBytes).toBe(8_000_000);
    cleanup();
    render(<VideoCompressorPanel presets={{ options: { targetMB: 8, preset: 'whatsapp' } }} />);
    expect(sizeInput().value).toBe('64');
  });
});

describe('VideoCompressorPanel: the server says the target is too small', () => {
  it('shows the smallest size and a button that sets it', () => {
    render(<VideoCompressorPanel />);
    targetMode();
    fireEvent.change(sizeInput(), { target: { value: '5' } });
    submit();
    act(() => {
      h.onError!(Object.assign(new Error('too small'), { reason: 'target_too_small', minimumBytes: 10_960_000, targetBytes: 5_000_000, status: 422 }));
    });
    const box = screen.getByTestId('target-too-small');
    expect(box.textContent).toContain('11 MB');
    fireEvent.click(screen.getByRole('button', { name: /Use 11 MB/ }));
    expect(sizeInput().value).toBe('11');
    expect(screen.queryByTestId('target-too-small')).toBeNull();
  });
});
