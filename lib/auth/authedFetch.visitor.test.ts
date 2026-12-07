/**
 * Server-twin coverage for web: every API request built by authHeaders / authedFetch carries
 * X-MM-Visitor-ID ONLY with analytics consent (the API emits server_job_* and
 * server_download_served only when the visitor and session ids are both present).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ consent: 'unset' as 'granted' | 'denied' | 'unset', visitorThrows: false }));
vi.mock('@/lib/firebase', () => ({ getCurrentIdToken: async () => 'tok' }));
vi.mock('@/lib/analytics', () => ({ getSessionId: () => 'session-uuid' }));
vi.mock('@/lib/analytics/consent-bridge', () => ({ canCapture: () => h.consent === 'granted' }));
vi.mock('@/lib/analytics/identity', () => ({
  getVisitorId: () => {
    if (h.visitorThrows) throw new Error('storage blocked');
    return 'visitor-uuid';
  },
}));

import { authHeaders, authedFetch } from './authedFetch';

beforeEach(() => {
  h.consent = 'unset';
  h.visitorThrows = false;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('authHeaders visitor id', () => {
  it('granted: session, visitor and bearer', async () => {
    h.consent = 'granted';
    expect(await authHeaders()).toEqual({ 'X-MM-Session-ID': 'session-uuid', 'X-MM-Visitor-ID': 'visitor-uuid', Authorization: 'Bearer tok' });
    // The anonymous variant (XHR uploads on a hot path) carries it too.
    expect(await authHeaders({ anonymous: true })).toEqual({ 'X-MM-Session-ID': 'session-uuid', 'X-MM-Visitor-ID': 'visitor-uuid' });
  });

  it.each(['unset', 'denied'] as const)('%s: no visitor id', async (consent) => {
    h.consent = consent;
    const headers = await authHeaders();
    expect(headers).not.toHaveProperty('X-MM-Visitor-ID');
    expect(headers['X-MM-Session-ID']).toBe('session-uuid');
  });

  it('a throwing visitor id read never breaks the request', async () => {
    h.consent = 'granted';
    h.visitorThrows = true;
    expect(await authHeaders()).toEqual({ 'X-MM-Session-ID': 'session-uuid', Authorization: 'Bearer tok' });
  });

  it('translator deployments never send it', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEPLOY_ROLE', 'translator');
    h.consent = 'granted';
    expect(await authHeaders()).not.toHaveProperty('X-MM-Visitor-ID');
  });

  it('authedFetch puts it on the wire with consent, and a caller value still wins', async () => {
    h.consent = 'granted';
    const f = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', f);
    await authedFetch('https://api.test/api/upload', { method: 'POST' });
    expect(new Headers((f.mock.calls[0] as unknown as [string, RequestInit])[1].headers).get('X-MM-Visitor-ID')).toBe('visitor-uuid');
    await authedFetch('https://api.test/api/upload', { headers: { 'X-MM-Visitor-ID': 'caller' } });
    expect(new Headers((f.mock.calls[1] as unknown as [string, RequestInit])[1].headers).get('X-MM-Visitor-ID')).toBe('caller');
    h.consent = 'denied';
    await authedFetch('https://api.test/api/upload');
    expect(new Headers((f.mock.calls[2] as unknown as [string, RequestInit])[1].headers).has('X-MM-Visitor-ID')).toBe(false);
  });
});
