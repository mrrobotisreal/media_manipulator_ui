// Tools that are polished enough to be indexed and listed during the AdSense
// review. /tools prominently lists only these, and app/sitemap.ts includes
// only these (plus core pages). Non-allowlisted tool pages still work but are
// noindex,nofollow when visited directly.
//
// MM34: when NEXT_PUBLIC_SEO_FULL_INDEX is on (post-approval), every tool page
// is indexable; see isReviewIndexedToolSlug below and lib/seoFlags.ts.
//
// Growth G1 (docs/growth/03-seo-spec.md §2): "may be indexed" and "may show
// ads" are two answers. Ad eligibility reads REVIEW_INDEXED_TOOL_SLUGS and
// nothing else (isAdEligibleToolSlug); every index reader asks
// isIndexableToolSlug / indexableToolSlugs. INDEX_MODE 'strict' reproduces the
// behaviour before G1 exactly. scripts/audit-adsense.mjs reads the lists in
// this file as text, so keep them literal arrays.

import { isSeoFullIndex } from '@/lib/seoFlags';
import { isToolAliasSlug } from '@/content/toolAliases';
import { PHOTO_ADJUSTMENT_SLUGS } from '@/content/photo/slugs';
import { stripLocalePrefix } from '@/i18n/locales';

/**
 * One-line revert. 'strict' reproduces the behaviour before G1 exactly.
 * 'quality-gated' since 2026-12-11, when Mitch read and approved the first page for search
 * (ai-image-upscaler, in QUALITY_GATED_INDEXABLE_SLUGS below).
 */
export type IndexMode = 'strict' | 'quality-gated';
export const INDEX_MODE: IndexMode = 'quality-gated' as IndexMode;

/**
 * FROZEN. The 19 tool pages that may show ads. Ad eligibility reads this list
 * and nothing else. Do not add a slug here to get a page indexed: use
 * QUALITY_GATED_INDEXABLE_SLUGS.
 */
export const REVIEW_INDEXED_TOOL_SLUGS = [
  'content-studio',
  // MM48: Motion's landing page (long original copy, guide, plan table, FAQ; no ad slot).
  'motion',
  // MM100: Aperture's landing page (long original copy, guide, plan table, FAQ; no ad slot).
  'aperture',
  // MM111: Medi's launch page (long original copy, plan table, FAQ; no ad slot).
  'medi',
  'remove-exif-metadata',
  'compress-image',
  'image-resizer',
  'remove-background-from-image',
  'image-to-pdf',
  'pdf-to-jpg',
  'compress-video',
  'video-trimmer',
  'extract-audio-from-video',
  'convert-video-to-animated-gif',
  'transcribe-video',
  'transcode-to-hls',
  'ai-video-restoration',
  'ai-image-restoration',
  'ai-document-scan',
] as const;

/**
 * PENDING_ALLOWLIST (MM28 -> MM34). These pages exist, are fully written in all
 * six locales, and are deliberately NOT in REVIEW_INDEXED_TOOL_SLUGS, so they
 * stay noindex,nofollow and out of the sitemap and /tools grid until Mitch has
 * read them. A page he approves moves to QUALITY_GATED_INDEXABLE_SLUGS (growth
 * G1), never to the frozen ad list. Honoured at runtime only under
 * NEXT_PUBLIC_SEO_FULL_INDEX (MM34): with the flag on, isReviewIndexedToolSlug
 * accepts these too (and every other tool page). ai-image-upscaler left this
 * list on 2026-12-11 (MM195).
 */
export const PENDING_ALLOWLIST = [
  'blur-faces-in-photo',
  'redact-text-in-image',
  'remove-object-from-photo',
  'clean-voice-audio',
  'remove-background-noise',
  'remove-vocals-from-song',
] as const;

export type ReviewIndexedToolSlug = (typeof REVIEW_INDEXED_TOOL_SLUGS)[number];

/**
 * Pages the owner has read and approved for search that are NOT ad-eligible.
 * Read only when INDEX_MODE is 'quality-gated'. Empty when G1 shipped. A slug
 * moves here from PENDING_ALLOWLIST (never listed twice); see spec §2.2.
 */
export const QUALITY_GATED_INDEXABLE_SLUGS = [
  // MM195: Mitch read the page and approved it for search on 2026-12-11.
  'ai-image-upscaler',
] as const satisfies readonly string[];

/**
 * Flag off (default): true only for the 19 allowlisted slugs. Flag on: true for
 * every tool slug, including PENDING_ALLOWLIST. Unknown slugs never reach a
 * rendered page (the route 404s first), so the flag-on branch does not import
 * the large toolPages catalog into client bundles just to re-check membership.
 */
export function isReviewIndexedToolSlug(slug: string): boolean {
  if ((REVIEW_INDEXED_TOOL_SLUGS as readonly string[]).includes(slug)) return true;
  // MM84: an alias page is noindex in every mode, flag or not.
  if (isToolAliasSlug(slug)) return false;
  return isSeoFullIndex() && slug.length > 0;
}

