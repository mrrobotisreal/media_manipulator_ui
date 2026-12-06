/**
 * MM145 decision 13: POST /api/account/sync carries the analytics identity headers, or
 * the API drops server_signup_completed as skipped_no_identity.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/analytics/session', () => ({ getSessionId: () => 'session-uuid' }));
vi.mock('@/lib/analytics/identity', () => ({ getVisitorId: () => 'visitor-uuid' }));

import { syncAccount } from './accountApi';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('syncAccount', () => {
  it('sends X-MM-Visitor-ID and X-MM-Session-ID with the bearer token', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ tier: 'free' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await syncAccount('token-1', { signupSource: 'promo_signup_premium' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/account\/sync$/);
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer token-1');
    expect(headers['X-MM-Visitor-ID']).toBe('visitor-uuid');
    expect(headers['X-MM-Session-ID']).toBe('session-uuid');
    expect(headers['Content-Type']).toBe('application/json');
  });
});
