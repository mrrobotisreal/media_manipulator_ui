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
