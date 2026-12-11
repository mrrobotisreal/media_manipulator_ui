import { afterEach, describe, expect, it, vi } from 'vitest';

import sitemap from './sitemap';
import robots from './robots';
import { BLOG_POSTS } from '@/lib/blogPosts';
// MM84: alias pages are never in the sitemap nor indexable; the flag-on
// assertions run over the primary (non-alias) pages.
import { PRIMARY_TOOL_PAGES as TOOL_PAGES } from '@/content/toolPages';
import {
  PENDING_ALLOWLIST,
  QUALITY_GATED_INDEXABLE_SLUGS,
  REVIEW_INDEXED_TOOL_SLUGS,
  isIndexableToolSlug,
  isReviewIndexedToolSlug,
} from '@/content/reviewAllowlist';
import { LOCALE_INDEX_HOLD_PATHS } from '@/content/localeIndexHold';
import { PUBLIC_ROUTES } from '@/lib/seo';
import { locales, reviewedLocales } from '@/i18n/locales';
import { fullyCoveredLocaleCodes } from '@/i18n/toolPageContent';
import { CHANGELOG } from '@/content/changelog';

const ORIGIN = 'https://www.media-manipulator.com';
const abs = (p: string) => new URL(p, ORIGIN).toString();

/**
 * The English addresses the sitemap listed on main before MM174 (43), each with
 * the lastModified it carried then, in emission order. Frozen as literals so
 * neither the list nor a date can drift with the implementation (MM174
 * acceptance 2: "dates unchanged").
 */
const BEFORE_MM174: ReadonlyArray<readonly [string, string]> = [
  ['/', '2026-10-28'],
  ['/tools/content-studio', '2026-10-23'],
  ['/tools/motion', '2026-10-28'],
  ['/tools/aperture', '2026-11-03'],
  ['/tools/medi', '2026-11-05'],
  ['/about', '2026-10-28'],
  ['/how-it-works', '2026-11-08'],
  ['/tutorials', '2026-11-08'],
  ['/privacy-policy', '2026-12-11'], // MA30's camera line (after the 2026-12-10 legal wave) moved both legal pages
  ['/terms-of-service', '2026-12-11'],
  ['/tools', '2026-10-29'],
  ['/pricing', '2026-10-26'],
  ['/voices', '2026-11-08'],
  ['/licenses', '2026-10-26'],
  ['/delete-account', '2026-11-03'],
  ['/contact', '2026-10-28'],
  ['/tools/remove-exif-metadata', '2026-10-29'],
  ['/tools/compress-image', '2026-10-29'],
  ['/tools/image-resizer', '2026-10-29'],
  ['/tools/remove-background-from-image', '2026-10-29'],
  ['/tools/image-to-pdf', '2026-10-29'],
  ['/tools/pdf-to-jpg', '2026-10-29'],
  ['/tools/compress-video', '2026-10-29'],
  ['/tools/video-trimmer', '2026-10-29'],
  ['/tools/extract-audio-from-video', '2026-10-29'],
  ['/tools/convert-video-to-animated-gif', '2026-10-29'],
  ['/tools/transcribe-video', '2026-10-29'],
  ['/tools/transcode-to-hls', '2026-10-29'],
  ['/tools/ai-video-restoration', '2026-12-11'], // MM236: the page now describes the long-video mode and plan limits
  ['/tools/ai-image-restoration', '2026-10-29'],
  ['/tools/ai-document-scan', '2026-10-29'],
  ['/blog/introducing-sumrak', '2026-12-04'],
  ['/blog/video/video-compression-guide', '2026-10-28'],
  ['/blog/image/image-optimization-guide', '2026-05-18'],
  ['/blog/audio/audio-quality-guide', '2026-05-18'],
  ['/tutorials/audio/getting-started', '2026-10-23'],
  ['/tutorials/video/getting-started', '2026-05-24'],
  ['/tutorials/image/getting-started', '2026-10-23'],
  ['/tutorials/ai-frame-interpolation', '2026-05-24'],
  ['/tutorials/content-studio', '2026-10-24'],
  ['/tutorials/motion', '2026-10-26'],
  ['/tutorials/aperture', '2026-11-03'],
  ['/tutorials/medi', '2026-11-08'],
];

/** MM174 adds the two indexable pages the sitemap missed (spec §4.2, F2.1). */
const NEWEST_POST = BLOG_POSTS.map((p) => p.dateModified).sort().at(-1)!;
const MM174_ADDED: ReadonlyArray<readonly [string, string]> = [
  ['/blog', NEWEST_POST],
  ['/changelog', CHANGELOG[0].date],
];

