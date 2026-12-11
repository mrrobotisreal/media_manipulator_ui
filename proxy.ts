import { NextResponse, type NextRequest } from 'next/server';

import { isSupportedPrefix, translatorHomeLocale } from './i18n/locales';

/**
 * Locale routing proxy (Next 16's successor to middleware.ts).
 *
 * The localized route tree lives at `app/(localized)/[lang]/**`, prerendered
 * for every locale. Public URLs map onto it like this:
 *
 * - English keeps its original unprefixed URLs: `/about` is REWRITTEN
 *   (internally, invisibly) to `/en/about`. Existing indexed URLs never change.
 * - An explicit `/en/...` request is permanently REDIRECTED to the unprefixed
 *   URL so English never serves the same content at two live URLs.
 * - Any registered prefix (`/ru/...`, `/zh-cn/...`, `/pt-br/...`; the list is
 *   `i18n/locales.ts`) passes through untouched and hits its static pages.
 * - `/dr/**`, `/embed/**`, `/motion/**` (the chromeless Motion editor, MM42),
 *   `/photo/**` (the chromeless Aperture editor, MM97),
 *   `/api/**`, Next internals and static files are excluded via the matcher
 *   (and re-checked below, defensively). The checks are exact (`/motion` or
 *   `/motion/…`), so a future `/motion-*` page and `/tools/motion` stay localized.
 *
 * Deliberately NO locale detection: no Accept-Language sniffing, no cookie
 * reads, no automatic redirects. A crawler and a user requesting the same URL
 * always receive identical content (SEO/AdSense safety). The visitor's stored
 * language preference only informs client-side UI.
 *
 * Translator deployments (MM56; `NEXT_PUBLIC_DEPLOY_ROLE=translator` with a
 * valid `NEXT_PUBLIC_TRANSLATOR_LOCALE`, resolved by `translatorHomeLocale()`)
 * open in their own locale instead: an unprefixed path is TEMPORARILY
 * redirected (307) to the locale's prefix (`/` → `/de`, `/about` → `/de/about`,
 * query kept), and `/en/...` is served as-is so the translator can still read
 * the English source (the language selector links there). The decision is env
 * based, not visitor based, so the no-detection rule above still holds. In
 * production the role is inlined as `''`, `translatorHomeLocale()` is `null`
 * and both branches below are skipped.
 */
/**
 * Pages that exist in English only for now (MM145: /sign-up until MM146). Exact match or
 * the path with a trailing slash, so `/ru/sign-up-later` is untouched.
 */
const ENGLISH_ONLY_PATHS = ['/sign-up'];
/**
 * Whole trees that exist in English only (MM175: the comparison pages, which are not
 * translated). Any path below the prefix, so `/de/alternatives/remove-bg` goes to the English
 * page; `/de/alternatives-x` and `/de/alternatives` itself (no index page) are untouched.
 */
const ENGLISH_ONLY_PREFIXES = ['/alternatives/'];

export function isEnglishOnlyPath(path: string): boolean {
  return (
    ENGLISH_ONLY_PATHS.some((p) => path === p || path === `${p}/`) ||
    ENGLISH_ONLY_PREFIXES.some((p) => path.startsWith(p) && path.length > p.length)
  );
}

/**
 * MM176: addresses people and crawlers guess, each sent to the page that answers it. Exact
 * match or the path with a trailing slash (`/docs/x`, `/faqs` and `/tools/login` stay 404s).
 * One permanent (308) hop with the query string kept. The locale prefix is kept when the
 * target is translated (`/de/faq` → `/de/pricing#faq`) and dropped when it is English only
 * (`/de/signup` → `/sign-up`, the rule above). A target's own query wins: `auth=signin` opens
 * the sign-in window (`lib/auth/authParam.ts`). `/docs` changes when a public API and its
 * docs exist.
 *
 * MM231: short tool addresses that 404ed, each with one meaning, sent to the indexed primary
 * page (never an alias, a noindex or a held page; `proxy.test.ts` checks that against the
 * registry). A guess that could mean two tools (`/tools/compress`, `/tools/gif`,
 * `/tools/transcribe`, `/tools/gif-maker`) stays a 404 rather than pick one.
 */
