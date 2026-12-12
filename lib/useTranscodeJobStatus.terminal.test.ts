/**
 * The transcode / restoration / scan poller now closes the funnel: one job_completed or
 * job_failed per job, however many snapshots (poll + SSE) report the terminal state.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ track: vi.fn(), activation: vi.fn() }));
vi.mock('@/lib/firebase', () => ({ getCurrentIdToken: async () => null }));
vi.mock('@/lib/analytics/client', async (orig) => ({ ...(await orig<typeof import('@/lib/analytics/client')>()), analytics: { track: h.track } }));
vi.mock('@/lib/analytics/activationEvents', () => ({ activationEvents: { jobCompleted: h.activation } }));

import useTranscodeJobStatus from './useTranscodeJobStatus';
import { resetJobTerminalForTests } from '@/lib/analytics/jobTerminal';
import { markJobStarted, resetJobTimingsForTests } from '@/lib/analytics/jobTimings';

class NoES {
  onerror: (() => void) | null = null;
  addEventListener() {}
  close() {}
}

beforeEach(() => {
  resetJobTerminalForTests();
  resetJobTimingsForTests();
  h.track.mockReset();
  h.activation.mockReset();
  vi.stubGlobal('EventSource', NoES);
});
afterEach(() => vi.unstubAllGlobals());

const terminalCalls = () => h.track.mock.calls.filter((c) => c[0] === 'job_completed' || c[0] === 'job_failed');

describe('useTranscodeJobStatus terminal events', () => {
  it('emits job_completed once with duration, output and queue wait; a remount does not repeat it', async () => {
    markJobStarted('r1', 'video-restore', 'video');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: 'r1', status: 'completed', resultFileName: 'restore.tar.gz', resultSizeBytes: 9, queueWaitMs: 300 }), { status: 200 })));
    const first = renderHook(() => useTranscodeJobStatus('r1'));
    await waitFor(() => expect(terminalCalls()).toHaveLength(1));
    first.unmount();
    renderHook(() => useTranscodeJobStatus('r1'));
    await new Promise((r) => setTimeout(r, 20));
    expect(terminalCalls()).toHaveLength(1);
    const [name, props, opts] = terminalCalls()[0];
    expect(name).toBe('job_completed');
    expect(props).toMatchObject({ job_id: 'r1', output_bytes: 9, output_format: 'gz', queue_wait_ms: 300, duration_ms: expect.any(Number) });
    expect(opts).toMatchObject({ job_id: 'r1', tool_slug: 'video-restore', media_kind: 'video' });
    expect(h.activation).toHaveBeenCalledTimes(1);
  });

  it('emits job_failed with the fixed reason and the stage, and uses the hook id when the snapshot omits it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ status: 'failed', currentStage: 'enhance', error: 'bad file name.png' }), { status: 200 })));
    renderHook(() => useTranscodeJobStatus('r2'));
    await waitFor(() => expect(terminalCalls()).toHaveLength(1));
    expect(terminalCalls()[0]).toEqual(['job_failed', { job_id: 'r2', duration_ms: undefined, reason: 'processing_failed', stage: 'enhance' }, { job_id: 'r2' }]);
  });
});

// MM237: the restoration, scan and transcode panels print `job.error`; a job a restart
// cut off arrives with errorCode and leaves the hook as a failed snapshot with the
// visitor's message, not a spinner.
describe('useTranscodeJobStatus restart failure (MM237)', () => {
  it('surfaces interrupted_by_restart as a failed job with the translated message', async () => {
    const english =
      'The server restarted while this job was running, so it stopped. It did not count against your daily allowance. Please run it again.';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: 'r9', status: 'failed', error: english, errorCode: 'interrupted_by_restart' }), { status: 200 })));
    const { result } = renderHook(() => useTranscodeJobStatus('r9'));
    await waitFor(() => expect(result.current.data?.status).toBe('failed'));
    expect(result.current.data?.errorCode).toBe('interrupted_by_restart');
    expect(result.current.data?.error).toBe(english);
  });
});
