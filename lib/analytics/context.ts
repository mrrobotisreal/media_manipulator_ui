/**
 * Context assembly: the standard block that rides along on every event.
 *
 * WHY CONTEXT AND PROPERTIES ARE DIFFERENT THINGS. Everything in here maps to a TYPED
 * COLUMN on the server's `events` table — indexed, groupable, cheap to filter on.
 * Anything put in `properties` instead lands in a jsonb blob that only two partial
 * GIN indexes touch. So `tool_slug`, `tier` and `page_type` belong here, and
 * `duration_ms` belongs in properties. Getting this backwards is the difference
 * between a query that runs in milliseconds and one that scans a partition.
 *
 * The page/device block is computed once per page and cached, because it cannot change
 * without a navigation or a resize — and recomputing `navigator.userAgent` parsing on
 * every event in a 100-event batch would be pure waste.
 */

import { stripLocalePrefix } from '@/i18n/locales';

import { resolveUTM } from './attribution';
import { pageTypeFromPathname, type MediaKind, type Tier } from './events';
import type { WireContext } from './queue';

/** Mutable context the app pushes into the SDK: tier, and the current tool. */
export interface ContextPatch {
  tier?: Tier;
  tool_slug?: string | null;
  media_kind?: MediaKind;
  page_type?: string;
}

let overrides: ContextPatch = {};

/**
 * The raw pathname the `page_type` override was set on. The override describes THAT page
 * only: between a navigation and the provider's next setContext (one frame later), an
 * event on the new page must derive its own page_type rather than inherit the old one.
 */
let pageTypePath: string | null = null;

/** Cached device block, invalidated on resize. */
let deviceCache: Partial<WireContext> | null = null;
let deviceCacheWidth = 0;

/**
 * Merge a patch into the persistent context.
 *
 * `tool_slug: null` explicitly CLEARS the slug — distinct from `undefined`, which
 * leaves it alone. That distinction matters when leaving a tool page: the homepage
 * converter deliberately sets `null` so its events are not attributed to whichever
 * tool the visitor looked at previously.
 */
export function setContext(patch: ContextPatch): void {
  const next: ContextPatch = { ...overrides };
  if ('tier' in patch && patch.tier) next.tier = patch.tier;
  if ('tool_slug' in patch) {
    if (patch.tool_slug === null) {
      delete next.tool_slug;
    } else if (patch.tool_slug !== undefined) {
      next.tool_slug = patch.tool_slug;
    }
  }
  if ('media_kind' in patch) {
    if (patch.media_kind === undefined) {
      delete next.media_kind;
    } else {
      next.media_kind = patch.media_kind;
    }
  }
  if ('page_type' in patch && patch.page_type) {
    next.page_type = patch.page_type;
    pageTypePath = typeof window !== 'undefined' ? window.location.pathname || '' : null;
  }
  overrides = next;
}

export function getContextOverrides(): ContextPatch {
  return { ...overrides };
}

export function resetContext(): void {
  overrides = {};
  pageTypePath = null;
}

/** Current tier, for callers that need to read it (upgrade CTA attribution). */
export function getTier(): Tier {
  return overrides.tier || 'anonymous';
}

/**
 * Current tool slug, or null when not inside a tool.
 *
 * For the handful of callers that are NOT React components and therefore cannot read
 * `useToolAnalytics()` — specifically `jobTimings.markJobStarted`, which needs the slug so
 * that `peekJobToolSlug` can attribute a job's duration to the right tool later.
 *
 * Reading it off the persistent context rather than taking it as a parameter is what makes
 * it correct: the ToolAnalyticsProvider has already written the slug here, so this can
 * never disagree with the slug the tool's own events carry. Two hooks used to pass a
 * hardcoded `null` instead, which made `peekJobToolSlug` return nothing for the two
 * highest-volume tools on the site.
 */
export function getToolSlug(): string | null {
  return overrides.tool_slug ?? null;
}