export const LEGACY_PATH_REDIRECTS: Readonly<Record<string, string>> = {
  '/login': '/account?auth=signin',
  '/signin': '/account?auth=signin',
  '/sign-in': '/account?auth=signin',
  '/log-in': '/account?auth=signin',
  '/signup': '/sign-up',
  '/register': '/sign-up',
  '/faq': '/pricing#faq',
  '/docs': '/tutorials',
  // MM193 decision 6.
  '/privacy': '/privacy-policy',
  // MM231 (Grok, 2026-12-10: `/tools/extract-audio` was a 404).
  '/tools/extract-audio': '/tools/extract-audio-from-video',
  '/tools/video-to-audio': '/tools/extract-audio-from-video',
  '/tools/remove-background': '/tools/remove-background-from-image',
  '/tools/background-remover': '/tools/remove-background-from-image',
  '/tools/trim-video': '/tools/video-trimmer',
  '/tools/resize-image': '/tools/image-resizer',
  '/tools/image-compressor': '/tools/compress-image',
  '/tools/remove-exif': '/tools/remove-exif-metadata',
};

/** The 308 for a legacy `path` (locale prefix already removed), or null. */
function legacyRedirect(request: NextRequest, path: string, prefix: string | null, translator: boolean): NextResponse | null {
  const target = LEGACY_PATH_REDIRECTS[path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path];
  if (!target) return null;
  const url = new URL(target, request.nextUrl.origin);
  // Translator deployments keep their own locale's view of English-only pages too.
  if (prefix && (translator || !isEnglishOnlyPath(url.pathname))) url.pathname = `/${prefix}${url.pathname}`;
  const params = new URLSearchParams(request.nextUrl.search);
  url.searchParams.forEach((value, key) => params.set(key, value));
  url.search = params.toString();
  return NextResponse.redirect(url, 308);
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Defensive re-checks of what the matcher already excludes.
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api/') ||
    pathname === '/dr' ||
    pathname.startsWith('/dr/') ||
    pathname === '/embed' ||
    pathname.startsWith('/embed/') ||
    pathname === '/motion' ||
    pathname.startsWith('/motion/') ||
    pathname === '/photo' ||
    pathname.startsWith('/photo/') ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  const translatorHome = translatorHomeLocale();

  // /en/... → permanent redirect to the canonical unprefixed URL (production).
  // Translator deployments serve it instead: it is their English view.
  if (pathname === '/en' || pathname.startsWith('/en/')) {
    // MM176: `/en/login` goes straight to the target (one hop; `/en/account` on a translator).
    const legacy = legacyRedirect(request, pathname.slice('/en'.length) || '/', translatorHome ? 'en' : null, !!translatorHome);
    if (legacy) return legacy;
    if (translatorHome) return NextResponse.next();
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice('/en'.length) || '/';
    return NextResponse.redirect(url, 308);
  }

  const first = pathname.split('/')[1];

  // Any registered prefix (i18n/locales.ts) — already locale-prefixed.
  if (first && isSupportedPrefix(first)) {
    const legacy = legacyRedirect(request, pathname.slice(first.length + 1) || '/', first, !!translatorHome);
    if (legacy) return legacy;
    // MM145: /sign-up is English only until MM146 translates it (MM175: so are the
    // /alternatives/ pages). A localized QR or campaign link permanently redirects to the
    // English page with its query string (`?m=hoodie`, utm_*) intact; a page-level redirect
    // could not see the query on a prerendered page. Translator deployments keep their own
    // locale's view.
    if (!translatorHome && isEnglishOnlyPath(pathname.slice(first.length + 1))) {
      // A plain URL rather than nextUrl.clone(): NextURL re-applies the request's trailing
      // slash, and the English page is canonical without one.
      const target = new URL(pathname.slice(first.length + 1).replace(/\/$/, ''), request.nextUrl.origin);
      target.search = request.nextUrl.search;
      return NextResponse.redirect(target, 308);
    }
    return NextResponse.next();
  }

  // MM176: guessed addresses (/login, /faq, ...). On a translator deployment the next hop adds
  // its locale.
  const legacy = legacyRedirect(request, pathname, null, !!translatorHome);
  if (legacy) return legacy;

  // Translator deployment: unprefixed → the deployment's locale (temporary, so
  // nothing caches it beyond the deployment that issued it).
  if (translatorHome) {
    const url = request.nextUrl.clone();
    url.pathname = pathname === '/' ? `/${translatorHome.prefix}` : `/${translatorHome.prefix}${pathname}`;
    return NextResponse.redirect(url, 307);
  }

  // Unprefixed public path → serve the prerendered English tree.
  const url = request.nextUrl.clone();
  url.pathname = pathname === '/' ? '/en' : `/en${pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  // Skip Next internals, API routes, the non-localized /dr, /embed, /motion and /photo trees,
  // and anything with a file extension (static assets, sw.js, robots.txt,
  // sitemap.xml, icons). Everything else flows through the locale logic above.
  matcher: ['/((?!_next|api/|dr$|dr/|embed$|embed/|motion$|motion/|photo$|photo/|.*\\.).*)'],
};
