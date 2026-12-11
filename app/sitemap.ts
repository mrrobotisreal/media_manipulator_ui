import type { MetadataRoute } from 'next';
import { indexableToolSlugs } from '@/content/reviewAllowlist';
import { TOOL_PAGES } from '@/content/toolPages';
import { BLOG_POSTS } from '@/lib/blogPosts';
import { languageAlternates } from '@/lib/metadata';
import { fullyCoveredLocaleCodes } from '@/i18n/toolPageContent';
import { defaultLocale } from '@/i18n/locales';
import { SITE_ORIGIN } from '@/lib/seo';
import { isSeoFullIndex } from '@/lib/seoFlags';
import { CHANGELOG } from '@/content/changelog';
import { isLocalePathHeld } from '@/content/localeIndexHold';
import { isTranslatorEnv } from '@/lib/translator/mode';
import { PAGE_DATES, TOOL_PAGES_DEFAULT_REVIEWED, TUTORIAL_DATES } from '@/content/pageDates';
import { alternativeSitemapPages } from '@/content/alternatives';

// MM174 (growth spec §4.2): the sitemap is exactly the set of indexable pages.
// A `noindex` address is never listed, and every indexable address has its own
// <loc>, the translated ones included. `app/sitemap.test.ts` proves both
// directions from the tool registry and the page metadata.
//
// What is indexable: the core pages, the review-allowed tool pages, the blog
// and tutorial pages, /blog and /changelog. The rest of the tool catalog, the
// thin and alias pages and the private /dr portal are not, so they are never
// emitted (/dr is also disallowed in robots.ts and noindex'd via metadata).
// MM34: with NEXT_PUBLIC_SEO_FULL_INDEX on (post-approval only) every primary
// tool page in content/toolPages.ts is indexable, so it is listed too.
//
// MM85: every lastModified is a real date (content/pageDates.ts, a tool's
// lastReviewed, a post's dateModified, the newest changelog entry), never the
// build time. `changeFrequency` and `priority` are not emitted (spec §4.2,
// finding F9.4: search engines ignore them).
const CORE_ROUTES = [
  '/',
  '/tools/content-studio',
  // MM48: Motion's landing page, beside Darkroom (also in the review allowlist).
  '/tools/motion',
  // MM100: Aperture's landing page (also in the review allowlist).
  '/tools/aperture',
  // MM111: Medi's launch page (also in the review allowlist).
  '/tools/medi',
  '/about',
  '/how-it-works',
  '/tutorials',
  // MM174: the blog index, dated by its newest post.
  '/blog',
  '/privacy-policy',
  '/terms-of-service',
  '/tools',
  // Phase 4. Public, indexable, and the one page that answers "what does this
  // cost" — the question an AdSense reviewer and a search visitor both ask.
  '/pricing',
  // Mitchell Wintrow's ElevenLabs voices, playable in eight languages.
  '/voices',
  // MM47's open-source licence notices (mediabunny MPL-2.0, anime.js, fflate);
  // indexable in translated locales, listed here by MM48.
  '/licenses',
  // MA26: the public account-deletion page (Google Play requires a web URL).
  '/delete-account',
  // MM85: the contact page (who runs the site, how to reach them).
  '/contact',
] as const;

/** Tool pages already emitted as core routes, so the tool lists skip them. */
const CORE_TOOL_SLUGS = new Set(['content-studio', 'motion', 'aperture', 'medi']);

type SitemapEntry = MetadataRoute.Sitemap[number];

export default function sitemap(): MetadataRoute.Sitemap {
  // MM52: a translator deployment lists nothing.
  if (isTranslatorEnv()) return [];

  const corePages = CORE_ROUTES.map((route) => page(route, coreLastModified(route)));

  // Growth G1: the indexable tool slugs (the 19 in 'strict'; plus the quality-gated list otherwise).
  const toolPages = indexableToolSlugs().filter((slug) => !CORE_TOOL_SLUGS.has(slug)).map((slug) =>
    page('/tools/' + slug, toolLastReviewed(slug)),
  );

  // MM34: with the full-index flag on, every other primary tool page too.
  // MM84: alias pages are never listed (they canonicalise elsewhere).
  const listed = new Set<string>([...CORE_TOOL_SLUGS, ...indexableToolSlugs()]);
  const fullIndexToolPages = isSeoFullIndex()
    ? TOOL_PAGES.filter((t) => !t.aliasOf && !listed.has(t.slug)).map((t) => page('/tools/' + t.slug, toolLastReviewed(t.slug)))
    : [];

  // MM85: the best writing on the site.
  const blogPages = BLOG_POSTS.map((post) => page(post.path, post.dateModified));
  const tutorialPages = (Object.keys(TUTORIAL_DATES) as Array<keyof typeof TUTORIAL_DATES>).map((path) =>
    page(path, TUTORIAL_DATES[path].dateModified),
  );

  // Original content, so it is indexable; listed unconditionally since MM174.
  const changelogPage = page('/changelog', CHANGELOG[0]?.date ?? PAGE_DATES['/']);

  // MM175: a comparison page (/alternatives/<slug>) is indexable, and so listed, only once
  // Mitch has reviewed it (`reviewed: true` in content/alternatives.ts). English only.
  const alternativePages = alternativeSitemapPages().map(({ path, lastModified }) => ({ ...page(path, lastModified), englishOnly: true }));

  return [...corePages, ...toolPages, ...fullIndexToolPages, ...blogPages, ...tutorialPages, changelogPage, ...alternativePages].flatMap(
    entriesFor,
  );
}

type Page = { path: string; lastModified: string; englishOnly?: boolean };

const page = (path: string, lastModified: string): Page => ({ path, lastModified });

/**
 * One entry per indexable address of `path`: the English address and one for
 * each locale in the path's alternate set, which is the set the page head
 * already advertises (`languageAlternates`; a tool page lists only the reviewed
 * locales whose override covers its whole body, MM86). Every entry of a path
 * carries the same full alternate set, itself and x-default included. A path in
 * the locale hold (`content/localeIndexHold.ts`) or an English-only page (the
 * MM175 comparison pages) is indexable in English only: one entry, no alternates.
 */
function entriesFor({ path, lastModified, englishOnly }: Page): SitemapEntry[] {
  const date = new Date(lastModified);
  // An English-only page (MM175) is listed like a held one: one entry, no alternates.
  if (englishOnly || isLocalePathHeld(path)) return [{ url: new URL(path, SITE_ORIGIN).toString(), lastModified: date }];
  const languages = path.startsWith('/tools/')
    ? languageAlternates(path, fullyCoveredLocaleCodes(path.slice('/tools/'.length)))
    : languageAlternates(path);
  // English first (reviewedLocales order), so the English address leads its group.
  const translated = Object.keys(languages).filter((code) => code !== 'x-default' && code !== defaultLocale);
  return [languages['x-default'], ...translated.map((code) => languages[code])].map((url) => ({
    url,
    lastModified: date,
    alternates: { languages },
  }));
}

/** A core route's PAGE_DATES entry; /blog is dated by its newest post (spec §4.2). */
function coreLastModified(route: (typeof CORE_ROUTES)[number]): string {
  if (route === '/blog') return BLOG_POSTS.map((post) => post.dateModified).reduce((a, b) => (b > a ? b : a));
  return PAGE_DATES[route];
}

/** A tool page's own lastReviewed, else the catalog-wide default (MM84 sets it per page). */
function toolLastReviewed(slug: string): string {
  return TOOL_PAGES.find((t) => t.slug === slug)?.lastReviewed ?? TOOL_PAGES_DEFAULT_REVIEWED;
}