/**
 * Coarse device classification from the viewport.
 *
 * Viewport width rather than user-agent sniffing: it is what actually determines the
 * layout the visitor sees, it needs no UA database to stay current, and it does not
 * add to the fingerprinting surface. The trade-off is that a phone in landscape can
 * read as a tablet, which is a rounding error against the question these buckets
 * answer ("is the mobile funnel worse than desktop?").
 */
function deviceTypeFromViewport(width: number): string {
  if (width <= 0) return 'other';
  if (width < 768) return 'mobile';
  if (width < 1024) return 'tablet';
  return 'desktop';
}

/**
 * Browser family and major version from the user agent.
 *
 * Order matters: Edge and Opera both contain "Chrome", and Chrome contains "Safari".
 * Checking specific-before-generic is the whole trick. We keep only the MAJOR version
 * — a minor version is fingerprinting-grade detail we have no use for.
 */
function parseBrowser(ua: string): { browser: string; version: string } {
  const tests: Array<[string, RegExp]> = [
    ['Edge', /Edg\/(\d+)/],
    ['Opera', /OPR\/(\d+)/],
    ['Samsung Internet', /SamsungBrowser\/(\d+)/],
    ['Firefox', /Firefox\/(\d+)/],
    ['Chrome', /Chrome\/(\d+)/],
    ['Safari', /Version\/(\d+).*Safari/],
  ];
  for (const [name, pattern] of tests) {
    const match = ua.match(pattern);
    if (match) return { browser: name, version: match[1] || '' };
  }
  return { browser: 'other', version: '' };
}

function parseOS(ua: string): string {
  if (/Windows NT/.test(ua)) return 'Windows';
  // iPadOS 13+ reports as Macintosh, so the touch check has to come first.
  if (/iPhone|iPod/.test(ua)) return 'iOS';
  if (/iPad/.test(ua)) return 'iPadOS';
  if (/Android/.test(ua)) return 'Android';
  if (/Mac OS X|Macintosh/.test(ua)) {
    if (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1) return 'iPadOS';
    return 'macOS';
  }
  if (/CrOS/.test(ua)) return 'ChromeOS';
  if (/Linux/.test(ua)) return 'Linux';
  return 'other';
}

/** Effective connection type from the Network Information API, when available. */
function connectionType(): string | undefined {
  try {
    const connection = (
      navigator as Navigator & { connection?: { effectiveType?: string } }
    ).connection;
    return connection?.effectiveType || undefined;
  } catch {
    return undefined;
  }
}

function deviceBlock(): Partial<WireContext> {
  if (typeof window === 'undefined') return {};
  const width = window.innerWidth || 0;
  if (deviceCache && deviceCacheWidth === width) return deviceCache;

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const { browser, version } = parseBrowser(ua);

  deviceCache = {
    device_type: deviceTypeFromViewport(width),
    browser,
    browser_version: version,
    os: parseOS(ua),
    viewport_width: width || undefined,
    viewport_height: window.innerHeight || undefined,
    locale: typeof navigator !== 'undefined' ? navigator.language || undefined : undefined,
    timezone: resolvedTimezone(),
    connection_type: connectionType(),
  };
  deviceCacheWidth = width;
  return deviceCache;
}

function resolvedTimezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/**
 * The UTM that attributes this batch: the URL's own utm_* (or the merch QR `m=` param,
 * MM145), else the stored landing touch while it is under 30 days old. See
 * ./attribution.ts.
 */
export function currentUTM(): WireContext['utm'] {
  return resolveUTM();
}