/** MM175/MM187: the five comparison pages Mitch reviewed (2026-12-10). English only, no alternates. */
const MM175_REVIEWED: ReadonlyArray<readonly [string, string]> = [
  ['/alternatives/remove-bg', '2026-12-10'],
  ['/alternatives/veed', '2026-12-10'],
  ['/alternatives/kapwing', '2026-12-10'],
  ['/alternatives/clideo', '2026-12-10'],
  ['/alternatives/freeconvert', '2026-12-10'],
];
/** MM195: the first quality-gated tool page (growth G1), approved by Mitch on 2026-12-11. */
const MM195_APPROVED: ReadonlyArray<readonly [string, string]> = [['/tools/ai-image-upscaler', '2026-12-11']];
const LISTED = [...BEFORE_MM174, ...MM174_ADDED, ...MM175_REVIEWED, ...MM195_APPROVED];

const nonEnglishReviewed = reviewedLocales.filter((l) => l.code !== 'en-US');
const prefixOf = (url: string) => new URL(url).pathname.split('/')[1];
const isEnglishUrl = (url: string) => !locales.some((l) => l.code !== 'en-US' && l.prefix === prefixOf(url));

const urls = () => sitemap().map((e) => e.url);
const englishUrls = () => urls().filter(isEnglishUrl);
const dayOf = (d: unknown) => (d as Date).toISOString().slice(0, 10);

afterEach(() => vi.unstubAllEnvs());

describe('MM174: one <loc> per indexable address (flag off, the default)', () => {
  it('English: the 43 earlier addresses plus /blog, /changelog, the 5 reviewed comparison pages and the approved upscaler, each listed once', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', '');
    const english = englishUrls();
    const expected = LISTED.map(([p]) => abs(p));
    expect([...english].sort()).toEqual([...expected].sort());
    expect(english).toHaveLength(51);
    expect(new Set(urls()).size).toBe(urls().length);
  });

  it('every translated alternate of a page has its own <loc>, and the total is computed from the registry', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', '');
    const list = new Set(urls());
    for (const e of sitemap()) {
      for (const [code, href] of Object.entries(e.alternates?.languages ?? {})) {
        expect(list.has(href as string), `${e.url} → ${code} ${href}`).toBe(true);
      }
    }
    // Per English path: itself, plus each reviewed locale it advertises (a tool
    // page only the locales covering its body; a held path none).
    const translatedCount = (path: string) => {
      if (LOCALE_INDEX_HOLD_PATHS.has(path) || path.startsWith('/alternatives/')) return 0;
      if (path.startsWith('/tools/') && path !== '/tools') return fullyCoveredLocaleCodes(path.slice('/tools/'.length)).length - 1;
      return nonEnglishReviewed.length;
    };
    const paths = LISTED.map(([p]) => p);
    const expected = paths.reduce((n, p) => n + 1 + translatedCount(p), 0);
    expect(urls()).toHaveLength(expected);
  });

  it('every reviewed locale gets its translated pages (de, ru, uk each have entries of their own)', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', '');
    for (const l of nonEnglishReviewed) {
      const own = urls().filter((u) => prefixOf(u) === l.prefix);
      expect(own.length, l.code).toBeGreaterThan(0);
      expect(own, l.code).toContain(`${ORIGIN}/${l.prefix}`);
      expect(own, l.code).toContain(`${ORIGIN}/${l.prefix}/blog`);
      expect(own, l.code).toContain(`${ORIGIN}/${l.prefix}/tools/compress-video`);
    }
  });

  it('/blog and /changelog are listed whatever the full-index flag says', () => {
    for (const flag of ['', 'false', 'true']) {
      vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', flag);
      expect(urls(), flag).toContain(abs('/blog'));
      expect(urls(), flag).toContain(abs('/changelog'));
    }
  });

  it('entries of one page share one alternate set, which names every entry, x-default included', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', '');
    const byXDefault = new Map<string, string[]>();
    for (const e of sitemap()) {
      const langs = e.alternates?.languages;
      if (!langs) continue;
      const xd = langs['x-default'] as string;
      expect(isEnglishUrl(xd), e.url).toBe(true);
      expect(Object.values(langs), e.url).toContain(e.url);
      byXDefault.set(xd, [...(byXDefault.get(xd) ?? []), e.url]);
      const english = sitemap().find((x) => x.url === xd)!;
      expect(e.alternates?.languages, e.url).toEqual(english.alternates?.languages);
    }
    for (const [xd, group] of byXDefault) {
      const langs = sitemap().find((x) => x.url === xd)!.alternates!.languages!;
      expect([...group].sort(), xd).toEqual([...new Set(Object.values(langs) as string[])].sort());
    }
  });

  it('the locale hold: /blog/introducing-sumrak and /changelog are English entries only, with no alternates', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', '');
    for (const path of LOCALE_INDEX_HOLD_PATHS) {
      const entries = sitemap().filter((e) => new URL(e.url).pathname.endsWith(path));
      expect(entries.map((e) => e.url), path).toEqual([abs(path)]);
      expect(entries[0].alternates, path).toBeUndefined();
      for (const e of sitemap()) {
        for (const href of Object.values(e.alternates?.languages ?? {})) {
          expect(new URL(href as string).pathname.endsWith(path), `${e.url} names ${href}`).toBe(false);
        }
      }
    }
  });

  it('no entry carries changeFrequency or priority (spec §4.2, F9.4)', () => {
    for (const flag of ['', 'true']) {
      vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', flag);
      for (const e of sitemap()) {
        expect(e, e.url).not.toHaveProperty('changeFrequency');
        expect(e, e.url).not.toHaveProperty('priority');
      }
    }
  });

  it('dates unchanged: the 43 earlier addresses keep their lastModified; /blog is its newest post; /changelog its newest entry; a comparison page and the upscaler their review day', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', '');
    const byUrl = new Map(sitemap().map((e) => [e.url, dayOf(e.lastModified)]));
    for (const [p, d] of LISTED) expect(byUrl.get(abs(p)), p).toBe(d);
    // A translated entry carries its English page's date.
    for (const e of sitemap()) {
      const xd = e.alternates?.languages?.['x-default'] as string | undefined;
      if (xd) expect(dayOf(e.lastModified), e.url).toBe(byUrl.get(xd));
    }
  });

  it('only the allowlist and the quality-gated pages are indexable; PENDING_ALLOWLIST stays noindex and unlisted', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', '');
    for (const s of REVIEW_INDEXED_TOOL_SLUGS) expect(isReviewIndexedToolSlug(s)).toBe(true);
    for (const s of PENDING_ALLOWLIST) {
      expect(isIndexableToolSlug(s)).toBe(false);
      expect(urls().some((u) => u.endsWith(`/tools/${s}`)), s).toBe(false);
    }
    // MM195: listed in English and in every reviewed locale whose override covers the body (all four).
    for (const s of QUALITY_GATED_INDEXABLE_SLUGS) {
      expect(isIndexableToolSlug(s)).toBe(true);
      for (const code of fullyCoveredLocaleCodes(s)) {
        const prefix = locales.find((l) => l.code === code)!.prefix;
        expect(urls(), `${code} ${s}`).toContain(code === 'en-US' ? abs(`/tools/${s}`) : abs(`/${prefix}/tools/${s}`));
      }
    }
    expect(fullyCoveredLocaleCodes('ai-image-upscaler')).toEqual(['en-US', 'uk-UA', 'ru-RU', 'de-DE']);
    expect(isReviewIndexedToolSlug('compress-audio')).toBe(false);
  });

  it('robots disallows /r/ and keeps the existing rules', () => {
    const r = robots();
    const rules = Array.isArray(r.rules) ? r.rules : [r.rules];
    expect(rules[0]).toMatchObject({
      userAgent: '*',
      allow: '/',
      disallow: ['/admin/', '/private/', '/dr', '/r/', '/lab'],
    });
    expect(rules).toHaveLength(5);
    expect(r.sitemap).toBe(`${ORIGIN}/sitemap.xml`);
  });
});

