/**
 * Growth G5 (docs/growth/03-seo-spec.md §4.4, audit finding F4.1): one trail per page.
 *
 * `breadcrumbTrail(path, locale)` returns the trail of the 18 routes that emit `BreadcrumbList`
 * data besides the tool pages: names in the page's language from existing translation keys (no
 * new strings), addresses through `localizeHref`. The visible trail (`components/seo/breadcrumbs.tsx`)
 * and the structured data (`breadcrumbListLd`, rendered by `components/seo/json-ld.tsx` and by the
 * blog routes) are both built from it, so they cannot drift apart.
 *
 * The last item is the page itself, named as the site already names it: the nav label for a core
 * page, the article's or tutorial's own title for an article. The blog post "Introducing Сумрак"
 * keeps its English title in every locale: its body is English by decision
 * (content/blog/introducing-sumrak.ts), so that item carries `lang: 'en'`.
 *
 * Server-only (it reads the server translation bundles); never import it from a client component.
 */
import { BLOG_POSTS } from '@/lib/blogPosts';
import { MEDI_BRAND } from '@/lib/assistant/brand';
import { PHOTO_BRAND } from '@/lib/photo/brand';
import { MOTION_BRAND } from '@/lib/vector/brand';
import { getServerMetadataT, getServerT, type ServerT } from '@/lib/i18n/server';
import { defaultLocale, localizeHref } from '@/i18n/locales';
import { SITE_ORIGIN, type JsonLd } from '@/lib/seo';

export interface BreadcrumbItem {
  name: string;
  /** Localized, site-relative (`/de/about`). */
  href: string;
  /** Set when the name is in another language than the page (the English-only blog post). */
  lang?: string;
  /**
   * The audio guide's name strikes one word through, as its blog card and H1 do ("The Sound of
   * ~~Silence~~ Quality"). The visible trail shows it struck; `name` (the structured data) leaves it
   * out, which reads right in the four indexed languages (en, de, ru, uk).
   */
  struck?: { before: string; word: string; after: string };
}

type Name = string | { before: string; word: string; after: string };
type Route = { parent?: { path: string; key: string }; name: (t: ServerT) => Name; lang?: string };

const BLOG = { path: '/blog', key: 'topNav.blog' };
const TUTORIALS = { path: '/tutorials', key: 'topNav.tutorials' };

// Chinese and Japanese titles join without a space (the blog card's spacing is for the strike).
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/;
const join = (a: string, b: string) => (CJK.test(a.slice(-1)) && CJK.test(b.charAt(0)) ? `${a}${b}` : `${a} ${b}`);

const brandTitle = (t: ServerT, key: string, brand: string) => t(`tutorials.tutorials.${key}.page.title`, { values: { brand } });

const SUMRAK_PATH = '/blog/introducing-sumrak';

/** The 18 routes of spec §4.4: a section crumb (articles only) and the page's own name. */
const ROUTES: Record<string, Route> = {
  '/about': { name: (t) => t('topNav.about') },
  '/contact': { name: (t) => t('topNav.contact') },
  '/how-it-works': { name: (t) => t('topNav.howItWorks') },
  '/tools': { name: (t) => t('toolLandingPage.tools') },
  '/tutorials': { name: (t) => t('topNav.tutorials') },
  '/blog': { name: (t) => t('topNav.blog') },
  '/blog/video/video-compression-guide': { parent: BLOG, name: (t) => t('blogVideoCompression.title') },
  '/blog/image/image-optimization-guide': { parent: BLOG, name: (t) => t('blogImageOptimization.title') },
  // The blog card's three keys: dropping the struck word would break the grammar in fr, es, it, pt.
  '/blog/audio/audio-quality-guide': {
    parent: BLOG,
    name: (t) => ({
      before: t('blog.articles.audioQualityPrefix'),
      word: t('blog.articles.audioQualityStrike'),
      after: t('blog.articles.audioQualitySuffix'),
    }),
  },
  [SUMRAK_PATH]: { parent: BLOG, name: () => BLOG_POSTS.find((p) => p.path === SUMRAK_PATH)!.title, lang: 'en' },
  '/tutorials/video/getting-started': { parent: TUTORIALS, name: (t) => t('tutorialVideoGettingStarted.title') },
  '/tutorials/image/getting-started': { parent: TUTORIALS, name: (t) => t('tutorialImageGettingStarted.title') },
  '/tutorials/audio/getting-started': { parent: TUTORIALS, name: (t) => t('tutorialAudioGettingStarted.title') },
  '/tutorials/ai-frame-interpolation': { parent: TUTORIALS, name: (t) => t('tutorialAiFrameInterpolation.title') },
  '/tutorials/content-studio': { parent: TUTORIALS, name: (t) => t('tutorials.tutorials.contentStudio.page.title') },
  '/tutorials/motion': { parent: TUTORIALS, name: (t) => brandTitle(t, 'motion', MOTION_BRAND) },
  '/tutorials/aperture': { parent: TUTORIALS, name: (t) => brandTitle(t, 'aperture', PHOTO_BRAND) },
  '/tutorials/medi': { parent: TUTORIALS, name: (t) => brandTitle(t, 'medi', MEDI_BRAND) },
};

/** The paths that have a trail (the 18 routes of spec §4.4). */
export const BREADCRUMB_PATHS: readonly string[] = Object.keys(ROUTES);

export function hasBreadcrumbTrail(path: string): boolean {
  return Object.hasOwn(ROUTES, path);
}

function build(path: string, locale: string, t: ServerT): BreadcrumbItem[] {
  const route = ROUTES[path];
  if (!route) throw new Error(`breadcrumbTrail: no trail for ${path}`);
  const items: BreadcrumbItem[] = [{ name: t('toolLandingPage.home'), href: localizeHref('/', locale) }];
  if (route.parent) items.push({ name: t(route.parent.key), href: localizeHref(route.parent.path, locale) });
  const lang = route.lang && route.lang !== locale.split('-')[0] ? route.lang : undefined;
  const name = route.name(t);
  items.push({
    ...(typeof name === 'string' ? { name } : { name: join(name.before, name.after), struck: name }),
    href: localizeHref(path, locale),
    ...(lang ? { lang } : {}),
  });
  return items;
}

/** The trail the page shows (on a translator deployment the names carry its key markers). */
export function breadcrumbTrail(path: string, locale: string = defaultLocale): BreadcrumbItem[] {
  return build(path, locale, getServerT('interface', locale));
}

/** The same trail as `BreadcrumbList` data: clean names, absolute localized addresses. */
export function breadcrumbListLd(path: string, locale: string = defaultLocale): JsonLd {
  return breadcrumbListFromItems(build(path, locale, getServerMetadataT('interface', locale)));
}

/** `BreadcrumbList` data from a trail. */
export function breadcrumbListFromItems(items: readonly BreadcrumbItem[]): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.href === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${item.href}`,
    })),
  };
}
