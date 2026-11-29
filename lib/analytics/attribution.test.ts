/**
 * MM145 decision 2/3: the merch QR `m=` mapping, UTM precedence, the 30-day landing
 * touch, and the consent rules for storing it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const consent = vi.hoisted(() => ({ value: 'granted' as 'granted' | 'unset' | 'denied' }));
vi.mock('./consent-bridge', () => ({ analyticsConsent: () => consent.value }));

import {
  clearLandingTouch,
  parseAttribution,
  parseMerchItem,
  readLandingTouch,
  recordLandingTouch,
  resolveUTM,
  TOUCH_KEY,
  TOUCH_TTL_MS,
} from './attribution';

const go = (path: string) => window.history.pushState(null, '', path);
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  consent.value = 'granted';
  window.localStorage.clear();
  go('/');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('parseAttribution', () => {
  it('maps ?m=hoodie to the merch QR UTM', () => {
    expect(parseAttribution('?m=hoodie')).toEqual({
      source: 'merch',
      medium: 'qr',
      campaign: 'merch',
      content: 'hoodie',
    });
  });

  it('lowercases the item and accepts digits and hyphens', () => {
    expect(parseAttribution('?m=Cap-Black-2')?.content).toBe('cap-black-2');
  });

  it.each([
    ['empty', '?m='],
    ['space', '?m=hood%20ie'],
    ['underscore', '?m=cap_black'],
    ['too long', `?m=${'a'.repeat(41)}`],
    ['script', '?m=%3Cscript%3E'],
    ['unicode', '?m=h%C3%B6odie'],
  ])('rejects a malformed item (%s)', (_label, search) => {
    expect(parseAttribution(search)).toBeUndefined();
  });

  it('accepts a 40-character item', () => {
    expect(parseMerchItem('a'.repeat(40))).toBe('a'.repeat(40));
  });

  it('a URL with its own utm_* wins over m=, unchanged', () => {
    expect(parseAttribution('?m=hoodie&utm_source=winapps&utm_medium=referral&utm_campaign=portfolio')).toEqual({
      source: 'winapps',
      medium: 'referral',
      campaign: 'portfolio',
    });
  });

  it('reads every utm_* field and trims and caps them', () => {
    const long = 'x'.repeat(300);
    const utm = parseAttribution(`?utm_source=%20site%20&utm_medium=article&utm_campaign=${long}&utm_term=t&utm_content=c`);
    expect(utm).toEqual({ source: 'site', medium: 'article', campaign: 'x'.repeat(256), term: 't', content: 'c' });
  });

  it('returns undefined with no attribution at all', () => {
    expect(parseAttribution('?checkout=success')).toBeUndefined();
    expect(parseAttribution('')).toBeUndefined();
    expect(parseAttribution('?utm_source=')).toBeUndefined();
  });
});

describe('landing touch', () => {
  it('stores the attributed landing and keeps attributing later pages', () => {
    go('/sign-up?m=hoodie');
    const touch = recordLandingTouch(1_000);
    expect(touch).toMatchObject({ landing_pathname: '/sign-up', ts: 1_000, utm: { content: 'hoodie' } });
    expect(JSON.parse(window.localStorage.getItem(TOUCH_KEY)!).utm.medium).toBe('qr');

    // Navigation to a page with no attribution: the stored touch answers.
    go('/pricing');
    expect(recordLandingTouch(2_000)).toBeNull();
    expect(resolveUTM(2_000)).toEqual({ source: 'merch', medium: 'qr', campaign: 'merch', content: 'hoodie' });
  });

  it('does not store anything for an unattributed page', () => {
    go('/pricing');
    expect(recordLandingTouch()).toBeNull();
    expect(window.localStorage.getItem(TOUCH_KEY)).toBeNull();
  });

  it('last touch wins', () => {
    go('/sign-up?m=mug');
    recordLandingTouch(1_000);
    go('/?utm_source=winapps&utm_medium=referral');
    recordLandingTouch(2_000);
    go('/tools');
    expect(resolveUTM(3_000)).toEqual({ source: 'winapps', medium: 'referral' });
  });

  it("the URL's own UTM beats the stored touch", () => {
    go('/sign-up?m=mug');
    recordLandingTouch(1_000);
    go('/blog?utm_source=newsletter&utm_medium=email');
    expect(resolveUTM(2_000)).toEqual({ source: 'newsletter', medium: 'email' });
  });

  it('expires at 30 days', () => {
    go('/sign-up?m=tote');
    recordLandingTouch(0);
    go('/');
    expect(resolveUTM(TOUCH_TTL_MS)?.content).toBe('tote');
    expect(resolveUTM(TOUCH_TTL_MS + 1)).toBeUndefined();
    // And the expired record is removed, not just ignored.
    expect(window.localStorage.getItem(TOUCH_KEY)).toBeNull();
  });

  it('TTL is 30 days', () => {
    expect(TOUCH_TTL_MS).toBe(30 * DAY);
  });

  it('is not written under denied consent', () => {
    consent.value = 'denied';
    go('/sign-up?m=hoodie');
    expect(recordLandingTouch()).toBeNull();
    expect(window.localStorage.getItem(TOUCH_KEY)).toBeNull();
  });

  it('is written under unset consent (same class as mm.a.session)', () => {
    consent.value = 'unset';
    go('/sign-up?m=hoodie');
    expect(recordLandingTouch()).not.toBeNull();
  });

  it('clearLandingTouch removes it', () => {
    go('/sign-up?m=hoodie');
    recordLandingTouch();
    clearLandingTouch();
    expect(window.localStorage.getItem(TOUCH_KEY)).toBeNull();
    go('/');
    expect(resolveUTM()).toBeUndefined();
  });

  it.each([
    ['not JSON', '{nope'],
    ['no utm', JSON.stringify({ ts: 1, referrer: '', landing_pathname: '/' })],
    ['bad ts', JSON.stringify({ utm: { source: 'x' }, ts: 'yesterday' })],
    ['null', 'null'],
  ])('ignores and removes a malformed stored touch (%s)', (_label, raw) => {
    window.localStorage.setItem(TOUCH_KEY, raw);
    expect(readLandingTouch(2)).toBeNull();
    expect(resolveUTM(2)).toBeUndefined();
  });

  it('survives blocked storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceeded');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    go('/sign-up?m=hoodie');
    expect(() => recordLandingTouch()).not.toThrow();
    expect(resolveUTM()?.content).toBe('hoodie');
    go('/');
    expect(resolveUTM()).toBeUndefined();
  });
});

describe('session UTM uses the same resolver', () => {
  it('a session that starts on a later page of an attributed visit is attributed', async () => {
    const session = await import('./session');
    session.resetSessionCacheForTests();
    go('/sign-up?m=sticker');
    recordLandingTouch();
    go('/tools');
    window.localStorage.removeItem('mm.a.session');
    expect(session.getSessionRecord().utm).toEqual({
      source: 'merch',
      medium: 'qr',
      campaign: 'merch',
      content: 'sticker',
    });
    session.resetSessionCacheForTests();
  });
});
