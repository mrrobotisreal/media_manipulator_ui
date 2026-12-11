import { describe, expect, it, vi } from 'vitest';

import { fetchPublicFeatures, type FeaturesFetcher } from './api';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('fetchPublicFeatures (GET /api/features, MM190)', () => {
  it('reads both switches from {API}/features', async () => {
    const fetcher = vi.fn<FeaturesFetcher>(async () => json(200, { reviews: true, feedback: false }));
    expect(await fetchPublicFeatures(fetcher)).toEqual({ reviews: true, feedback: false, stems6: false, speakers: false, connector: false, upscale8x: false, upscale8xMethod: {}, upscaleMaxOutputPixels: null });
    expect(String(fetcher.mock.calls[0][0])).toMatch(/\/api\/features$/);
  });

  it('an API without the route (gin plain 404) is null, not an error', async () => {
    const fetcher = async () => new Response('404 page not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
    expect(await fetchPublicFeatures(fetcher)).toBeNull();
  });

  it('a switch it does not send reads off; unknown fields are ignored', async () => {
    expect(await fetchPublicFeatures(async () => json(200, { feedback: true, darkroomAgent: true }))).toEqual({ reviews: false, feedback: true, stems6: false, speakers: false, connector: false, upscale8x: false, upscale8xMethod: {}, upscaleMaxOutputPixels: null });
  });

  it('MM201: stems6 is read when the API sends it, and only a literal true is on', async () => {
    expect(await fetchPublicFeatures(async () => json(200, { reviews: false, feedback: false, stems6: true }))).toEqual({ reviews: false, feedback: false, stems6: true, speakers: false, connector: false, upscale8x: false, upscale8xMethod: {}, upscaleMaxOutputPixels: null });
    expect((await fetchPublicFeatures(async () => json(200, { feedback: false, stems6: 'true' })))?.stems6).toBe(false);
  });

  it('MM200: speakers is read when the API sends it, and only a literal true is on', async () => {
    expect(await fetchPublicFeatures(async () => json(200, { reviews: false, feedback: false, speakers: true }))).toEqual({ reviews: false, feedback: false, stems6: false, speakers: true, connector: false, upscale8x: false, upscale8xMethod: {}, upscaleMaxOutputPixels: null });
    expect((await fetchPublicFeatures(async () => json(200, { feedback: false, speakers: 'true' })))?.speakers).toBe(false);
  });

  it('MM209: connector is read when the API sends it, and only a literal true is on', async () => {
    expect((await fetchPublicFeatures(async () => json(200, { feedback: false, connector: true })))?.connector).toBe(true);
    expect((await fetchPublicFeatures(async () => json(200, { feedback: false, connector: 1 })))?.connector).toBe(false);
  });

  it('MM195: upscale8x, its methods and the result limit are read; an older API reads as off with no limit', async () => {
    const on = await fetchPublicFeatures(async () =>
      json(200, {
        feedback: false,
        upscale8x: true,
        upscale8xMethod: { 'realesr-animevideov3': 'x4x2', 'realesrgan-x4plus': 'x4x4half', bogus: 'x3' },
        upscaleMaxOutputPixels: 67108864,
      }),
    );
    expect(on).toMatchObject({
      upscale8x: true,
      upscale8xMethod: { 'realesr-animevideov3': 'x4x2', 'realesrgan-x4plus': 'x4x4half' },
      upscaleMaxOutputPixels: 67108864,
    });
    // MM195 API with 8x off: the limit still counts for 2x and 4x.
    expect(await fetchPublicFeatures(async () => json(200, { feedback: false, upscale8x: false, upscaleMaxOutputPixels: 67108864 }))).toMatchObject({
      upscale8x: false,
      upscale8xMethod: {},
      upscaleMaxOutputPixels: 67108864,
    });
    // Before MM195: nothing said, so off and no limit of the form's own.
    expect(await fetchPublicFeatures(async () => json(200, { feedback: false }))).toMatchObject({ upscale8x: false, upscale8xMethod: {}, upscaleMaxOutputPixels: null });
    expect((await fetchPublicFeatures(async () => json(200, { feedback: false, upscale8x: 'true', upscaleMaxOutputPixels: -1 })))).toMatchObject({ upscale8x: false, upscaleMaxOutputPixels: null });
  });

  it('throws on any other status, a malformed body and a network failure', async () => {
    await expect(fetchPublicFeatures(async () => json(503, { error: 'x' }))).rejects.toThrow('http_503');
    await expect(fetchPublicFeatures(async () => json(200, null))).rejects.toThrow('malformed');
    await expect(fetchPublicFeatures(async () => json(200, { reviews: true }))).rejects.toThrow('malformed');
    await expect(fetchPublicFeatures(async () => new Response('<html>', { status: 200 }))).rejects.toThrow();
    await expect(fetchPublicFeatures(async () => { throw new TypeError('offline'); })).rejects.toThrow('offline');
  });
});