/** G1: may `/tools/<slug>` show ads? True only for the frozen 19. No flag, no mode. */
export function isAdEligibleToolSlug(slug: string): boolean {
  return (REVIEW_INDEXED_TOOL_SLUGS as readonly string[]).includes(slug);
}

/** G1: may `/tools/<slug>` be indexed? The one question every index reader asks. */
export function isIndexableToolSlug(slug: string): boolean {
  if (isReviewIndexedToolSlug(slug)) return true; // 'strict' stops here
  if (INDEX_MODE !== 'quality-gated') return false;
  if (isToolAliasSlug(slug)) return false;
  return (QUALITY_GATED_INDEXABLE_SLUGS as readonly string[]).includes(slug);
}

/** G1: the indexable slugs in a stable order, for the sitemap, /tools, the home page and prerendering. */
export function indexableToolSlugs(): readonly string[] {
  return INDEX_MODE === 'quality-gated'
    ? [...REVIEW_INDEXED_TOOL_SLUGS, ...QUALITY_GATED_INDEXABLE_SLUGS]
    : REVIEW_INDEXED_TOOL_SLUGS;
}

/**
 * MM84 decision 4: the 24 tools that get full cards on /tools in review mode
 * (the allowlist plus the pending set that meets the copy bar).
 */
/**
 * MM100: the 24 Aperture adjustment pages (content/photo). They meet the copy bar and are
 * listed and linked like the pending set, but stay `noindex` until Mitch reads them (a follow-up
 * moves the approved ones into REVIEW_INDEXED_TOOL_SLUGS). Kept apart from PENDING_ALLOWLIST so
 * the MM28 operation map that test pins is unchanged.
 */
export const PHOTO_PENDING_SLUGS: readonly string[] = PHOTO_ADJUSTMENT_SLUGS;

/**
 * The copy-bar set: the 19, the quality-gated pages (G1), the pending set and the Aperture task
 * pages, so the copy-bar scripts and test cover every indexable page in either mode.
 */
export const REVIEW_CATALOG_SLUGS: readonly string[] = [
  ...REVIEW_INDEXED_TOOL_SLUGS,
  ...QUALITY_GATED_INDEXABLE_SLUGS,
  ...PENDING_ALLOWLIST,
  ...PHOTO_PENDING_SLUGS,
];

/** Extract the tool slug from a /tools/<slug> href, or null. */
export function getToolSlugFromHref(href: string): string | null {
  if (!href.startsWith('/tools/')) return null;
  const withoutQuery = href.split('?')[0] || href;
  const withoutHash = withoutQuery.split('#')[0] || withoutQuery;
  const slug = withoutHash.replace(/^\/tools\//, '').replace(/\/+$/, '');
  return slug.length > 0 ? slug : null;
}

/** True when an href points to an indexable tool page (G1: isIndexableToolSlug). */
export function isReviewAllowedToolHref(href: string): boolean {
  const slug = getToolSlugFromHref(href);
  return slug !== null && isIndexableToolSlug(slug);
}

/**
 * MM84: true when a tool slug may be linked from review-visible pages without
 * rel="nofollow": the allowlist plus the pending set (all 24 meet the copy
 * bar), or any non-alias slug once the full-index flag is on. Indexing is still
 * decided by isReviewIndexedToolSlug; pending pages stay noindex until flipped.
 */
export function isReviewListedToolSlug(slug: string): boolean {
  if (isToolAliasSlug(slug)) return false;
  return REVIEW_CATALOG_SLUGS.includes(slug) || isIndexableToolSlug(slug);
}

/**
 * MM186 (growth spec §4.3): the `rel` of a hand-written internal tool link. `'nofollow'` when
 * the href is a tool page outside the listed set (allowlist, pending set, Aperture task pages),
 * `undefined` for every other href. Takes the plain or the localized href (`/ru/tools/x`), so a
 * link corrects itself the day its target is listed and nobody has to edit the article.
 */
export function toolLinkRel(href: string): 'nofollow' | undefined {
  const slug = getToolSlugFromHref(stripLocalePrefix(href.split(/[?#]/)[0] || href));
  return slug !== null && !isReviewListedToolSlug(slug) ? 'nofollow' : undefined;
}

/**
 * True when an internal href is safe to surface on review-visible pages. Core
 * pages, blog, and tutorials are always allowed; /tools/<slug> links are only
 * allowed when the slug is in the review allowlist or the pending set (MM84),
 * and never when it is an alias.
 */
export function isReviewSafeInternalHref(href: string): boolean {
  if (!href.startsWith('/')) return false;

  if (href === '/') return true;
  if (href === '/tools') return true;
  if (href === '/about') return true;
  if (href === '/how-it-works') return true;
  if (href === '/tutorials') return true;
  if (href === '/blog') return true;
  if (href === '/privacy-policy') return true;
  if (href === '/terms-of-service') return true;
  if (href === '/voices') return true;
  if (href === '/licenses') return true;
  if (href === '/delete-account') return true;

  if (href.startsWith('/tutorials/')) return true;
  if (href.startsWith('/blog/')) return true;
  if (href.startsWith('/tools/')) {
    const slug = getToolSlugFromHref(href);
    return slug !== null && isReviewListedToolSlug(slug);
  }

  return false;
}
