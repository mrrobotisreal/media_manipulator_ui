/**
 * MM145 decision 13: POST /api/account/sync carries the analytics identity headers, or
 * the API drops server_signup_completed as skipped_no_identity. The visitor id follows
 * the same consent rule as every API call (lib/auth/visitorHeader.ts).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ consent: true }));
vi.mock('@/lib/analytics/session', () => ({ getSessionId: () => 'session-uuid' }));
vi.mock('@/lib/analytics/identity', () => ({ getVisitorId: () => 'visitor-uuid' }));
vi.mock('@/lib/analytics/consent-bridge', () => ({ canCapture: () => h.consent }));

import { syncAccount } from './accountApi';

afterEach(() => {
  vi.unstubAllGlobals();
  h.consent = true;
});

async function syncHeaders(): Promise<Record<string, string>> {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ tier: 'free' }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  await syncAccount('token-1', { signupSource: 'promo_signup_premium' });
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toMatch(/\/account\/sync$/);
  return init.headers as Record<string, string>;
}

describe('syncAccount', () => {
  it('sends X-MM-Visitor-ID and X-MM-Session-ID with the bearer token (analytics consent)', async () => {
    const headers = await syncHeaders();
    expect(headers.Authorization).toBe('Bearer token-1');
    expect(headers['X-MM-Visitor-ID']).toBe('visitor-uuid');
    expect(headers['X-MM-Session-ID']).toBe('session-uuid');
    expect(headers['Content-Type']).toBe('application/json');
  });

  it('omits X-MM-Visitor-ID without analytics consent, keeping the session id', async () => {
    h.consent = false;
    const headers = await syncHeaders();
    expect(headers['X-MM-Visitor-ID']).toBeUndefined();
    expect(headers['X-MM-Session-ID']).toBe('session-uuid');
  });
});
