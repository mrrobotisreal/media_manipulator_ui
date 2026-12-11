/**
 * MM232: the MMCrawler is recognised by its user agent or by `mm_crawler=1`, which is
 * remembered for the rest of the tab session (sessionStorage) and, since option B
 * (2026-12-11), the browser session (a session cookie); the client then sends no anonymous
 * count.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  consent: 'denied' as 'granted' | 'unset' | 'denied',
  count: vi.fn(),
}));
vi.mock('./consent-bridge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./consent-bridge')>()),
  analyticsConsent: () => h.consent,
  sendAnonymousCount: h.count,
}));

import { AnalyticsClient } from './client';
import {
  isMMCrawlerClient,
  isMMCrawlerUserAgent,
  mmCrawlerCookie,
  MM_CRAWLER_COOKIE_DOMAIN,
  MM_CRAWLER_STORAGE_KEY,
  rememberCrawlerFromUrl,
  resetMMCrawlerClientForTests,
} from './crawler';
import { EVENTS } from './events';
import { SITE_ORIGIN } from '@/lib/seo';

// The agents Mitch gave: desktop Chrome and the iPhone variant, same suffix.
const MMCRAWLER_DESKTOP_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36 MMCrawler/1.0 (+https://www.media-manipulator.com)';
const MMCRAWLER_IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1 MMCrawler/1.0 (+https://www.media-manipulator.com)';
const ORDINARY_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36';

const go = (path: string) => window.history.pushState(null, '', path);

function setUserAgent(ua: string): void {
  Object.defineProperty(window.navigator, 'userAgent', { configurable: true, get: () => ua });
}

function clearUserAgent(): void {
  delete (window.navigator as { userAgent?: string }).userAgent;
}

/** A new page load in the same tab: sessionStorage and cookies survive, module memory does not. */
const nextDocument = () => resetMMCrawlerClientForTests();

/** The crawler's cookie as the page sees it, or null. */
const crawlerCookie = (): string | null => /(?:^|;\s*)mm_crawler=([^;]*)/.exec(document.cookie)?.[1] ?? null;

/**
 * Cookies blocked: reading and writing `document.cookie` throw. An own property on `document`
 * shadows the prototype's accessor; `unblockCookies` deletes it (afterEach does too).
 */
function blockCookies(): void {
  Object.defineProperty(document, 'cookie', {
    configurable: true,
    get: () => {
      throw new Error('blocked');
    },
    set: () => {
      throw new Error('blocked');
    },
  });
}
const unblockCookies = () => delete (document as { cookie?: string }).cookie;

/** A new tab or window in the same browser session: the cookie survives, nothing else does. */
function newTab(): void {
  window.sessionStorage.clear();
  resetMMCrawlerClientForTests();
}

/** A new browser session: nothing survives. */
function freshSession(): void {
  newTab();
  document.cookie = 'mm_crawler=; Max-Age=0; Path=/';
}

beforeEach(() => {
  freshSession();
  clearUserAgent();
  h.consent = 'denied';
  h.count.mockReset();
  go('/');
});

afterEach(() => {
  vi.restoreAllMocks();
  unblockCookies();
  clearUserAgent();
});

describe('isMMCrawlerUserAgent', () => {
  it('matches the desktop and iPhone MMCrawler agents, in any case', () => {
    expect(isMMCrawlerUserAgent(MMCRAWLER_DESKTOP_UA)).toBe(true);
    expect(isMMCrawlerUserAgent(MMCRAWLER_IPHONE_UA)).toBe(true);
    expect(isMMCrawlerUserAgent('something mmcrawler/2.0')).toBe(true);
    expect(isMMCrawlerUserAgent('MMCRAWLER')).toBe(true);
  });

  it('does not match an ordinary browser or nothing', () => {
    expect(isMMCrawlerUserAgent(ORDINARY_CHROME_UA)).toBe(false);
    expect(isMMCrawlerUserAgent('')).toBe(false);
    expect(isMMCrawlerUserAgent(undefined)).toBe(false);
    expect(isMMCrawlerUserAgent(null)).toBe(false);
  });
});

