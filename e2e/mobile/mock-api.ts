import { readFileSync } from 'node:fs';
import type { Page, Route } from '@playwright/test';

/**
 * MM179: the API and analytics service, answered inside the browser (`page.route`), so the
 * phone pass needs no stack. Shapes follow `lib/auth/accountApi.ts` (tiers, usage),
 * `lib/useConvertFile.ts` (presign, complete), `lib/useGetJobStatus.ts` (job) and
 * `lib/imageRestoreTypes.ts` (capabilities). The numbers are placeholders for the mock only:
 * the page prints whatever the API returns.
 *
 * A job goes processing (40%), processing (80%), completed over three polls, and the result
 * is the uploaded file itself, so the result panel has real bytes to show.
 */
const GB = 1024 * 1024 * 1024;
const anonymousLimits = {
  opsPerDay: 5,
  aiOpsPerDay: 3,
  exportsPerDay: 5,
  maxFileBytes: 200 * 1024 * 1024,
  maxVideoSeconds: 300,
  maxOutputHeight: 1080,
  maxLadderHeight: 720,
  studioProjects: 1,
  priorityGpu: false,
  resultRetentionHours: 24,
  adsRemoved: false,
};
export const tiers = {
  tiers: [
    { tier: 'anonymous', limits: anonymousLimits },
    { tier: 'free', limits: { ...anonymousLimits, opsPerDay: 30, aiOpsPerDay: 10, maxFileBytes: GB, maxVideoSeconds: 1200, resultRetentionHours: 168 } },
    { tier: 'premium', limits: { ...anonymousLimits, opsPerDay: 300, aiOpsPerDay: 100, maxFileBytes: 5 * GB, maxVideoSeconds: 7200, resultRetentionHours: 720, adsRemoved: true } },
  ],
  premiumPurchasable: true,
  premiumPriceUSD: 8,
  premiumPriceYearlyUSD: 80,
  defaultCurrency: 'usd',
  prices: { usd: { premiumMonthly: 8, premiumYearly: 80, proMonthly: 20, proYearly: 200 } },
};

export interface MockApi {
  /** Paths the page asked for that the mock had no answer for (reported, never fatal). */
  unhandled: string[];
}

export async function mockApi(page: Page, origin: string, resultFile?: string): Promise<MockApi> {
  const state: MockApi = { unhandled: [] };
  const polls = new Map<string, number>();
  const resultBytes = resultFile ? readFileSync(resultFile) : Buffer.alloc(0);
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

  await page.route(`${origin}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/api/, '');
    if (req.method() === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
        },
      });
    }
    // Analytics service: region (US: no banner unless forced), events, consent audit.
    if (path === '/v1/consent/region') return json(route, { region_group: 'gdpr', country_code: 'DE' });
    if (path.startsWith('/v1/')) return json(route, { ok: true });

    if (path === '/tiers') return json(route, tiers);
    if (path === '/account/usage') {
      return json(route, { tier: 'anonymous', limits: anonymousLimits, usage: { ops: 1, ai_ops: 0 }, resetsAt: new Date(Date.now() + 8 * 3600_000).toISOString(), anonymous: true });
    }
    if (path === '/video-upload/presign') {
      return json(route, { uploadUrl: `${origin}/s3-put/clip`, s3Key: 'uploads/clip.mp4', bucket: 'mock', expiresAt: new Date(Date.now() + 600_000).toISOString() });
    }
    if (path.startsWith('/s3-put/')) return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: '' });
    if (path === '/video-upload/complete' || path === '/upload') return json(route, { jobId: 'mock-job-1' });
    const job = path.match(/^\/job\/([^/]+)$/);
    if (job) {
      const n = (polls.get(job[1]) ?? 0) + 1;
      polls.set(job[1], n);
      if (n < 3) return json(route, { status: 'processing', progress: n * 40 });
      return json(route, {
        status: 'completed',
        progress: 100,
        resultSizeBytes: resultBytes.length,
        resultFileName: 'clip-compressed.mp4',
        resultMime: 'video/mp4',
        expiresAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
      });
    }
    if (/^\/(result|download)\/[^/]+$/.test(path)) {
      return route.fulfill({ status: 200, contentType: 'video/mp4', headers: { 'access-control-allow-origin': '*' }, body: resultBytes });
    }
    if (/^\/download\/[^/]+\/link$/.test(path)) {
      return json(route, { url: `${origin}/api/download/mock-job-1`, sizeBytes: resultBytes.length, fileName: 'clip-compressed.mp4' });
    }
    if (path === '/image-restore/capabilities') {
      return json(route, {
        enabled: true, maxSourceWidth: 4096, maxSourceHeight: 4096, maxUploadSizeBytes: 50 * 1024 * 1024,
        maxOutputPixels: 16_000_000, maxOutputs: 3, chainSupported: true,
        models: [{ id: 'realesrgan', kind: 'general', displayName: 'Real-ESRGAN', scales: [2, 4], available: true, estSecondsPerMegapixel: 2 }],
      });
    }
    state.unhandled.push(`${req.method()} ${path}`);
    return json(route, {}, 404);
  });
  return state;
}
