import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  joinWaitlist,
  platformsProp,
  readLinkState,
  validateWaitlist,
  waitlistOutcome,
  withoutLinkState,
  type WaitlistForm,
} from './api';
import { appWaitlistHidden } from './visibility';
import { EVENTS, EVENT_PRIORITY, PRIORITY_HIGH, PRIORITY_NORMAL } from '@/lib/analytics/events';
import { validateDevEvent } from '@/lib/analytics/devValidation';

const form = (over: Partial<WaitlistForm> = {}): WaitlistForm => ({
  email: 'me@example.com',
  android: true,
  ios: false,
  website: '',
  ...over,
});

describe('validateWaitlist (MM180)', () => {
  it('needs an address with a dotted domain, then at least one phone', () => {
    expect(validateWaitlist(form())).toBeNull();
    expect(validateWaitlist(form({ email: '' }))).toBe('email');
    expect(validateWaitlist(form({ email: 'me@localhost' }))).toBe('email');
    expect(validateWaitlist(form({ email: 'Me <me@example.com>' }))).toBe('email');
    expect(validateWaitlist(form({ email: '  me@example.com  ' }))).toBeNull();
    expect(validateWaitlist(form({ android: false }))).toBe('platforms');
    expect(validateWaitlist(form({ android: false, ios: true }))).toBeNull();
    // The address is checked first, like the API.
    expect(validateWaitlist(form({ email: 'x', android: false }))).toBe('email');
  });

  it('names the ticked boxes for analytics', () => {
    expect(platformsProp({ android: true, ios: false })).toBe('android');
    expect(platformsProp({ android: false, ios: true })).toBe('ios');
    expect(platformsProp({ android: true, ios: true })).toBe('android_ios');
  });
});

describe('waitlistOutcome', () => {
  it('maps each API answer onto a form state', () => {
    expect(waitlistOutcome(202, { status: 'accepted' })).toEqual({ kind: 'sent' });
    expect(waitlistOutcome(400, { error: 'invalid_waitlist', field: 'email' })).toEqual({ kind: 'invalid', field: 'email' });
    expect(waitlistOutcome(400, { error: 'invalid_waitlist', field: 'platforms' })).toEqual({ kind: 'invalid', field: 'platforms' });
    expect(waitlistOutcome(400, { error: 'invalid_waitlist', field: 'body' })).toEqual({ kind: 'error' });
    expect(waitlistOutcome(502, { error: 'waitlist_send_failed' })).toEqual({ kind: 'error' });
    expect(waitlistOutcome(503, { error: 'waitlist_unavailable' })).toEqual({ kind: 'try_later' });
    expect(waitlistOutcome(429, null)).toEqual({ kind: 'try_later' });
    expect(waitlistOutcome(500, null)).toEqual({ kind: 'try_later' });
    expect(waitlistOutcome(404, 'nope')).toEqual({ kind: 'error' });
  });
});

describe('joinWaitlist', () => {
  it('posts the contract body with the session header', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ status: 'accepted' }), { status: 202 }));
    const out = await joinWaitlist(
      { form: form({ email: ' me@example.com ', ios: true }), placement: 'footer', locale: 'de-DE', sessionId: 's1' },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(out).toEqual({ kind: 'sent' });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/waitlist$/);
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('X-MM-Session-ID')).toBe('s1');
    expect(JSON.parse(String(init.body))).toEqual({
      email: 'me@example.com',
      platforms: ['android', 'ios'],
      locale: 'de-DE',
      source: 'footer',
      website: '',
    });
  });

  it('a request that never answers is "try later", never a throw', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(
      joinWaitlist({ form: form(), placement: 'home', locale: 'en-US' }, { fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).resolves.toEqual({ kind: 'try_later' });
  });
});

describe('link states', () => {
  it('reads only the four states the API redirects with', () => {
    expect(readLinkState('?waitlist=confirmed')).toBe('confirmed');
    expect(readLinkState('?a=1&waitlist=removed')).toBe('removed');
    expect(readLinkState('?waitlist=expired')).toBe('expired');
    expect(readLinkState('?waitlist=unknown')).toBe('unknown');
    expect(readLinkState('?waitlist=hacked')).toBeNull();
    expect(readLinkState('')).toBeNull();
  });

  it('drops the parameter and keeps the rest of the address', () => {
    expect(withoutLinkState('https://media-manipulator.com/de/?waitlist=confirmed')).toBe('/de/');
    expect(withoutLinkState('https://media-manipulator.com/?a=1&waitlist=removed#x')).toBe('/?a=1#x');
  });
});

describe('appWaitlistHidden (MM180 decision 5)', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('shows on ordinary pages in every locale', () => {
    for (const path of ['/', '/de', '/ru/tools', '/tools/compress-video', '/pricing', '/zh-cn/about']) {
      expect(appWaitlistHidden(path), path).toBe(false);
    }
  });

  it('hides on embeds, /dr, /lab and the editors', () => {
    for (const path of [
      '/embed/studio',
      '/dr',
      '/dr/files',
      '/lab',
      '/ru/lab',
      '/motion/p1',
      '/photo/p1',
      '/tools/content-studio',
      '/de/tools/aperture',
      '/tools/motion',
      '/tools/medi',
    ]) {
      expect(appWaitlistHidden(path), path).toBe(true);
    }
    // A page whose name only starts like an editor's keeps it.
    expect(appWaitlistHidden('/tools/motion-blur')).toBe(false);
  });

  it('hides everywhere on a translator deployment', () => {
    vi.stubEnv('NEXT_PUBLIC_DEPLOY_ROLE', 'translator');
    expect(appWaitlistHidden('/')).toBe(true);
    expect(appWaitlistHidden('/pricing')).toBe(true);
  });
});

describe('app waitlist events (MM180, catalog bb61a31)', () => {
  const check = (name: string, properties: Record<string, unknown>) =>
    validateDevEvent(name, { properties, context: { page_type: 'home' } } as never, { page_type: 'home' } as never);

  it('registers both names with the catalog priorities', () => {
    expect(EVENTS.APP_WAITLIST_OPENED).toBe('app_waitlist_opened');
    expect(EVENTS.APP_WAITLIST_SENT).toBe('app_waitlist_sent');
    expect(EVENT_PRIORITY.app_waitlist_opened).toBe(PRIORITY_NORMAL);
    expect(EVENT_PRIORITY.app_waitlist_sent).toBe(PRIORITY_HIGH);
  });

  it('accepts exactly placement (+ platforms) and refuses an address', () => {
    expect(check('app_waitlist_opened', { placement: 'home' })).toEqual([]);
    expect(check('app_waitlist_sent', { placement: 'footer', platforms: 'android_ios' })).toEqual([]);
    expect(check('app_waitlist_opened', { placement: 'header' })).not.toEqual([]);
    expect(check('app_waitlist_sent', { placement: 'home', platforms: 'ios', email: 'me@example.com' })).not.toEqual([]);
  });
});
