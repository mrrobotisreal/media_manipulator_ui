/**
 * MM232: Mitch's own monitoring crawler ("MMCrawler").
 *
 * Its visits are kept out of the real-user numbers (page views, sessions, visitors,
 * funnels, tool stats) and shown in the admin as their own bot segment. The analytics
 * service does that on its side (`events.is_bot` + `bot_source = 'mmcrawler'`); this
 * module decides, in the browser, that a visit is the crawler, so the transport can say so
 * on every batch (`crawler: 'mmcrawler'` on the envelope).
 *
 * TWO SIGNALS, EITHER COUNTS:
 *
 *   1. The user agent contains "MMCrawler" (any case). The crawler's desktop and iPhone
 *      agents both end in `MMCrawler/1.0 (+https://www.media-manipulator.com)`.
 *   2. `mm_crawler=1` on a page URL. That run is a real Chrome whose agent cannot be
 *      changed, so the parameter is only on the first page of the visit. Seeing it sets
 *      `sessionStorage['mm_crawler'] = '1'` (and an in-memory flag, for a browser that
 *      blocks storage), and every later page view and event in that tab session is the
 *      crawler too.
 *
 * No cookie (MM232 decision 6): nothing on our servers would read one, and the Privacy
 * Policy says our first-party analytics uses no cookies.
 *
 * Nothing here can throw: every storage and navigator access is wrapped. Rate limits,
 * quotas and the tools themselves never look at this; it only labels analytics.
 *
 * Tiny and dependency-free on purpose: the transport imports it on first load.
 */

/** The query parameter (and value `1`) that marks the first page of a crawler visit. */
export const MM_CRAWLER_QUERY_PARAM = 'mm_crawler';

/** The sessionStorage key that remembers it for the rest of the tab session. */
export const MM_CRAWLER_STORAGE_KEY = 'mm_crawler';

/** The bot source the analytics service stores (`events.bot_source`). */
export const MM_CRAWLER_SOURCE = 'mmcrawler' as const;

const USER_AGENT_PATTERN = /mmcrawler/i;

/** In-memory copy of the session flag: holds for this document when storage is blocked. */
let remembered = false;

/** Whether a user agent string is the crawler's. Pure; any case. */
export function isMMCrawlerUserAgent(userAgent: string | null | undefined): boolean {
  return typeof userAgent === 'string' && USER_AGENT_PATTERN.test(userAgent);
}

/**
 * Read the current URL: on `mm_crawler=1`, remember the visit as the crawler's for the rest
 * of the tab session. Returns whether the visit is remembered as the crawler's.
 *
 * Called from `AnalyticsClient.start()` before the first page view, and by
 * `isMMCrawlerClient()` itself, so the first page is caught whatever runs first.
 */
export function rememberCrawlerFromUrl(): boolean {
  if (remembered) return true;
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get(MM_CRAWLER_QUERY_PARAM) !== '1') return false;
  } catch {
    return false;
  }
  remembered = true;
  try {
    window.sessionStorage.setItem(MM_CRAWLER_STORAGE_KEY, '1');
  } catch {
    // Storage blocked or full: the in-memory flag still covers this document.
  }
  return true;
}

/**
 * True when this browser visit is the MMCrawler: its user agent says so, or this tab
 * session saw `mm_crawler=1` (now or on an earlier page). Cannot throw.
 */
export function isMMCrawlerClient(): boolean {
  if (typeof window === 'undefined') return false;
  if (remembered) return true;
  try {
    if (typeof navigator !== 'undefined' && isMMCrawlerUserAgent(navigator.userAgent)) return true;
  } catch {
    // An inaccessible navigator is not the crawler.
  }
  try {
    if (window.sessionStorage.getItem(MM_CRAWLER_STORAGE_KEY) === '1') {
      remembered = true;
      return true;
    }
  } catch {
    // Storage blocked: fall through to the URL.
  }
  return rememberCrawlerFromUrl();
}

/** For tests: forget the in-memory flag (a new tab session starts with none). */
export function resetMMCrawlerClientForTests(): void {
  remembered = false;
}