describe('MM34 flag on', () => {
  it('lists every primary tool page, blog post and tutorial exactly once in English', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', 'true');
    const list = urls();
    expect(new Set(list).size).toBe(list.length);
    for (const t of TOOL_PAGES) expect(list).toContain(abs(`/tools/${t.slug}`));
    for (const s of PENDING_ALLOWLIST) expect(list).toContain(abs(`/tools/${s}`));
    for (const p of BLOG_POSTS) expect(list).toContain(abs(p.path));
    const tutorials = PUBLIC_ROUTES.filter((p) => p.startsWith('/tutorials/'));
    expect(tutorials.length).toBe(8);
    for (const p of tutorials) expect(list).toContain(abs(p));
    for (const [p] of LISTED) expect(list).toContain(abs(p));
  });

  it('English count = core (17, /blog included) + primary tool pages + blog + tutorials + changelog + reviewed comparison pages', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', 'true');
    const coreTools = new Set(['content-studio', 'motion', 'aperture', 'medi']);
    const toolsOutsideCore = TOOL_PAGES.filter((t) => !coreTools.has(t.slug)).length;
    expect(englishUrls()).toHaveLength(17 + toolsOutsideCore + BLOG_POSTS.length + 8 + 1 + MM175_REVIEWED.length);
  });

  it('every primary tool page becomes indexable', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', 'true');
    for (const t of TOOL_PAGES) expect(isReviewIndexedToolSlug(t.slug)).toBe(true);
  });

  it('a blog entry carries its real dateModified and x-default', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', 'true');
    const post = BLOG_POSTS.find((p) => !LOCALE_INDEX_HOLD_PATHS.has(p.path))!;
    const entry = sitemap().find((e) => e.url === abs(post.path));
    expect(entry?.lastModified).toEqual(new Date(post.dateModified));
    expect(entry?.alternates?.languages?.['x-default']).toBe(abs(post.path));
  });
});

