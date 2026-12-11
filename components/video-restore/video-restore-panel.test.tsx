/**
 * MM236 decision 10 and 11 on the panel: the cost before Start (one AI job per started
 * `aiJobSeconds`, and what is left today), Start disabled when the run needs more than is
 * left, the Long video switch locked or hidden, and the upgrade line's served numbers.
 * Capabilities, the account and /api/tiers are mocked; numbers no default has (12 s units,
 * 24 s clips, 3 and 7 minute long modes) prove nothing reads a literal.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import en from '@/i18n/locales/en-us/interface/panels.json';
import type { RestoreCapabilities } from '@/lib/restoreTypes';

const lookup = (key: string, opts?: Record<string, unknown>) => {
  const count = typeof opts?.count === 'number' ? opts.count : undefined;
  const pick = (k: string) => k.split('.').reduce<unknown>((o, part) => (o as Record<string, unknown> | undefined)?.[part], en);
  const found = (count !== undefined ? pick(`${key}_${count === 1 ? 'one' : 'other'}`) : undefined) ?? pick(key);
  const text = typeof found === 'string' ? found : key;
  return text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(opts?.[k] ?? ''));
};
vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({ t: lookup, formatFileSize: (n: number) => `${n} B`, language: { code: 'en-US' } }),
}));
vi.mock('@/i18n/useLocalizedHref', () => ({ useLocalizedHref: () => (p: string) => p }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

let caps: RestoreCapabilities;
vi.mock('@/lib/useRestoreCapabilities', () => ({ default: () => ({ data: caps, isLoading: false }) }));

let remaining: number | null = 10;
let tier = 'free';
vi.mock('@/lib/auth/AuthProvider', () => ({
  useAuth: () => ({ tier, loading: false, remainingFor: () => remaining }),
}));

const upgradeRun = vi.fn();
const TIERS = [
  { tier: 'anonymous', limits: { restoreClipSeconds: 12, restoreLongSeconds: 0 } },
  { tier: 'free', limits: { restoreClipSeconds: 24, restoreLongSeconds: 0 } },
  { tier: 'premium', limits: { restoreClipSeconds: 24, restoreLongSeconds: 180 } },
  { tier: 'pro', limits: { restoreClipSeconds: 24, restoreLongSeconds: 420 } },
];
vi.mock('@/lib/billing/useUpgradeAction', () => ({
  useTiers: () => ({ tiers: TIERS }),
  useUpgradeAction: () => ({ visible: true, busy: false, run: upgradeRun }),
}));
vi.mock('@/lib/translator/mode', () => ({ isIrreversibleActionHidden: () => false }));

const mutate = vi.fn();
vi.mock('@/lib/useVideoRestore', () => ({
  default: () => ({ mutate, isPending: false, uploadPhase: 'idle', uploadProgress: 0, reset: vi.fn() }),
}));
vi.mock('@/lib/useTranscodeJobStatus', () => ({ default: () => ({ data: undefined }) }));
vi.mock('@/lib/useVideoRestoreResults', () => ({ default: () => ({ data: null, isLoading: false }) }));
vi.mock('@/components/results/result-analytics', () => ({ useResultAnalytics: () => ({ onCompare: vi.fn() }) }));
vi.mock('@/components/quota-chip', () => ({ QuotaChip: () => null }));
vi.mock('@/components/results/result-panel', () => ({ ResultPanel: () => null }));
vi.mock('@/components/feedback/failed-job-feedback', () => ({ FailedJobFeedback: () => null }));
vi.mock('@/lib/analytics', () => ({ analytics: { track: vi.fn() }, EVENTS: { UPGRADE_CTA_CLICKED: 'upgrade_cta_clicked' } }));

import VideoRestorePanel from './video-restore-panel';

const model = (id: string, group: 'frame' | 'video', spf: number) => ({
  id, group, displayName: id.toUpperCase(), scales: [4], available: true, estSecondsPerFrame: spf,
});

const baseCaps = (over: Partial<RestoreCapabilities> = {}): RestoreCapabilities => ({
  enabled: true,
  maxClipSeconds: 24,
  recommendedClipSeconds: 8,
  maxFrames: 600, // 25 fps basis
  maxSourceWidth: 1600,
  maxSourceHeight: 900,
  maxUploadSizeBytes: 1 << 30,
  resultLinkTtlSeconds: 3600,
  models: [model('realesrgan', 'frame', 2), model('swinir', 'frame', 4), model('basicvsrpp', 'video', 3)] as RestoreCapabilities['models'],
  aiJobSeconds: 12,
  chunkFrames: 300,
  long: { offered: true, allowed: false, maxSeconds: 420, maxFrames: 10500, models: ['realesrgan', 'basicvsrpp'], maxSourceWidth: 960, maxSourceHeight: 540 },
  ...over,
});

/** Choose a file, then load a video of `duration` seconds (jsdom has no media pipeline). */
const pickVideo = (duration = 600, width = 640, height = 480) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  const file = new File(['x'], 'clip.mp4', { type: 'video/mp4' });
  fireEvent.change(input, { target: { files: [file] } });
  const video = document.querySelector('video') as HTMLVideoElement;
  Object.defineProperty(video, 'duration', { value: duration, configurable: true });
  Object.defineProperty(video, 'videoWidth', { value: width, configurable: true });
  Object.defineProperty(video, 'videoHeight', { value: height, configurable: true });
  act(() => {
    fireEvent.loadedMetadata(video);
  });
};

