/**
 * Landing-touch attribution (MM145 decision 2 and 3).
 *
 * WHY THIS EXISTS. UTM parameters used to be read from the CURRENT URL only, so the
 * moment a visitor who arrived on `/sign-up?utm_source=winapps` clicked through to
 * `/pricing`, every later batch said "direct". The merch QR codes make that worse:
 * the scan lands on `/sign-up?m=hoodie`, and the signup happens one or two pages later.
 *
 * WHAT IT DOES.
 *   - `parseAttribution(search)` reads utm_* from a query string, or, when the URL has
 *     no utm_* of its own, maps the short QR param `m=<item>` onto
 *     `{source:'merch', medium:'qr', campaign:'merch', content:<item>}`.
 *   - `recordLandingTouch()` stores the last attributed landing as `mm.a.touch`
 *     (`{utm, referrer, landing_pathname, ts}`) for 30 days. Last touch wins.
 *   - `resolveUTM()` is the one resolver both the batch context and a new session use:
 *     the URL's UTM when present, else the stored touch while it is younger than 30 days.
 *
 * CONSENT, exactly as the rest of the SDK. Under `unset` the touch MAY be written: it is
 * the same class of record as `mm.a.session`, which already stores the session's UTM,
 * and nothing is transmitted until the visitor grants. Under `denied` it is never
 * written, and `clearLandingTouch()` removes it (wired to the consent gate's deny).
 *
 * Server side, session-level first value wins (COALESCE) and visitor/person keep their
 * first touch, so re-sending the stored touch on later batches cannot overwrite an
 * earlier attribution.
 *
 * Every storage access is wrapped: blocked storage (Safari private mode, a full quota)
 * degrades to URL-only attribution, never to a throw.
 */

import { analyticsConsent } from './consent-bridge';

export const TOUCH_KEY = 'mm.a.touch';

/** 30 days: the window a stored landing touch keeps attributing later batches. */
export const TOUCH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** The QR item slug: `hoodie`, `mug`, `cap-black`. Checked after lowercasing. */
export const MERCH_ITEM_PATTERN = /^[a-z0-9-]{1,40}$/;

export interface AttributionUTM {
  source?: string;
  medium?: string;
  campaign?: string;
  term?: string;
  content?: string;
}

export interface LandingTouch {
  utm: AttributionUTM;
  referrer: string;
  landing_pathname: string;
  ts: number;
}

// The analytics server's own truncation limits (internal/ingest/validate.go
// normalizeUTM / Referrer / Pathname). Capping on write keeps a hostile or broken
// link from parking a megabyte in localStorage.
const UTM_LIMITS: Record<keyof AttributionUTM, number> = {
  source: 128,
  medium: 128,
  campaign: 256,
  term: 256,
  content: 256,
};
const REFERRER_LIMIT = 2048;
const PATHNAME_LIMIT = 512;

const UTM_FIELDS = Object.keys(UTM_LIMITS) as Array<keyof AttributionUTM>;

function clean(value: unknown, limit: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, limit) : undefined;
}

function sanitizeUTM(raw: unknown): AttributionUTM | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const utm: AttributionUTM = {};
  for (const field of UTM_FIELDS) {
    const value = clean((raw as Record<string, unknown>)[field], UTM_LIMITS[field]);
    if (value) utm[field] = value;
  }
  return Object.keys(utm).length > 0 ? utm : undefined;
}

/**
 * The merch item from `m=`, or undefined when absent or malformed. Lowercased first,
 * so a hand-typed `?m=Hoodie` still counts.
 */
export function parseMerchItem(raw: string | null | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const item = raw.trim().toLowerCase();
  return MERCH_ITEM_PATTERN.test(item) ? item : undefined;
}

/**
 * Attribution carried by a query string, or undefined when it carries none.
 *
 * Precedence: any utm_* in the URL wins outright (a full UTM link is never rewritten,
 * whatever `m` says); otherwise a well-formed `m=<item>` becomes the merch QR UTM.
 */
export function parseAttribution(search: string): AttributionUTM | undefined {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(search);
  } catch {
    return undefined;
  }
  const fromUtm = sanitizeUTM({
    source: params.get('utm_source'),
    medium: params.get('utm_medium'),
    campaign: params.get('utm_campaign'),
    term: params.get('utm_term'),
    content: params.get('utm_content'),
  });
  if (fromUtm) return fromUtm;
  const item = parseMerchItem(params.get('m'));
  if (!item) return undefined;
  return { source: 'merch', medium: 'qr', campaign: 'merch', content: item };
}

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** The stored landing touch, or null when absent, malformed or older than the TTL. */
export function readLandingTouch(now = Date.now()): LandingTouch | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(TOUCH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LandingTouch> | null;
    const utm = sanitizeUTM(parsed?.utm);
    const ts = parsed?.ts;
    if (!utm || typeof ts !== 'number' || !Number.isFinite(ts)) {
      store.removeItem(TOUCH_KEY);
      return null;
    }
    // Expired, or dated in the future by a skewed clock: either way it no longer says
    // anything about this visit.
    if (now - ts > TOUCH_TTL_MS || ts - now > TOUCH_TTL_MS) {
      store.removeItem(TOUCH_KEY);
      return null;
    }
    return {
      utm,
      referrer: clean(parsed?.referrer, REFERRER_LIMIT) ?? '',
      landing_pathname: clean(parsed?.landing_pathname, PATHNAME_LIMIT) ?? '',
      ts,
    };
  } catch {
    return null;
  }
}

/**
 * Store the current page as the landing touch when its URL carries attribution.
 * Called on every page load and route change. Never writes under denied consent.
 * Returns the touch it wrote, or null.
 */
export function recordLandingTouch(now = Date.now()): LandingTouch | null {
  if (typeof window === 'undefined') return null;
  try {
    if (analyticsConsent() === 'denied') return null;
    const utm = parseAttribution(window.location.search);
    if (!utm) return null;
    const touch: LandingTouch = {
      utm,
      referrer: clean(typeof document !== 'undefined' ? document.referrer : '', REFERRER_LIMIT) ?? '',
      landing_pathname: clean(window.location.pathname, PATHNAME_LIMIT) ?? '',
      ts: now,
    };
    storage()?.setItem(TOUCH_KEY, JSON.stringify(touch));
    return touch;
  } catch {
    return null;
  }
}

/** Remove the stored touch: consent denied, or a DSR forget. */
export function clearLandingTouch(): void {
  try {
    storage()?.removeItem(TOUCH_KEY);
  } catch {
    // Blocked storage holds nothing to clear.
  }
}

/**
 * The UTM that attributes events right now: the URL's own when it has any, else the
 * stored touch within its TTL. Undefined when neither says anything.
 */
export function resolveUTM(now = Date.now()): AttributionUTM | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const fromUrl = parseAttribution(window.location.search);
    if (fromUrl) return fromUrl;
    return readLandingTouch(now)?.utm;
  } catch {
    return undefined;
  }
}