describe('MM51 locales: none left untranslated', () => {
  // Every MM51 locale is translated (MM57–MM67); the list stays so a future byte-copy locale is caught.
  const NEW_PREFIXES: string[] = [];

  it('no registered prefix is left untranslated', () => {
    const untranslated = locales.filter((l) => !l.translated).map((l) => l.prefix);
    expect(untranslated).toEqual(NEW_PREFIXES);
  });

  it.each(['', 'true'])('sitemap.xml lists no untranslated prefix (NEXT_PUBLIC_SEO_FULL_INDEX=%j)', (flag) => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', flag);
    const entries = sitemap();
    const all = entries.flatMap((e) => [e.url, ...Object.values(e.alternates?.languages ?? {})]);
    for (const prefix of NEW_PREFIXES) {
      const hits = all.filter((u) => new URL(u as string).pathname.split('/')[1] === prefix);
      expect(hits, prefix).toEqual([]);
    }
    for (const e of entries) {
      const langs = Object.keys(e.alternates?.languages ?? {});
      for (const l of locales.filter((x) => !x.translated)) expect(langs).not.toContain(l.code);
    }
  });
});

describe('MM86: sitemap alternates are the reviewed locales', () => {
  // The 14 unreviewed locales (he-IL, es-ES and the 12 model-written ones) are
  // noindex, so no sitemap entry may name them. Tool entries may list fewer
  // (body coverage, S2); held paths list none (MM174).
  const unreviewed = locales.filter((l) => l.translated && !l.reviewed);

  it.each(['', 'true'])('non-tool entries carry exactly the reviewed locales plus x-default (NEXT_PUBLIC_SEO_FULL_INDEX=%j)', (flag) => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', flag);
    const expected = [...reviewedLocales.map((l) => l.code), 'x-default'].sort();
    for (const e of sitemap()) {
      const xd = (e.alternates?.languages?.['x-default'] as string | undefined) ?? e.url;
      const path = new URL(xd).pathname;
      if (path.startsWith('/tools/') || LOCALE_INDEX_HOLD_PATHS.has(path)) continue;
      // MM175: a comparison page is English only, so it advertises no alternates.
      if (path.startsWith('/alternatives/')) {
        expect(Object.keys(e.alternates?.languages ?? {}), e.url).toEqual([]);
        continue;
      }
      expect(Object.keys(e.alternates?.languages ?? {}).sort(), e.url).toEqual(expected);
    }
  });

  it.each(['', 'true'])('no unreviewed locale appears anywhere in the sitemap (NEXT_PUBLIC_SEO_FULL_INDEX=%j)', (flag) => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', flag);
    const entries = sitemap();
    const all = entries.flatMap((e) => [e.url, ...Object.values(e.alternates?.languages ?? {})]);
    for (const l of unreviewed) {
      expect(all.filter((u) => prefixOf(u as string) === l.prefix), l.prefix).toEqual([]);
      for (const e of entries) expect(Object.keys(e.alternates?.languages ?? {}), e.url).not.toContain(l.code);
    }
  });
});

describe('MM85 real dates', () => {
  it.each(['', 'true'])('no lastModified equals the build time (NEXT_PUBLIC_SEO_FULL_INDEX=%j)', (flag) => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', flag);
    const before = Date.now();
    for (const e of sitemap()) {
      const d = e.lastModified as Date;
      expect(d, e.url).toBeInstanceOf(Date);
      expect(Number.isNaN(d.getTime()), e.url).toBe(false);
      // A real calendar day (UTC midnight), never "now".
      expect(d.toISOString().endsWith('T00:00:00.000Z'), e.url).toBe(true);
      expect(d.getTime()).toBeLessThan(before);
    }
  });

  it('blog and tutorial entries carry their own dates; the posts are not one shared date', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', '');
    const byUrl = new Map(sitemap().map((e) => [e.url, dayOf(e.lastModified)]));
    for (const p of BLOG_POSTS) expect(byUrl.get(abs(p.path))).toBe(p.dateModified);
    expect(new Set(BLOG_POSTS.map((p) => p.dateModified)).size).toBeGreaterThan(1);
    expect(byUrl.get(abs('/tutorials/motion'))).toBe('2026-10-26');
    expect(byUrl.get(abs('/contact'))).toBe('2026-10-28');
    // MM84 rewrote the copy-bar tool pages and set their lastReviewed to the rewrite date.
    expect(byUrl.get(abs('/tools/convert-video-to-animated-gif'))).toBe('2026-10-29');
  });
});
