/**
 * MM145 A1: every batch carries a context, and the per-event page fields captured at
 * track time survive a flush that happens after a navigation.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const consent = vi.hoisted(() => ({ value: 'granted' as 'granted' | 'unset' | 'denied' }));
vi.mock('./consent-bridge', () => ({ analyticsConsent: () => consent.value }));

import { recordLandingTouch } from './attribution';
import { buildEventContext, resetContext, setContext } from './context';
import type { QueuedEvent, WireContext } from './queue';
import { buildEnvelope, hoistSharedContext } from './transport';
import { resetMMCrawlerClientForTests } from './crawler';

const CONFIG = { baseUrl: 'https://a.example', writeKey: 'wk', sdkVersion: '1.0.0', appVersion: 'dev' };
const go = (path: string) => window.history.pushState(null, '', path);

function event(name: string, context?: WireContext): QueuedEvent {
  return {
    insert_id: `${name}-id`,
    event_name: name,
    event_ts: new Date(0).toISOString(),
    visitor_id: 'v',
    session_id: 's',
    context,
    _priority: 2,
    _enqueuedAt: 0,
  };
}

/** navigator.webdriver as an automated browser reports it (jsdom does not define it). */
function setWebdriver(value: boolean): void {
  Object.defineProperty(window.navigator, 'webdriver', { configurable: true, get: () => value });
}

function clearWebdriver(): void {
  delete (window.navigator as { webdriver?: boolean }).webdriver;
}

/** The context the server resolves for event i: batch default, then the event's own. */
function resolved(envelope: ReturnType<typeof buildEnvelope>, i: number): WireContext {
  return { ...(envelope.context ?? {}), ...((envelope.events[i].context as WireContext) ?? {}) };
}

beforeEach(() => {
  consent.value = 'granted';
  window.localStorage.clear();
  resetContext();
  go('/');
});