describe('isMMCrawlerClient', () => {
  it('is true for an MMCrawler user agent and false for an ordinary one', () => {
    setUserAgent(ORDINARY_CHROME_UA);
    expect(isMMCrawlerClient()).toBe(false);
    setUserAgent(MMCRAWLER_DESKTOP_UA);
    expect(isMMCrawlerClient()).toBe(true);
    setUserAgent(MMCRAWLER_IPHONE_UA);
    expect(isMMCrawlerClient()).toBe(true);
  });

  it('mm_crawler=1 sets the session flag', () => {
    go('/?mm_crawler=1');
    expect(rememberCrawlerFromUrl()).toBe(true);
    expect(window.sessionStorage.getItem(MM_CRAWLER_STORAGE_KEY)).toBe('1');
    expect(isMMCrawlerClient()).toBe(true);
  });

  it('flags the first page even when nothing remembered it first', () => {
    go('/tools/video-compressor?utm_source=x&mm_crawler=1');
    expect(isMMCrawlerClient()).toBe(true);
    expect(window.sessionStorage.getItem(MM_CRAWLER_STORAGE_KEY)).toBe('1');
  });

  it('keeps flagging later pages of the same session that have no query', () => {
    go('/?mm_crawler=1');
    rememberCrawlerFromUrl();
    go('/tools/video-compressor');
    expect(isMMCrawlerClient()).toBe(true);
    nextDocument();
    go('/pricing');
    expect(isMMCrawlerClient()).toBe(true);
    nextDocument();
    go('/about');
    expect(isMMCrawlerClient()).toBe(true);
  });

  it('a fresh session without the query is not the crawler', () => {
    go('/?mm_crawler=1');
    rememberCrawlerFromUrl();
    freshSession();
    go('/');
    expect(isMMCrawlerClient()).toBe(false);
    expect(window.sessionStorage.getItem(MM_CRAWLER_STORAGE_KEY)).toBeNull();
  });

  it('ignores any other value of mm_crawler', () => {
    for (const value of ['0', 'true', '', 'yes', '11']) {
      freshSession();
      go(`/?mm_crawler=${value}`);
      expect(isMMCrawlerClient()).toBe(false);
    }
    freshSession();
    go('/?mm_crawlers=1');
    expect(isMMCrawlerClient()).toBe(false);
  });

  it('holds for the document when sessionStorage throws, and never throws itself', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(isMMCrawlerClient()).toBe(false);
    go('/?mm_crawler=1');
    expect(() => rememberCrawlerFromUrl()).not.toThrow();
    go('/tools/video-compressor');
    expect(isMMCrawlerClient()).toBe(true);
  });

  it('a fresh session where cookies throw is safe too', () => {
    blockCookies();
    expect(() => isMMCrawlerClient()).not.toThrow();
    expect(isMMCrawlerClient()).toBe(false);
  });

  it('a user agent that cannot be read is not the crawler', () => {
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      get: () => {
        throw new Error('no');
      },
    });
    expect(isMMCrawlerClient()).toBe(false);
  });
});

