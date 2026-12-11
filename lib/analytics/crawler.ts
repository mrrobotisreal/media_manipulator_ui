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
 *      crawler too. It also sets a session cookie `mm_crawler=1` (MM232 decision 6,
 *      option B, Mitch 2026-12-11): sessionStorage is per tab, the cookie also covers new
 *      tabs and windows of the same browser session, and a page that finds only the cookie
 *      copies the flag into its sessionStorage. The API's `IsMMCrawler` reads the same
 *      cookie. Mitch decided this needs no Privacy Policy change.
 *
 * The cookie is set in that one case only, never for an ordinary visitor: no Expires or
 * Max-Age (it ends with the browser session), Path=/, SameSite=Lax, Secure on https, and
 * Domain=.media-manipulator.com only on media-manipulator.com or a subdomain of it.
 *
 * Nothing here can throw: every storage, cookie and navigator access is wrapped. Rate
 * limits, quotas and the tools themselves never look at this; it only labels analytics.
 *
 * Tiny and dependency-free on purpose: the transport imports it on first load.
 */

/** The query parameter (and value `1`) that marks the first page of a crawler visit. */
export const MM_CRAWLER_QUERY_PARAM = 'mm_crawler';

/** The sessionStorage key that remembers it for the rest of the tab session. */
export const MM_CRAWLER_STORAGE_KEY = 'mm_crawler';

/** The session cookie that remembers it for the rest of the browser session (decision 6, B). */
export const MM_CRAWLER_COOKIE = 'mm_crawler';

/**
 * The site's registrable domain: `SITE_ORIGIN` (lib/seo.ts) without `www.`. Written out
 * rather than imported, because lib/seo.ts pulls in the whole tool catalog and this module
 * ships on first load; `crawler.test.ts` pins it to `SITE_ORIGIN`.
 */
export const MM_CRAWLER_COOKIE_DOMAIN = 'media-manipulator.com';

const COOKIE_PATTERN = /(?:^|;\s*)mm_crawler=([^;]*)/;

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
 * The `Set-Cookie`-style string for the crawler's session cookie on a page at `protocol`
 * and `hostname`. Pure. No Expires or Max-Age, so the browser drops it when its session
 * ends; Domain only on the site's own domain or a subdomain (a preview or localhost gets a
 * host-only cookie).
 */
export function mmCrawlerCookie(protocol: string, hostname: string): string {
  const host = hostname.toLowerCase();
  const own = host === MM_CRAWLER_COOKIE_DOMAIN || host.endsWith(`.${MM_CRAWLER_COOKIE_DOMAIN}`);
  const domain = own ? `; Domain=.${MM_CRAWLER_COOKIE_DOMAIN}` : '';
  const secure = protocol === 'https:' ? '; Secure' : '';
  return `${MM_CRAWLER_COOKIE}=1; Path=/; SameSite=Lax${domain}${secure}`;
}

/** Whether this browser session carries `mm_crawler=1`. Cannot throw. */
function hasCrawlerCookie(): boolean {
  try {
    const match = COOKIE_PATTERN.exec(document.cookie);
    return match !== null && match[1].trim() === '1';
  } catch {
    // No document or cookies blocked: no cookie.
    return false;
  }
}

/**
 * Read the current URL: on `mm_crawler=1`, remember the visit as the crawler's for the rest
 * of the tab session, and set the session cookie for the browser session. Returns whether
 * the visit is remembered as the crawler's.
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
  try {
    document.cookie = mmCrawlerCookie(window.location.protocol, window.location.hostname);
  } catch {
    // Cookies blocked: sessionStorage and the in-memory flag still cover this tab.
  }
  return true;
}

/**
 * True when this browser visit is the MMCrawler: its user agent says so, this tab session
 * saw `mm_crawler=1` (now or on an earlier page), or the browser session carries the
 * `mm_crawler=1` cookie (another tab saw it; the flag is then copied into this tab's
 * sessionStorage). Cannot throw.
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
    // Storage blocked: fall through to the cookie and the URL.
  }
  if (hasCrawlerCookie()) {
    remembered = true;
    try {
      window.sessionStorage.setItem(MM_CRAWLER_STORAGE_KEY, '1');
    } catch {
      // Storage blocked: the in-memory flag and the cookie still cover this tab.
    }
    return true;
  }
  return rememberCrawlerFromUrl();
}

/** For tests: forget the in-memory flag (a new page load or tab starts with none). */
export function resetMMCrawlerClientForTests(): void {
  remembered = false;
}