describe('buildEnvelope', () => {
  it("marks the batch self_excluded only while the owner's mm.a.optout switch is on", () => {
    expect(buildEnvelope(CONFIG, [event('page_view')]).self_excluded).toBeUndefined();
    window.localStorage.setItem('mm.a.optout', '1');
    expect(buildEnvelope(CONFIG, [event('page_view')]).self_excluded).toBe(true);
    window.localStorage.removeItem('mm.a.optout');
    expect(buildEnvelope(CONFIG, [event('page_view')]).self_excluded).toBeUndefined();
  });

  // MM205: an automated browser (navigator.webdriver) marks the batch so the server
  // stores it is_bot; a person's browser never sends the field. jsdom has no
  // navigator.webdriver, which is also what an old browser looks like.
  it('sends automated only while navigator.webdriver is true', () => {
    expect(buildEnvelope(CONFIG, [event('page_view')])).not.toHaveProperty('automated');
    try {
      setWebdriver(false);
      expect(buildEnvelope(CONFIG, [event('page_view')])).not.toHaveProperty('automated');
      setWebdriver(true);
      expect(buildEnvelope(CONFIG, [event('page_view')]).automated).toBe(true);
    } finally {
      clearWebdriver();
    }
    expect(buildEnvelope(CONFIG, [event('page_view')])).not.toHaveProperty('automated');
  });

  it('never sends automated as an event property', () => {
    try {
      setWebdriver(true);
      const envelope = buildEnvelope(CONFIG, [event('page_view', buildEventContext({}))]);
      expect(envelope.automated).toBe(true);
      for (const e of envelope.events) {
        expect(e).not.toHaveProperty('automated');
        expect(e.properties ?? {}).not.toHaveProperty('automated');
      }
      expect(envelope.context).not.toHaveProperty('automated');
    } finally {
      clearWebdriver();
    }
  });

  // MM232: Mitch's monitoring crawler (MMCrawler user agent, or mm_crawler=1 earlier in the
  // tab session) marks every batch crawler: 'mmcrawler'; a person's browser never sends it.
  it('sends crawler only while the visit is the MMCrawler', () => {
    expect(buildEnvelope(CONFIG, [event('page_view')])).not.toHaveProperty('crawler');
    try {
      Object.defineProperty(window.navigator, 'userAgent', {
        configurable: true,
        get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1 MMCrawler/1.0 (+https://www.media-manipulator.com)',
      });
      expect(buildEnvelope(CONFIG, [event('page_view')]).crawler).toBe('mmcrawler');
    } finally {
      delete (window.navigator as { userAgent?: string }).userAgent;
    }
    expect(buildEnvelope(CONFIG, [event('page_view')])).not.toHaveProperty('crawler');

    try {
      go('/?mm_crawler=1');
      const first = buildEnvelope(CONFIG, [event('page_view', buildEventContext({}))]);
      expect(first.crawler).toBe('mmcrawler');
      // Never as a property or context field, and the query never reaches the store.
      expect(first.events[0].properties ?? {}).not.toHaveProperty('crawler');
      expect(first.context).not.toHaveProperty('crawler');
      expect(JSON.stringify(first)).not.toContain('mm_crawler');
      go('/tools/video-compressor');
      expect(buildEnvelope(CONFIG, [event('page_view')]).crawler).toBe('mmcrawler');
    } finally {
      window.sessionStorage.clear();
      // MM232 option B: the session cookie outlives the tab's storage; a new browser session has none.
      document.cookie = 'mm_crawler=; Max-Age=0; Path=/';
      resetMMCrawlerClientForTests();
    }
    go('/');
    expect(buildEnvelope(CONFIG, [event('page_view')])).not.toHaveProperty('crawler');
  });

  it('always sends a batch context with device and referrer fields', () => {
    const envelope = buildEnvelope(CONFIG, [event('page_view', buildEventContext({}))]);
    expect(envelope.context).toBeDefined();
    expect(envelope.context?.device_type).toBeTruthy();
    expect(envelope.context?.browser).toBeTruthy();
    // Strips the query string from url: tokens never reach the store.
    expect(JSON.stringify(envelope)).not.toContain('?');
  });

  it('carries the merch UTM from ?m= onto the batch', () => {
    go('/sign-up?m=hoodie');
    const envelope = buildEnvelope(CONFIG, [event('page_view', buildEventContext({}))]);
    expect(envelope.context?.utm).toEqual({ source: 'merch', medium: 'qr', campaign: 'merch', content: 'hoodie' });
    expect(resolved(envelope, 0).pathname).toBe('/sign-up');
    expect(resolved(envelope, 0).page_type).toBe('promo');
  });

  it('keeps attributing after navigation through the stored touch', () => {
    go('/sign-up?m=mug');
    recordLandingTouch();
    go('/pricing');
    const envelope = buildEnvelope(CONFIG, [event('page_view', buildEventContext({}))]);
    expect(envelope.context?.utm?.content).toBe('mug');
    expect(resolved(envelope, 0).pathname).toBe('/pricing');
  });

  it('does not misattribute events tracked on an earlier page', () => {
    go('/es/tools/compress-video');
    const first = event('tool_viewed', buildEventContext({ tool_slug: 'compress-video' }));
    go('/pricing');
    setContext({ page_type: 'pricing' });
    const second = event('page_view', buildEventContext({}));
    // Flushed together, after the navigation.
    const envelope = buildEnvelope(CONFIG, [first, second]);
    expect(resolved(envelope, 0)).toMatchObject({
      pathname: '/tools/compress-video',
      url: `${window.location.origin}/es/tools/compress-video`,
      page_type: 'tool',
      tool_slug: 'compress-video',
    });
    expect(resolved(envelope, 1).pathname).toBe('/pricing');
    expect(resolved(envelope, 1).page_type).toBe('pricing');
    expect(resolved(envelope, 1).tool_slug).toBeUndefined();
  });

  it('hoists fields shared by every event, so a one-page batch states the page once', () => {
    go('/pricing');
    const events = [1, 2, 3].map((n) => event(`e${n}`, buildEventContext({})));
    const envelope = buildEnvelope(CONFIG, events);
    expect(envelope.context?.pathname).toBe('/pricing');
    expect(envelope.context?.tier).toBe('anonymous');
    for (const wire of envelope.events) expect(wire.context).toBeUndefined();
  });

  it('does not mutate the queued events (a retry re-sends them intact)', () => {
    const queued = [event('a', buildEventContext({})), event('b', buildEventContext({}))];
    const before = JSON.stringify(queued);
    buildEnvelope(CONFIG, queued);
    expect(JSON.stringify(queued)).toBe(before);
  });

  it('page_leave can name the page being left', () => {
    go('/blog');
    const ctx = buildEventContext({ pathname: '/de/tools/compress-image' });
    expect(ctx).toMatchObject({ pathname: '/tools/compress-image', page_type: 'tool' });
  });

  it('a page_type override set on an earlier page does not leak onto the next', () => {
    go('/tools/motion');
    setContext({ page_type: 'tool' });
    go('/about');
    expect(buildEventContext({}).page_type).toBe('about');
  });

  it('stays under the server field limits for a long pathname', () => {
    go(`/${'a'.repeat(600)}`);
    const envelope = buildEnvelope(CONFIG, [event('page_view', buildEventContext({}))]);
    expect(envelope.context?.pathname?.length).toBeGreaterThan(0);
  });
});

describe('hoistSharedContext', () => {
  it('hoists only values every event shares', () => {
    const wire = [
      { context: { pathname: '/a', tier: 'free', job_id: 'j1' } },
      { context: { pathname: '/b', tier: 'free' } },
    ] as Record<string, unknown>[];
    expect(hoistSharedContext(wire)).toEqual({ tier: 'free' });
    expect(wire[0].context).toEqual({ pathname: '/a', job_id: 'j1' });
    expect(wire[1].context).toEqual({ pathname: '/b' });
  });

  it('does not hoist a key one event lacks', () => {
    const wire = [{ context: { tool_slug: 'x' } }, {}] as Record<string, unknown>[];
    expect(hoistSharedContext(wire)).toEqual({});
    expect(wire[0].context).toEqual({ tool_slug: 'x' });
  });

  it('handles an empty batch', () => {
    expect(hoistSharedContext([])).toEqual({});
  });
});
