/**
 * Tool pages whose translated versions stay out of the index even when a
 * reviewed locale fully covers the body (MM86 would otherwise index them).
 * English keeps its own rule (the review allowlist); every other locale is
 * `noindex, follow`, gets no hreflang alternates and no sitemap alternate.
 *
 * Mitch, 2026-11-04: hold the Aperture landing's uk/ru/de versions out of the
 * index while the AdSense review runs. Remove `aperture` here after approval to
 * restore the MM86 rule (no other change needed). Dependency-free on purpose.
 */
export const LOCALE_INDEX_HOLD_SLUGS: ReadonlySet<string> = new Set(['aperture']);

export function isLocaleIndexHeld(slug: string): boolean {
  return LOCALE_INDEX_HOLD_SLUGS.has(slug);
}

/**
 * MM174 (growth spec §4.2, audit finding F5.3): locale-neutral paths whose body
 * is English text in every locale, so their translated addresses would be
 * near-copies of the English page. In any locale other than English the page is
 * `noindex, follow`; in English it stays indexable. In every locale it
 * advertises no hreflang alternates, and the sitemap lists only its English
 * address (`app/sitemap.ts`). Applied in `localeIndexing` (`lib/metadata.ts`),
 * which both pages call for their head.
 *
 * Remove a path from the set when its translation ships; nothing else changes.
 */
export const LOCALE_INDEX_HOLD_PATHS: ReadonlySet<string> = new Set(['/blog/introducing-sumrak', '/changelog']);

export function isLocalePathHeld(path: string): boolean {
  return LOCALE_INDEX_HOLD_PATHS.has(path);
}
