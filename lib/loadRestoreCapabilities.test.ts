import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadRestoreCapabilities, parseRestoreCapabilities } from './loadRestoreCapabilities';

const body = {
  enabled: true,
  maxClipSeconds: 12,
  recommendedClipSeconds: 8,
  maxFrames: 360,
  maxSourceWidth: 1280,
  maxSourceHeight: 720,
  maxUploadSizeBytes: 1073741824,
  resultLinkTtlSeconds: 3600,
  models: [{ id: 'realesrgan', group: 'frame', displayName: 'Real-ESRGAN', scales: [2, 4], available: true, estSecondsPerFrame: 0.8 }],
};

afterEach(() => vi.unstubAllGlobals());

describe('MM194: the server read of the restoration capabilities', () => {
  it('parses the API contract', () => {
    const caps = parseRestoreCapabilities(body)!;
    expect(caps.maxClipSeconds).toBe(12);
    expect(caps.models[0]).toMatchObject({ id: 'realesrgan', available: true });
  });

  it('a missing or malformed field makes the whole body null (no invented value)', () => {
    expect(parseRestoreCapabilities(null)).toBeNull();
    expect(parseRestoreCapabilities({ ...body, maxClipSeconds: '12' })).toBeNull();
    expect(parseRestoreCapabilities({ ...body, models: [{ id: 'x' }] })).toBeNull();
    const { enabled: _enabled, ...noEnabled } = body;
    expect(parseRestoreCapabilities(noEnabled)).toBeNull();
  });

  it('GET /video-restore/capabilities with ISR; null on 503, on a network error and on a bad body', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    expect((await loadRestoreCapabilities(60))?.maxSourceWidth).toBe(1280);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { next?: { revalidate?: number } }];
    expect(url).toMatch(/\/video-restore\/capabilities$/);
    expect(init.next?.revalidate).toBe(60);

    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"not configured"}', { status: 503 })));
    expect(await loadRestoreCapabilities()).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    expect(await loadRestoreCapabilities()).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not json', { status: 200 })));
    expect(await loadRestoreCapabilities()).toBeNull();
  });
});
