/**
 * MM153: the featured-reviews read. Null (so the marquee renders nothing) on a 404 (feature
 * off, as in production today), any error and a malformed body; malformed rows are dropped.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fixtureReviews } from '@/components/reviews/reviews.fixtures';
import { apiReviewLocale, isPublicReview, loadFeaturedReviews, parseFeatured } from './featured';

afterEach(() => vi.unstubAllGlobals());

const respond = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

describe('loadFeaturedReviews', () => {
  it('asks for the page locale and 24 cards with a 5-minute revalidate', async () => {
    const fetchMock = respond(200, { reviews: fixtureReviews(8), total_featured: 8 });
    vi.stubGlobal('fetch', fetchMock);
    const out = await loadFeaturedReviews('pt-BR');
    expect(out?.reviews).toHaveLength(8);
    expect(out?.total_featured).toBe(8);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit & { next: { revalidate: number } }];
    expect(url).toMatch(/\/reviews\/featured\?locale=pt-br&limit=24$/);
    expect(init.next).toEqual({ revalidate: 300 });
  });

  it.each([404, 503, 500])('returns null on HTTP %i', async (status) => {
    vi.stubGlobal('fetch', respond(status, { error: 'reviews_unavailable' }));
    expect(await loadFeaturedReviews('en-US')).toBeNull();
  });

  it('returns null when the network fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed'); }));
    expect(await loadFeaturedReviews('en-US')).toBeNull();
  });

  it('returns null on a body that is not the envelope', async () => {
    vi.stubGlobal('fetch', respond(200, { items: [] }));
    expect(await loadFeaturedReviews('en-US')).toBeNull();
  });
});

describe('parseFeatured / isPublicReview', () => {
  it('drops malformed rows and keeps good ones', () => {
    const [good] = fixtureReviews(1);
    const out = parseFeatured({
      reviews: [good, { ...good, id: '' }, { ...good, rating: 6 }, { ...good, tier: 'operator' }, { ...good, body: '  ' }, { ...good, created_at: 'nope' }, null],
      total_featured: 9,
    });
    expect(out?.reviews).toEqual([good]);
  });

  it('accepts the anonymous, site-wide shape (nulls)', () => {
    const [r] = fixtureReviews(1);
    expect(isPublicReview({ ...r, display_name: null, role: null, tool: null })).toBe(true);
  });

  it('normalises the locale to the API form', () => {
    expect(apiReviewLocale('zh_TW')).toBe('zh-tw');
  });
});
