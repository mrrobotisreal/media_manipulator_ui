/**
 * MM172: the admin heatmap preview. The admin panel (admin.media-manipulator.com, Pages →
 * a page → Click heatmap) frames the real page as `<path>?heatmap=1` and asks it where its
 * `[data-section]` boxes are. While a page is that preview it must not count as a visit, so
 * this flag is checked by everything that would otherwise report one: the analytics client
 * (`start` and every `track`), consent resolution (no region lookup, no consent record, no
 * banner) and the AdSense loader.
 *
 * Both conditions are required: `?heatmap=1` on a top-level tab is an ordinary visit, and a
 * frame without the flag (CreaTV's `/embed`) is not a preview. The answer is fixed for the
 * life of the document: the preview never navigates (the admin frame takes no input).
 *
 * Tiny and dependency-free on purpose: it is statically imported by first-load code.
 */

export const HEATMAP_QUERY_FLAG = 'heatmap';

/** The admin panel's origin: the only parent the helper talks to in production. */
export const ADMIN_ORIGIN = 'https://admin.media-manipulator.com';

let cached: boolean | null = null;

/** True when this document is the admin's framed heatmap preview. */
export function isHeatmapPreview(): boolean {
  if (cached !== null) return cached;
  if (typeof window === 'undefined') return false;
  try {
    cached =
      window.parent !== window &&
      new URLSearchParams(window.location.search).get(HEATMAP_QUERY_FLAG) === '1';
  } catch {
    cached = false;
  }
  return cached;
}

/**
 * Whether a parent origin may receive the section boxes / send a ping: the admin origin, plus
 * any `http://localhost:<port>` under `next dev` (the literal NODE_ENV check folds away in a
 * production build, so production answers the admin origin only).
 */
export function isAllowedParentOrigin(origin: string): boolean {
  if (origin === ADMIN_ORIGIN) return true;
  if (process.env.NODE_ENV === 'development') return /^http:\/\/localhost(:\d{1,5})?$/.test(origin);
  return false;
}

/** Test hook: forget the cached answer. */
export function resetHeatmapPreviewForTests(): void {
  cached = null;
}
