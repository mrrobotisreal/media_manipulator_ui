/**
 * Previews are not downloads: the bytes come from the owner's inline route /result/:jobId
 * (which the API does not count as server_download_served) and no client download event fires.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ authedFetch: vi.fn(), track: vi.fn() }));
vi.mock('@/lib/auth/authedFetch', () => ({ authedFetch: h.authedFetch }));
vi.mock('@/lib/analytics/client', () => ({ analytics: { track: h.track } }));
vi.mock('@/lib/utils', async (orig) => ({ ...(await orig<typeof import('@/lib/utils')>()), getBaseURL: () => 'https://api.test/api' }));

import { fetchResultPreview } from './previewFetch';

afterEach(() => {
  h.authedFetch.mockReset();
  h.track.mockReset();
});

describe('fetchResultPreview', () => {
  it('reads the inline route with identity and emits no analytics', async () => {
    h.authedFetch.mockResolvedValue(new Response('png-bytes', { status: 200 }));
    const blob = await fetchResultPreview('job 1');
    expect(await blob.text()).toBe('png-bytes');
    expect(h.authedFetch).toHaveBeenCalledWith('https://api.test/api/result/job%201');
    expect(h.track).not.toHaveBeenCalled();
  });

  it('a non-2xx throws with the status (404/410 = retention passed)', async () => {
    h.authedFetch.mockResolvedValue(new Response('', { status: 404, statusText: 'Not Found' }));
    await expect(fetchResultPreview('gone')).rejects.toMatchObject({ status: 404 });
    expect(h.track).not.toHaveBeenCalled();
  });
});
