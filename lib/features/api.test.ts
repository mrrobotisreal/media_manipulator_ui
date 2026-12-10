import { describe, expect, it, vi } from 'vitest';

import { fetchPublicFeatures, type FeaturesFetcher } from './api';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('fetchPublicFeatures (GET /api/features, MM190)', () => {
  it('reads both switches from {API}/features', async () => {
    const fetcher = vi.fn<FeaturesFetcher>(async () => json(200, { reviews: true, feedback: false }));
    expect(await fetchPublicFeatures(fetcher)).toEqual({ reviews: true, feedback: false, stems6: false, speakers: false, connector: false });
    expect(String(fetcher.mock.calls[0][0])).toMatch(/\/api\/features$/);
  });

  it('an API without the route (gin plain 404) is null, not an error', async () => {
    const fetcher = async () => new Response('404 page not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
    expect(await fetchPublicFeatures(fetcher)).toBeNull();
  });

  it('a switch it does not send reads off; unknown fields are ignored', async () => {
    expect(await fetchPublicFeatures(async () => json(200, { feedback: true, darkroomAgent: true }))).toEqual({ reviews: false, feedback: true, stems6: false, speakers: false, connector: false });
  });

  it('MM201: stems6 is read when the API sends it, and only a literal true is on', async () => {
    expect(await fetchPublicFeatures(async () => json(200, { reviews: false, feedback: false, stems6: true }))).toEqual({ reviews: false, feedback: false, stems6: true, speakers: false, connector: false });
    expect((await fetchPublicFeatures(async () => json(200, { feedback: false, stems6: 'true' })))?.stems6).toBe(false);
  });

  it('MM200: speakers is read when the API sends it, and only a literal true is on', async () => {
    expect(await fetchPublicFeatures(async () => json(200, { reviews: false, feedback: false, speakers: true }))).toEqual({ reviews: false, feedback: false, stems6: false, speakers: true, connector: false });
    expect((await fetchPublicFeatures(async () => json(200, { feedback: false, speakers: 'true' })))?.speakers).toBe(false);
  });

  it('MM209: connector is read when the API sends it, and only a literal true is on', async () => {
    expect((await fetchPublicFeatures(async () => json(200, { feedback: false, connector: true })))?.connector).toBe(true);
    expect((await fetchPublicFeatures(async () => json(200, { feedback: false, connector: 1 })))?.connector).toBe(false);
  });

  it('throws on any other status, a malformed body and a network failure', async () => {
    await expect(fetchPublicFeatures(async () => json(503, { error: 'x' }))).rejects.toThrow('http_503');
    await expect(fetchPublicFeatures(async () => json(200, null))).rejects.toThrow('malformed');
    await expect(fetchPublicFeatures(async () => json(200, { reviews: true }))).rejects.toThrow('malformed');
    await expect(fetchPublicFeatures(async () => new Response('<html>', { status: 200 }))).rejects.toThrow();
    await expect(fetchPublicFeatures(async () => { throw new TypeError('offline'); })).rejects.toThrow('offline');
  });
});