/** Set the selection through the end-time input (m:ss.t). */
const setEnd = (seconds: number) => {
  const end = screen.getByLabelText(en.videoRestore.selector.endTime) as HTMLInputElement;
  fireEvent.change(end, { target: { value: String(seconds) } });
  fireEvent.blur(end);
  fireEvent.keyDown(end, { key: 'Enter' });
};

beforeEach(() => {
  caps = baseCaps();
  remaining = 10;
  tier = 'free';
  vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  mutate.mockReset();
  upgradeRun.mockReset();
});

const cost = () => screen.getByTestId('restore-cost').textContent ?? '';
const start = () => screen.getAllByRole('button').find((b) => b.textContent?.startsWith('Restore')) as HTMLButtonElement;

describe('MM236 cost before Start', () => {
  it('one AI job per started unit, and what is left today', () => {
    render(<VideoRestorePanel />);
    pickVideo();
    // The initial selection is the recommended length (8 s): one 12 s unit.
    expect(cost()).toContain('Uses 1 AI job (one per started 12 seconds)');
    expect(cost()).toContain('10 left today');
    setEnd(20);
    expect(cost()).toContain('Uses 2 AI jobs (one per started 12 seconds)');
  });

  it('Start is disabled, and the line says so, when the run needs more than is left', () => {
    remaining = 1;
    render(<VideoRestorePanel />);
    pickVideo();
    setEnd(20);
    expect(cost()).toContain(en.videoRestore.cost.notEnough);
    expect(start().disabled).toBe(true);
  });

  it('an API without the unit: one job a run', () => {
    caps = baseCaps({ aiJobSeconds: undefined });
    render(<VideoRestorePanel />);
    pickVideo();
    expect(cost()).toContain(en.videoRestore.cost.usesRun);
  });
});

describe('MM236 the Long video switch', () => {
  it('hidden when no public plan has long mode', () => {
    caps = baseCaps({ long: { ...baseCaps().long!, offered: false, maxSeconds: 0 } });
    render(<VideoRestorePanel />);
    pickVideo();
    expect(screen.queryByText(en.videoRestore.mode.longLocked)).toBeNull();
    expect(screen.queryByText(en.videoRestore.mode.long)).toBeNull();
  });

  it('locked for free: choosing it shows the Premium line with the served number', () => {
    render(<VideoRestorePanel />);
    pickVideo();
    fireEvent.click(screen.getByText(en.videoRestore.mode.longLocked));
    const line = screen.getByTestId('restore-upgrade-line');
    expect(line.textContent).toContain('Premium restores whole videos up to 3 minutes');
    fireEvent.click(screen.getByText(en.videoRestore.upgrade.premiumAction));
    expect(upgradeRun).toHaveBeenCalled();
  });

  it('allowed: one model from the long list, no frames, mode sent with the start', () => {
    tier = 'pro';
    remaining = 40;
    caps = baseCaps({ long: { ...baseCaps().long!, allowed: true } });
    render(<VideoRestorePanel />);
    pickVideo();
    fireEvent.click(screen.getByText(en.videoRestore.mode.long));
    expect(screen.getAllByRole('radio', { name: /REALESRGAN|BASICVSRPP|SWINIR/ }).map((r) => r.getAttribute('aria-label'))).toEqual([
      'REALESRGAN',
      'BASICVSRPP',
    ]);
    expect(screen.getByText(en.videoRestore.mode.framesNotIncluded)).toBeTruthy();
    setEnd(300);
    expect(cost()).toContain('Uses 25 AI jobs');
    fireEvent.click(start());
    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ mode: 'long', models: ['realesrgan'], includeFrames: false }));
  });

  it('long mode refuses a source above its size before upload', () => {
    tier = 'pro';
    caps = baseCaps({ long: { ...baseCaps().long!, allowed: true } });
    render(<VideoRestorePanel />);
    pickVideo(600, 1280, 720);
    fireEvent.click(screen.getByText(en.videoRestore.mode.long));
    expect(screen.getByText(/Long videos can be up to 960 × 540/)).toBeTruthy();
    expect(start().disabled).toBe(true);
  });
});

describe('MM236 upgrade line at the clip limit', () => {
  it('anonymous at the limit: the free plan clip from /api/tiers', () => {
    tier = 'anonymous';
    caps = baseCaps({ maxClipSeconds: 12, maxFrames: 300 });
    render(<VideoRestorePanel />);
    pickVideo();
    setEnd(12);
    expect(screen.getByTestId('restore-upgrade-line').textContent).toContain(
      'Clips up to 12 seconds without an account. A free account compares up to 24 seconds.',
    );
  });

  it('below the limit: no line', () => {
    render(<VideoRestorePanel />);
    pickVideo();
    expect(screen.queryByTestId('restore-upgrade-line')).toBeNull();
  });
});
