/**
 * useGetJobStatus terminal events: once per JOB, across remounts (React Query hands a remount
 * the cached terminal snapshot) and for a second job whose first poll is already terminal.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ track: vi.fn(), activation: vi.fn(), success: vi.fn(), error: vi.fn(), refund: vi.fn() }));
vi.mock('@/lib/firebase', () => ({ getCurrentIdToken: async () => null }));
vi.mock('@/i18n/useLocalization', () => ({ useLocalization: () => ({ t: (k: string) => k }) }));
vi.mock('sonner', () => ({ toast: { success: h.success, error: h.error } }));
vi.mock('@/lib/auth/quotaBus', async (orig) => ({ ...(await orig<typeof import('@/lib/auth/quotaBus')>()), publishQuotaRefund: h.refund }));
vi.mock('@/lib/analytics/client', async (orig) => ({ ...(await orig<typeof import('@/lib/analytics/client')>()), analytics: { track: h.track } }));
vi.mock('@/lib/analytics/activationEvents', () => ({ activationEvents: { jobCompleted: h.activation } }));

import useGetJobStatus, { type ConversionJob } from './useGetJobStatus';
import { resetJobTerminalForTests } from '@/lib/analytics/jobTerminal';

const statuses: Record<string, unknown> = {};
const job = (id: string): ConversionJob => ({ id, status: 'processing', originalFile: new File([], 'x') });

function Poller({ job: j }: { job: ConversionJob | null }) {
  useGetJobStatus(j);
  return null;
}

let client: QueryClient;
const mount = (j: ConversionJob | null) => render(<QueryClientProvider client={client}><Poller job={j} /></QueryClientProvider>);
const completedEvents = () => h.track.mock.calls.filter((c) => c[0] === 'job_completed');

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  resetJobTerminalForTests();
  Object.values(h).forEach((m) => m.mockReset());
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const id = String(url).split('/job/')[1];
    return new Response(JSON.stringify(statuses[id] ?? { status: 'processing' }), { status: 200 });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('useGetJobStatus terminal events', () => {
  it('a remount over the cached completed snapshot does not re-fire job_completed or the toast', async () => {
    statuses.a = { status: 'completed', resultFileName: 'out.mp4' };
    const first = mount(job('a'));
    await waitFor(() => expect(completedEvents()).toHaveLength(1));
    first.unmount();
    mount(job('a'));
    await new Promise((r) => setTimeout(r, 20));
    expect(completedEvents()).toHaveLength(1);
    expect(h.success).toHaveBeenCalledTimes(1);
    expect(h.activation).toHaveBeenCalledTimes(1);
  });

  it('a second job whose first poll is already completed is still reported', async () => {
    statuses.b1 = { status: 'completed' };
    statuses.b2 = { status: 'completed' };
    const view = mount(job('b1'));
    await waitFor(() => expect(completedEvents()).toHaveLength(1));
    view.rerender(<QueryClientProvider client={client}><Poller job={job('b2')} /></QueryClientProvider>);
    await waitFor(() => expect(completedEvents()).toHaveLength(2));
    expect(completedEvents().map((c) => c[1].job_id)).toEqual(['b1', 'b2']);
    expect(h.success).toHaveBeenCalledTimes(2);
  });

  it('a failed job: one job_failed with the fixed reason, one refund, one toast', async () => {
    statuses.c = { status: 'failed', error: 'could not read /Users/me/secret.mov' };
    const first = mount(job('c'));
    await waitFor(() => expect(h.track).toHaveBeenCalledWith('job_failed', expect.objectContaining({ job_id: 'c', reason: 'processing_failed' }), expect.anything()));
    first.unmount();
    mount(job('c'));
    await new Promise((r) => setTimeout(r, 20));
    expect(h.track.mock.calls.filter((c) => c[0] === 'job_failed')).toHaveLength(1);
    expect(h.refund).toHaveBeenCalledTimes(1);
    expect(h.error).toHaveBeenCalledTimes(1);
  });
});