// MM232 decision 6, option B (Mitch, 2026-12-11): a session cookie as well, so a second tab or
// window of the same browser session is the crawler too. No Privacy Policy change (his call).
describe('the mm_crawler session cookie', () => {
  it('mm_crawler=1 sets the cookie', () => {
    go('/?mm_crawler=1');
    expect(rememberCrawlerFromUrl()).toBe(true);
    expect(crawlerCookie()).toBe('1');
  });

  it('a fresh tab with only the cookie is flagged, and copies the flag into its sessionStorage', () => {
    go('/?mm_crawler=1');
    isMMCrawlerClient();
    newTab();
    expect(window.sessionStorage.getItem(MM_CRAWLER_STORAGE_KEY)).toBeNull();
    go('/pricing');
    expect(isMMCrawlerClient()).toBe(true);
    expect(window.sessionStorage.getItem(MM_CRAWLER_STORAGE_KEY)).toBe('1');
    // Later pages of that tab stay flagged.
    nextDocument();
    go('/about');
    expect(isMMCrawlerClient()).toBe(true);
  });

  it('a normal visitor gets no cookie', () => {
    setUserAgent(ORDINARY_CHROME_UA);
    for (const path of ['/', '/tools/video-compressor?utm_source=x', '/pricing#faq']) {
      go(path);
      expect(rememberCrawlerFromUrl()).toBe(false);
      expect(isMMCrawlerClient()).toBe(false);
    }
    expect(crawlerCookie()).toBeNull();
    expect(document.cookie).not.toContain('mm_crawler');
  });

  it('a crawler user agent alone sets no cookie (the agent is on every request anyway)', () => {
    setUserAgent(MMCRAWLER_DESKTOP_UA);
    expect(isMMCrawlerClient()).toBe(true);
    expect(crawlerCookie()).toBeNull();
  });

  it('other values of mm_crawler set no cookie, and a cookie of another value does not count', () => {
    for (const value of ['0', 'true', '', 'yes', '11']) {
      freshSession();
      go(`/?mm_crawler=${value}`);
      expect(isMMCrawlerClient()).toBe(false);
      expect(crawlerCookie(), value).toBeNull();
    }
    freshSession();
    go('/');
    for (const value of ['0', 'true', 'yes', '11']) {
      document.cookie = `mm_crawler=${value}; Path=/`;
      resetMMCrawlerClientForTests();
      expect(isMMCrawlerClient(), value).toBe(false);
    }
  });

  it('a throwing document.cookie is safe: the tab is still flagged through sessionStorage', () => {
    blockCookies();
    expect(isMMCrawlerClient()).toBe(false);
    go('/?mm_crawler=1');
    expect(() => rememberCrawlerFromUrl()).not.toThrow();
    expect(window.sessionStorage.getItem(MM_CRAWLER_STORAGE_KEY)).toBe('1');
    nextDocument();
    go('/pricing');
    expect(() => isMMCrawlerClient()).not.toThrow();
    expect(isMMCrawlerClient()).toBe(true);
  });

  it('storage and cookies both throwing: the document is still flagged, nothing throws', () => {
    for (const m of ['setItem', 'getItem'] as const) {
      vi.spyOn(Storage.prototype, m).mockImplementation(() => {
        throw new Error('blocked');
      });
    }
    blockCookies();
    go('/?mm_crawler=1');
    expect(() => isMMCrawlerClient()).not.toThrow();
    go('/tools/video-compressor');
    expect(isMMCrawlerClient()).toBe(true);
  });

  it('the cookie: session only (no Expires or Max-Age), Path=/, SameSite=Lax, Secure on https', () => {
    expect(mmCrawlerCookie('https:', 'www.media-manipulator.com')).toBe(
      'mm_crawler=1; Path=/; SameSite=Lax; Domain=.media-manipulator.com; Secure',
    );
    expect(mmCrawlerCookie('http:', 'localhost')).toBe('mm_crawler=1; Path=/; SameSite=Lax');
    for (const c of [mmCrawlerCookie('https:', 'www.media-manipulator.com'), mmCrawlerCookie('http:', 'localhost')]) {
      expect(c).not.toMatch(/expires|max-age/i);
    }
  });

  it('Domain only on media-manipulator.com or a subdomain of it', () => {
    for (const host of ['media-manipulator.com', 'www.media-manipulator.com', 'translate.media-manipulator.com', 'WWW.Media-Manipulator.COM']) {
      expect(mmCrawlerCookie('https:', host), host).toContain('; Domain=.media-manipulator.com');
    }
    for (const host of ['localhost', 'media-manipulator-ui.vercel.app', 'evilmedia-manipulator.com', 'media-manipulator.com.evil.test', '127.0.0.1']) {
      expect(mmCrawlerCookie('https:', host), host).not.toContain('Domain=');
    }
  });

  it('the cookie domain is the site origin without www', () => {
    expect(new URL(SITE_ORIGIN).hostname.replace(/^www\./, '')).toBe(MM_CRAWLER_COOKIE_DOMAIN);
  });

  it('the page sets exactly the cookie mmCrawlerCookie describes', () => {
    const written: string[] = [];
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get: () => '',
      set: (v: string) => void written.push(v),
    });
    go('/?mm_crawler=1');
    rememberCrawlerFromUrl();
    expect(written).toEqual([mmCrawlerCookie(window.location.protocol, window.location.hostname)]);
  });
});

describe('AnalyticsClient and the crawler', () => {
  it('start() remembers mm_crawler=1 before the first page view, for the whole session', () => {
    go('/?mm_crawler=1');
    const client = new AnalyticsClient();
    const stop = client.start();
    try {
      go('/tools/video-compressor');
      nextDocument();
      expect(isMMCrawlerClient()).toBe(true);
    } finally {
      stop();
    }
  });

  it('sends no anonymous count for the crawler under a denial', () => {
    const client = new AnalyticsClient();
    client.track(EVENTS.PAGE_VIEW, { is_initial: true });
    expect(h.count).toHaveBeenCalledTimes(1);

    h.count.mockReset();
    setUserAgent(MMCRAWLER_IPHONE_UA);
    client.track(EVENTS.PAGE_VIEW, { is_initial: true });
    expect(h.count).not.toHaveBeenCalled();

    clearUserAgent();
    go('/?mm_crawler=1');
    client.track(EVENTS.PAGE_VIEW, { is_initial: true });
    go('/pricing');
    client.track(EVENTS.PAGE_VIEW, { is_initial: false });
    expect(h.count).not.toHaveBeenCalled();
  });
});
