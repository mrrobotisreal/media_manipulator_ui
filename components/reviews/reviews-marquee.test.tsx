/**
 * MM153: the marquee threshold (nothing below 8), one row for 8-15, two from 16, the loop's
 * duplicates hidden from assistive tech, null on any fetch failure, and the pause button +
 * view event (the client island).
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const track = vi.fn();
vi.mock('@/lib/analytics', () => ({
  analytics: { track: (...args: unknown[]) => track(...args) },
  EVENTS: { REVIEWS_MARQUEE_VIEWED: 'reviews_marquee_viewed', REVIEWS_MARQUEE_PAUSED: 'reviews_marquee_paused' },
}));

import { fixtureReviews } from './reviews.fixtures';
import {
  marqueeDuration,
  marqueeRows,
  REVIEWS_MARQUEE_MIN,
  ReviewsMarquee,
  ReviewsMarqueeSection,
} from './reviews-marquee';
import { REVIEWS_MARQUEE_PAUSED_KEY, resetReviewsMarqueePauseForTests, ReviewsMarqueeShell } from './reviews-marquee-shell';

const section = (n: number, locale = 'en-US') =>
  renderToStaticMarkup(<ReviewsMarqueeSection reviews={fixtureReviews(n)} locale={locale} page="home" />);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  track.mockReset();
  window.sessionStorage.clear();
  resetReviewsMarqueePauseForTests();
});

describe('threshold and rows', () => {
  it('the threshold is 8', () => expect(REVIEWS_MARQUEE_MIN).toBe(8));

  it('7 cards render nothing at all (no heading, no gap)', () => {
    expect(section(7)).toBe('');
    expect(section(0)).toBe('');
  });

  it('8 cards: one row, every card once in the real list', () => {
    const html = section(8);
    expect(html.match(/data-marquee-row="/g)).toHaveLength(1);
    expect(html).toContain('From people who use it');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const real = doc.querySelectorAll('[data-marquee-copy="0"] [data-review-card]');
    expect(real).toHaveLength(8);
  });

  it('15 cards: still one row; 16 cards: two rows split by alternating index, the second reversed', () => {
    expect(section(15).match(/data-marquee-row="/g)).toHaveLength(1);
    const doc = new DOMParser().parseFromString(section(16), 'text/html');
    const rows = doc.querySelectorAll('[data-marquee-row]');
    expect(rows).toHaveLength(2);
    const ids = (row: Element) => [...row.querySelectorAll('[data-marquee-copy="0"] [data-review-card]')].map((c) => c.getAttribute('data-review-card'));
    expect(ids(rows[0])).toEqual(fixtureReviews(16).filter((_, i) => i % 2 === 0).map((r) => r.id));
    expect(ids(rows[1])).toEqual(fixtureReviews(16).filter((_, i) => i % 2 === 1).map((r) => r.id));
    expect(rows[0].querySelector('[data-reverse]')).toBeNull();
    expect(rows[1].querySelectorAll('[data-reverse]').length).toBeGreaterThan(0);
  });

  it('marqueeRows / marqueeDuration (about 40 s per 8 cards)', () => {
    expect(marqueeRows([1, 2, 3, 4, 5, 6, 7])).toEqual([]);
    expect(marqueeRows([1, 2, 3, 4, 5, 6, 7, 8])).toEqual([[1, 2, 3, 4, 5, 6, 7, 8]]);
    expect(marqueeDuration(8)).toBe('40s');
    expect(marqueeDuration(12)).toBe('60s');
  });

  it('no aggregate: no average, no rating count, no JSON-LD', () => {
    const html = section(16);
    expect(html).not.toMatch(/application\/ld\+json|aggregateRating|average/i);
  });
});

describe('screen readers and keyboard', () => {
  it('the first copy is a list; every repeat is aria-hidden and inert', () => {
    const doc = new DOMParser().parseFromString(section(8), 'text/html');
    const copies = doc.querySelectorAll('[data-marquee-copy]');
    expect(copies.length).toBeGreaterThanOrEqual(2);
    const [first, ...rest] = [...copies];
    expect(first.tagName).toBe('UL');
    expect(first.getAttribute('role')).toBe('list');
    expect(first.hasAttribute('aria-hidden')).toBe(false);
    expect(first.hasAttribute('inert')).toBe(false);
    for (const copy of rest) {
      expect(copy.getAttribute('aria-hidden')).toBe('true');
      expect(copy.hasAttribute('inert')).toBe(true);
    }
  });

  it('the section is labelled by its h2 and carries .mm-motion-always and pause-on-hover', () => {
    const doc = new DOMParser().parseFromString(section(8), 'text/html');
    const el = doc.querySelector('section[data-reviews-marquee]')!;
    expect(el.className).toMatch(/mm-motion-always/);
    const h2 = doc.getElementById(el.getAttribute('aria-labelledby')!)!;
    expect(h2.tagName).toBe('H2');
    expect(doc.querySelector('[data-marquee-row]')!.hasAttribute('data-pause-on-hover')).toBe(true);
  });

  it('a mask fades the edges (no coloured overlay)', () => {
    expect(section(8)).toMatch(/mask-image:linear-gradient\(to_right,transparent,#000_8%,#000_92%,transparent\)/);
  });
});

describe('ReviewsMarquee (fetching server component)', () => {
  const run = async (fetchImpl: () => Promise<Response>) => {
    vi.stubGlobal('fetch', vi.fn(fetchImpl));
    const el = await ReviewsMarquee({ locale: 'en-US', page: 'pricing' });
    return el ? renderToStaticMarkup(el) : '';
  };

  it('a 404 (reviews off) renders nothing', async () => {
    expect(await run(async () => new Response('{"error":"not found"}', { status: 404 }))).toBe('');
  });

  it('a network error renders nothing', async () => {
    expect(await run(async () => { throw new TypeError('fetch failed'); })).toBe('');
  });

  it('7 real reviews render nothing; 8 render the section', async () => {
    const ok = (n: number) => async () => new Response(JSON.stringify({ reviews: fixtureReviews(n), total_featured: n }), { status: 200 });
    expect(await run(ok(7))).toBe('');
    expect(await run(ok(8))).toContain('data-reviews-marquee="pricing"');
  });
});

describe('pause button and events (client island)', () => {
  let observers: { cb: IntersectionObserverCallback; disconnect: ReturnType<typeof vi.fn> }[];
  beforeEach(() => {
    observers = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        disconnect = vi.fn();
        constructor(cb: IntersectionObserverCallback) {
          observers.push({ cb, disconnect: this.disconnect });
        }
        observe() {}
        unobserve() {}
        takeRecords() { return []; }
      },
    );
  });

  const mount = () =>
    render(
      <ReviewsMarqueeShell page="sign_up" cardCount={16} rows={2} heading="From people who use it" labels={{ pause: 'Pause the reviews', play: 'Play the reviews' }}>
        <p>cards</p>
      </ReviewsMarqueeShell>,
    );
  const fire = (ratio: number) =>
    act(() => observers.forEach((o) => o.cb([{ isIntersecting: ratio > 0, intersectionRatio: ratio } as IntersectionObserverEntry], {} as IntersectionObserver)));

  it('toggles aria-pressed, the section attribute and the label hint', () => {
    mount();
    const button = screen.getByRole('button', { name: 'Pause the reviews' });
    const el = document.querySelector('section')!;
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(el.getAttribute('data-marquee-paused')).toBe('false');
    fireEvent.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.getAttribute('title')).toBe('Play the reviews');
    expect(el.getAttribute('data-marquee-paused')).toBe('true');
    fireEvent.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('persists for the visit in sessionStorage', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Pause the reviews' }));
    expect(window.sessionStorage.getItem(REVIEWS_MARQUEE_PAUSED_KEY)).toBe('1');
    cleanup();
    resetReviewsMarqueePauseForTests();
    mount();
    expect(screen.getByRole('button', { name: 'Pause the reviews' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('still toggles when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    mount();
    const button = screen.getByRole('button', { name: 'Pause the reviews' });
    fireEvent.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    vi.restoreAllMocks();
  });

  it('reviews_marquee_paused fires on pause only', () => {
    mount();
    const button = screen.getByRole('button', { name: 'Pause the reviews' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(track.mock.calls.filter(([n]) => n === 'reviews_marquee_paused')).toEqual([['reviews_marquee_paused', { page: 'sign_up' }]]);
  });

  it('reviews_marquee_viewed fires once, at >= 50 % visible', () => {
    mount();
    fire(0.3);
    expect(track).not.toHaveBeenCalled();
    fire(0.6);
    fire(1);
    expect(track.mock.calls).toEqual([['reviews_marquee_viewed', { page: 'sign_up', card_count: 16, rows: 2 }]]);
  });
});
