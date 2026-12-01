import { afterEach, describe, expect, it, vi } from 'vitest';

import { applyPut } from './queries';
import {
  FeedbackApiError,
  fetchJobFeedback,
  isFeedbackOff,
  probeFeedbackEnabled,
  resetFeedbackApiForTests,
  saveJobFeedback,
  sendGeneralFeedback,
} from './api';

const GIN_404 = () => new Response('404 page not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  resetFeedbackApiForTests();
});

describe('FEEDBACK_ENABLED off: the unmounted route hides everything', () => {
  it("gin's plain 404 means off, remembered for the tab session", async () => {
    const fetcher = vi.fn(async () => GIN_404());
    expect(await fetchJobFeedback(fetcher, 'job_1')).toEqual({ status: 'off' });
    expect(isFeedbackOff()).toBe(true);
    expect(window.sessionStorage.getItem('mm.feedback.enabled')).toBe('0');
    // No further calls once off.
    expect(await fetchJobFeedback(fetcher, 'job_2')).toEqual({ status: 'off' });
    expect(fetcher).toHaveBeenCalledTimes(1);
    await expect(saveJobFeedback(fetcher, 'job_1', { verdict: 'up', surface: 'result', locale: 'en-US' })).rejects.toMatchObject({ code: 'off' });
  });

  it('a JSON "Job not found" 404 hides the one line, not the feature', async () => {
    const fetcher = vi.fn(async () => json(404, { error: 'Job not found' }));
    expect(await fetchJobFeedback(fetcher, 'job_1')).toEqual({ status: 'hidden' });
    expect(isFeedbackOff()).toBe(false);
  });

  it('a 503 (no store) offers nothing, without throwing', async () => {
    expect(await fetchJobFeedback(async () => json(503, { error: 'feedback_unavailable' }), 'j')).toEqual({ status: 'off' });
  });

  it('probe: off answers false; on answers true and is cached', async () => {
    expect(await probeFeedbackEnabled(async () => GIN_404())).toBe(false);
    resetFeedbackApiForTests();
    const on = vi.fn(async () => json(404, { error: 'Job not found' }));
    expect(await probeFeedbackEnabled(on)).toBe(true);
    expect(await probeFeedbackEnabled(on)).toBe(true);
    expect(on).toHaveBeenCalledTimes(1);
  });

  it('probe: a network failure is not cached as off', async () => {
    expect(await probeFeedbackEnabled(async () => { throw new TypeError('offline'); })).toBe(false);
    expect(window.sessionStorage.getItem('mm.feedback.enabled')).toBeNull();
  });
});

describe('the contract', () => {
  it('GET reads {feedback}', async () => {
    const fb = { id: 'f1', verdict: 'down', reasons: ['quality'] };
    const fetcher = vi.fn(async (_url: string) => json(200, { feedback: fb }));
    expect(await fetchJobFeedback(fetcher, 'job 1')).toEqual({ status: 'ok', feedback: fb });
    expect(String(fetcher.mock.calls[0][0])).toMatch(/\/feedback\/jobs\/job%201$/);
  });

  it('PUT sends the body and surfaces a 422 field', async () => {
    const fetcher = vi.fn(async () => json(422, { error: 'invalid_feedback', field: 'reasons' }));
    const err = await saveJobFeedback(fetcher, 'j', { verdict: 'down', reasons: ['nope'], surface: 'result', locale: 'en-US' }).catch((e) => e);
    expect(err).toBeInstanceOf(FeedbackApiError);
    expect(err).toMatchObject({ status: 422, code: 'invalid_feedback', field: 'reasons' });
    const init = (fetcher.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.method).toBe('PUT');
    expect(JSON.parse(String(init.body))).toEqual({ verdict: 'down', reasons: ['nope'], surface: 'result', locale: 'en-US' });
  });

  it('POST general returns the id', async () => {
    const fetcher = vi.fn(async () => json(201, { id: 'g1' }));
    const res = await sendGeneralFeedback(fetcher, { general_kind: 'idea', body: 'Ten chars!', page_path: '/', locale: 'en-US', surface: 'footer', website: '' });
    expect(res).toEqual({ id: 'g1' });
  });

  it('a network failure is code network', async () => {
    await expect(saveJobFeedback(async () => { throw new TypeError('x'); }, 'j', { verdict: 'up', surface: 'result', locale: 'en' })).rejects.toMatchObject({ code: 'network' });
  });
});

describe('applyPut mirrors the partial upsert', () => {
  const base = applyPut(null, 'j', { verdict: 'down', reasons: ['quality'], body: 'note', surface: 'result', locale: 'en' });

  it('omitted fields keep the stored value', () => {
    const next = applyPut(base, 'j', { verdict: 'down', surface: 'result', locale: 'en' });
    expect(next.reasons).toEqual(['quality']);
    expect(next.body).toBe('note');
  });

  it('a verdict change resets the reasons', () => {
    expect(applyPut(base, 'j', { verdict: 'up', surface: 'result', locale: 'en' }).reasons).toEqual([]);
  });

  it('sent empties clear', () => {
    const next = applyPut(base, 'j', { verdict: 'down', reasons: [], body: '', surface: 'result', locale: 'en' });
    expect(next.reasons).toEqual([]);
    expect(next.body).toBeNull();
  });
});
