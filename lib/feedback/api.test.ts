import { afterEach, describe, expect, it, vi } from 'vitest';

import { applyPut } from './queries';
import {
  FeedbackApiError,
  type FeedbackFetcher,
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

});

/** An API from before MM190: no /api/features, gin's plain 404. */
const NO_FEATURES = () => vi.fn<FeedbackFetcher>(async () => GIN_404());
const features = (body: unknown, status = 200) => vi.fn<FeedbackFetcher>(async () => json(status, body));
const PROBE_URL = /\/feedback\/jobs\/feedback-probe$/;

describe('probeFeedbackEnabled: GET /api/features first (MM190)', () => {
  it('feedback on: true, from one request to /features, cached for the tab; no feedback-probe', async () => {
    const legacy = vi.fn(async () => json(404, { error: 'Job not found' }));
    const f = features({ reviews: false, feedback: true });
    expect(await probeFeedbackEnabled(legacy, f)).toBe(true);
    expect(String(f.mock.calls[0][0])).toMatch(/\/features$/);
    expect(window.sessionStorage.getItem('mm.feedback.enabled')).toBe('1');
    expect(await probeFeedbackEnabled(legacy, f)).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
    expect(legacy).not.toHaveBeenCalled();
  });

  it('feedback off: false, remembered as off; no feedback-probe', async () => {
    const legacy = vi.fn(async () => json(404, { error: 'Job not found' }));
    const f = features({ reviews: true, feedback: false });
    expect(await probeFeedbackEnabled(legacy, f)).toBe(false);
    expect(isFeedbackOff()).toBe(true);
    expect(window.sessionStorage.getItem('mm.feedback.enabled')).toBe('0');
    expect(await probeFeedbackEnabled(legacy, f)).toBe(false);
    expect(f).toHaveBeenCalledTimes(1);
    expect(legacy).not.toHaveBeenCalled();
  });

  it('a cached answer is used without asking the API at all', async () => {
    const legacy = vi.fn(async () => GIN_404());
    const f = features({ reviews: false, feedback: false });
    window.sessionStorage.setItem('mm.feedback.enabled', '1');
    expect(await probeFeedbackEnabled(legacy, f)).toBe(true);
    resetFeedbackApiForTests();
    window.sessionStorage.setItem('mm.feedback.enabled', '0');
    expect(await probeFeedbackEnabled(legacy, f)).toBe(false);
    expect(f).not.toHaveBeenCalled();
    expect(legacy).not.toHaveBeenCalled();
  });

  it('a network error is not cached: false now, asked again next time', async () => {
    const legacy = vi.fn(async () => json(404, { error: 'Job not found' }));
    const f = vi.fn<FeedbackFetcher>(async () => { throw new TypeError('offline'); });
    expect(await probeFeedbackEnabled(legacy, f)).toBe(false);
    expect(window.sessionStorage.getItem('mm.feedback.enabled')).toBeNull();
    expect(isFeedbackOff()).toBe(false);
    expect(await probeFeedbackEnabled(legacy, f)).toBe(false);
    expect(f).toHaveBeenCalledTimes(2);
    expect(legacy).not.toHaveBeenCalled();
  });

  it('a 5xx, a 429 or a body that is not the contract is not an answer: not cached, no fallback', async () => {
    const legacy = vi.fn(async () => json(404, { error: 'Job not found' }));
    for (const f of [features({ error: 'x' }, 502), features({ error: 'x' }, 503), features({ error: 'x' }, 429), features({}), features({ feedback: 'yes' })]) {
      expect(await probeFeedbackEnabled(legacy, f)).toBe(false);
      expect(window.sessionStorage.getItem('mm.feedback.enabled')).toBeNull();
      expect(isFeedbackOff()).toBe(false);
    }
    expect(legacy).not.toHaveBeenCalled();
  });

  it('the default /features request carries no identity (plain fetch, credentials omitted)', async () => {
    const spy = vi.fn<typeof fetch>(async () => json(200, { reviews: false, feedback: true }));
    vi.stubGlobal('fetch', spy);
    try {
      const legacy = vi.fn(async () => GIN_404());
      expect(await probeFeedbackEnabled(legacy)).toBe(true);
      expect(String(spy.mock.calls[0][0])).toMatch(/\/features$/);
      const init = spy.mock.calls[0][1] ?? {};
      expect(init.credentials).toBe('omit');
      expect(init.headers).toBeUndefined();
      expect(legacy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('probeFeedbackEnabled: the old probe is the fallback when /api/features is missing (404)', () => {
  it('routes unmounted (gin 404): false, cached as off', async () => {
    const legacy = vi.fn<FeedbackFetcher>(async () => GIN_404());
    const f = NO_FEATURES();
    expect(await probeFeedbackEnabled(legacy, f)).toBe(false);
    expect(String(legacy.mock.calls[0][0])).toMatch(PROBE_URL);
    expect(window.sessionStorage.getItem('mm.feedback.enabled')).toBe('0');
    expect(await probeFeedbackEnabled(legacy, f)).toBe(false);
    expect(f).toHaveBeenCalledTimes(1);
    expect(legacy).toHaveBeenCalledTimes(1);
  });

  it('routes mounted (JSON "Job not found" 404): true, cached', async () => {
    const legacy = vi.fn<FeedbackFetcher>(async () => json(404, { error: 'Job not found' }));
    const f = NO_FEATURES();
    expect(await probeFeedbackEnabled(legacy, f)).toBe(true);
    expect(await probeFeedbackEnabled(legacy, f)).toBe(true);
    expect(String(legacy.mock.calls[0][0])).toMatch(PROBE_URL);
    expect(window.sessionStorage.getItem('mm.feedback.enabled')).toBe('1');
    expect(f).toHaveBeenCalledTimes(1);
    expect(legacy).toHaveBeenCalledTimes(1);
  });

  it('a store-less API (503) is off, as before', async () => {
    expect(await probeFeedbackEnabled(async () => json(503, { error: 'feedback_unavailable' }), NO_FEATURES())).toBe(false);
    expect(window.sessionStorage.getItem('mm.feedback.enabled')).toBe('0');
  });

  it('a network failure on the old probe is not cached as off', async () => {
    expect(await probeFeedbackEnabled(async () => { throw new TypeError('offline'); }, NO_FEATURES())).toBe(false);
    expect(window.sessionStorage.getItem('mm.feedback.enabled')).toBeNull();
    expect(isFeedbackOff()).toBe(false);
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
