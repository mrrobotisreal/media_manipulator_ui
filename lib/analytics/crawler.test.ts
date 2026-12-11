/**
 * MM232: the MMCrawler is recognised by its user agent or by `mm_crawler=1`, which is
 * remembered for the rest of the tab session; the client then sends no anonymous count.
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
  MM_CRAWLER_STORAGE_KEY,
  rememberCrawlerFromUrl,
  resetMMCrawlerClientForTests,
} from './crawler';
import { EVENTS } from './events';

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

/** A new page load in the same tab: sessionStorage survives, module memory does not. */
const nextDocument = () => resetMMCrawlerClientForTests();

/** A new tab session: nothing survives. */
function freshSession(): void {
  window.sessionStorage.clear();
  resetMMCrawlerClientForTests();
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