/**
 * The page an event belongs to: url, locale-neutral pathname and page_type.
 *
 * Captured AT TRACK TIME and sent per event (MM145). It used to be part of the batch
 * context, which is built at FLUSH time: a batch flushed a few seconds after a
 * navigation would have stamped the new page onto every event from the old one. The
 * server merges per-event context over the batch default field by field, so these three
 * fields simply ride on the event.
 *
 * `pathname` is the LOCALE-NEUTRAL logical page (/es/tools/x → /tools/x): every
 * pathname-keyed aggregation downstream — the admin live view's top pathnames,
 * daily_anonymous_counts, session entry/exit — should group a page's traffic across
 * locales, not split it six ways. `url` keeps the exact locale-prefixed address, so
 * per-locale analysis stays possible from the raw rows. The URL is stripped of its query
 * string and fragment: the query can carry a password-reset token, a presigned URL
 * signature, or an email address, and none of that belongs in an analytics store. UTM
 * parameters are extracted into their own typed fields first, so nothing analytically
 * useful is lost.
 *
 * `rawPathname` overrides the current location: `page_leave` belongs to the page being
 * left, which is no longer `window.location` by the time the route effect runs. With an
 * explicit pathname the page_type is derived from it, because the persistent override
 * still describes whichever page set it last.
 */
export function buildPageContext(rawPathname?: string): WireContext {
  if (typeof window === 'undefined') return {};
  const explicit = typeof rawPathname === 'string' && rawPathname !== '';
  const raw = explicit ? rawPathname : window.location.pathname || '';
  const pathname = stripLocalePrefix(raw);
  return {
    url: `${window.location.origin}${raw}`,
    pathname,
    page_type:
      (!explicit && overrides.page_type && pageTypePath === raw ? overrides.page_type : undefined) ||
      pageTypeFromPathname(pathname),
  };
}

/**
 * Build the batch-level context: what is shared by every event in this flush and cannot
 * be wrong for an earlier event in the same document — the referrer (fixed per document
 * load), the attributing UTM, and the device block.
 *
 * Sending it once per batch rather than once per event is a real saving — on a 100-event
 * batch the device/UTM block would otherwise be repeated a hundred times. The page
 * fields (url, pathname, page_type) and the tier/tool snapshot are per event; see
 * buildPageContext and buildEventContext.
 */
export function buildBatchContext(): WireContext {
  if (typeof window === 'undefined') return {};
  const context: WireContext = {
    referrer: typeof document !== 'undefined' ? document.referrer || undefined : undefined,
    utm: currentUTM(),
    ...deviceBlock(),
  };
  // Drop the absent keys so the envelope carries only what it says.
  for (const key of Object.keys(context) as Array<keyof WireContext>) {
    if (context[key] === undefined) delete context[key];
  }
  return context;
}

/**
 * What the dev inspector shows as "context": the batch block plus the current page and
 * the persistent tier/tool overrides, i.e. what an event tracked right now resolves to.
 */
export function buildDebugContext(): WireContext {
  if (typeof window === 'undefined') return {};
  return {
    ...buildBatchContext(),
    ...buildPageContext(),
    tier: overrides.tier || 'anonymous',
    tool_slug: overrides.tool_slug || undefined,
    media_kind: overrides.media_kind || undefined,
  };
}

/**
 * Build one event's context at TRACK time (MM145): the page it happened on, the tier and
 * tool snapshot from the persistent context, and the call site's explicit options, which
 * win. Only defined keys are kept, so a common event carries url + pathname + page_type
 * + tier and nothing else.
 *
 * Tier and tool are snapshotted here rather than at flush for the same reason as the page:
 * a sign-in or leaving a tool between tracking and flushing must not rewrite the past.
 */
export function buildEventContext(options?: {
  tool_slug?: string | null;
  media_kind?: MediaKind;
  job_id?: string;
  feature?: string;
  page_type?: string;
  pathname?: string;
}): WireContext {
  const context: WireContext = { ...buildPageContext(options?.pathname) };
  context.tier = overrides.tier || 'anonymous';
  const slug = options?.tool_slug || overrides.tool_slug;
  if (slug) context.tool_slug = slug;
  const kind = options?.media_kind || overrides.media_kind;
  if (kind) context.media_kind = kind;
  if (options?.job_id) context.job_id = options.job_id;
  if (options?.feature) context.feature = options.feature;
  if (options?.page_type) context.page_type = options.page_type;
  return context;
}

/** Invalidate the device cache. Wired to `resize` by the provider. */
export function invalidateDeviceCache(): void {
  deviceCache = null;
  deviceCacheWidth = -1;
}
