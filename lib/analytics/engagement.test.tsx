/**
 * page_leave reports DELTAS: each leave carries only the time since the previous leave of the
 * same page, so the store's sum (sessions.active_ms, the page rollup) counts every second once.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as React from 'react';
import { cleanup, render } from '@testing-library/react';

const h = vi.hoisted(() => ({ track: vi.fn(), pathname: '/tools/compress-video' }));
vi.mock('next/navigation', () => ({ usePathname: () => h.pathname }));
vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => null }));
vi.mock('@/lib/consent', async (orig) => ({ ...(await orig<typeof import('@/lib/consent')>()), initConsent: async () => undefined }));
vi.mock('./client', () => ({
  analytics: { track: h.track, start: () => () => undefined, flushSync: vi.fn(), setContext: vi.fn(), identify: vi.fn(), reset: vi.fn() },
}));
vi.mock('./errors', () => ({ initGlobalErrorHandlers: () => () => undefined }));
vi.mock('./ga4', () => ({ initGA4Bridge: () => () => undefined }));
vi.mock('./idle', () => ({ onIdle: () => () => undefined }));
vi.mock('./fineEngagementLoader', () => ({ loadFineEngagement: () => ({ leave: vi.fn(), newPage: vi.fn(), stop: vi.fn(), active: () => false }) }));

import { EngagementTracker } from './engagement';
import { AnalyticsProvider } from './AnalyticsProvider';

const leaves = () => h.track.mock.calls.filter((c) => c[0] === 'page_leave').map((c) => c[1]);

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
  h.track.mockReset();
  setVisibility('visible');
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('EngagementTracker.takeLeave', () => {
  it('returns the slice since the previous leave and restarts the accumulators', () => {
    const t = new EngagementTracker(() => undefined);
    t.start();
    vi.advanceTimersByTime(3000);
    const first = t.takeLeave();
    expect(first).toMatchObject({ visible_ms: 3000, active_ms: 3000, duration_ms: 3000 });
    vi.advanceTimersByTime(2000);
    const second = t.takeLeave();
    expect(second).toMatchObject({ visible_ms: 2000, duration_ms: 2000 });
    t.stop();
  });

  it('an immediate repeat leave (hidden then pagehide) is empty and returns null', () => {
    const t = new EngagementTracker(() => undefined);
    t.start();
    vi.advanceTimersByTime(4000);
    expect(t.takeLeave()).not.toBeNull();
    expect(t.takeLeave()).toBeNull();
    t.stop();
  });

  it('the first leave is never skipped, even when it is short', () => {
    const t = new EngagementTracker(() => undefined);
    t.start();
    expect(t.takeLeave()).toMatchObject({ active_ms: 0, visible_ms: 0 });
    t.stop();
  });

  it('snapshot() stays cumulative (article-scoped readers rely on it)', () => {
    const t = new EngagementTracker(() => undefined);
    t.start();
    vi.advanceTimersByTime(2000);
    t.takeLeave();
    vi.advanceTimersByTime(1000);
    expect(t.snapshot().visible_ms).toBe(1000);
    t.stop();
  });
});

describe('AnalyticsProvider page_leave', () => {
  it('a tab close (hidden then pagehide) sends one leave; tab switches send non-overlapping slices', () => {
    render(<AnalyticsProvider><div /></AnalyticsProvider>);
    vi.advanceTimersByTime(5000);
    setVisibility('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
    expect(leaves()).toHaveLength(1);
    expect(leaves()[0]).toMatchObject({ visible_ms: 5000, duration_ms: 5000 });

    // Back to the tab for 3 s, then away again: only the new 3 s are reported.
    setVisibility('visible');
    vi.advanceTimersByTime(3000);
    setVisibility('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(leaves()).toHaveLength(2);
    expect(leaves()[1]).toMatchObject({ visible_ms: 3000 });
    const summed = leaves().reduce((n, l) => n + (l as { visible_ms: number }).visible_ms, 0);
    expect(summed).toBe(8000);
  });

  it('the unmount leave (locale switch) reports only the slice after the last hidden leave', () => {
    const view = render(<AnalyticsProvider><div /></AnalyticsProvider>);
    vi.advanceTimersByTime(2000);
    setVisibility('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    setVisibility('visible');
    vi.advanceTimersByTime(4000);
    view.unmount();
    expect(leaves().map((l) => (l as { visible_ms: number }).visible_ms)).toEqual([2000, 4000]);
  });
});
