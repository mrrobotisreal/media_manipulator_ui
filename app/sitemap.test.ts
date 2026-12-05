import { afterEach, describe, expect, it, vi } from 'vitest';

import sitemap from './sitemap';
import robots from './robots';
import { BLOG_POSTS } from '@/lib/blogPosts';
// MM84: alias pages are never in the sitemap nor indexable; the flag-on
// assertions run over the primary (non-alias) pages.
import { PRIMARY_TOOL_PAGES as TOOL_PAGES } from '@/content/toolPages';
import {
  PENDING_ALLOWLIST,
  REVIEW_INDEXED_TOOL_SLUGS,
  isReviewIndexedToolSlug,
} from '@/content/reviewAllowlist';
import { PUBLIC_ROUTES } from '@/lib/seo';
import { locales } from '@/i18n/locales';
import { fullyCoveredLocaleCodes } from '@/i18n/toolPageContent';
import { CHANGELOG } from '@/content/changelog';

// The URLs the review-safe sitemap emitted on main before MM34 (10 core routes
// + the 15 allowlisted tools other than content-studio). Frozen here as a
// literal so the flag-off assertion cannot drift with the implementation.
// MM48 adds exactly two core routes after it: /tools/motion and /licenses.
const ORIGIN = 'https://www.media-manipulator.com';
const TODAY_URLS = [
  '/',
  '/tools/content-studio',
  '/about',
  '/how-it-works',
  '/tutorials',
  '/privacy-policy',
  '/terms-of-service',
  '/tools',
  '/pricing',
  '/voices',
  ...[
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
  ].map((s) => `/tools/${s}`),
].map((p) => new URL(p, ORIGIN).toString());

/** MM48: Motion's tool page beside Darkroom, and MM47's /licenses page. */
const MM48_URLS = ['/tools/motion', '/licenses'].map((p) => new URL(p, ORIGIN).toString());
/** The flag-off sitemap since MM48: the pre-MM34 list with Motion and /licenses in the core block. */
/** MM85: the contact page joins the core block after /licenses. */
/** MM100: Aperture's landing page (core route, also in the review allowlist). */
const APERTURE_URL = new URL('/tools/aperture', ORIGIN).toString();
/** MM111: Medi's launch page follows Aperture's. */
const MEDI_URL = new URL('/tools/medi', ORIGIN).toString();
const MM85_CONTACT_URL = new URL('/contact', ORIGIN).toString();
/**
 * MM85: the blog posts and tutorials join the review sitemap (frozen here as
 * literals, in emission order: blog first, then tutorials).
 */
const MM85_ARTICLE_URLS = [
  // 2026-12-04: the Сумрак article (Mitch's X Article, hosted in full) leads the blog.
  '/blog/introducing-sumrak',
  '/blog/video/video-compression-guide',
  '/blog/image/image-optimization-guide',
  '/blog/audio/audio-quality-guide',
  '/tutorials/audio/getting-started',
  '/tutorials/video/getting-started',
  '/tutorials/image/getting-started',
  '/tutorials/ai-frame-interpolation',
  '/tutorials/content-studio',
  '/tutorials/motion',
  '/tutorials/aperture',
  '/tutorials/medi',
].map((p) => new URL(p, ORIGIN).toString());
const REVIEW_SAFE_URLS = [
  ...TODAY_URLS.slice(0, 2),
  MM48_URLS[0],
  // MM100: Aperture's landing page follows Motion's.
  APERTURE_URL,
  MEDI_URL,
  ...TODAY_URLS.slice(2, 10),
  MM48_URLS[1],
  // MA26: the public account-deletion page follows /licenses.
  new URL('/delete-account', ORIGIN).toString(),
  MM85_CONTACT_URL,
  ...TODAY_URLS.slice(10),
  ...MM85_ARTICLE_URLS,
];

const urls = () => sitemap().map((e) => e.url);

afterEach(() => vi.unstubAllEnvs());

describe('MM34 flag off (default)', () => {
  it('sitemap equals the pre-MM34 review-safe list plus the MM48 and MM85 routes, exactly', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', '');
    expect(urls()).toEqual(REVIEW_SAFE_URLS);
    expect(urls()).toHaveLength(43); // 42 + the Сумрак post (2026-12-04)
    for (const u of TODAY_URLS) expect(urls()).toContain(u);
  });

  it('MM48: /tools/motion and /licenses are listed once, with reviewed-locale hreflang only (MM86)', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', '');
    for (const u of MM48_URLS) {
      const entries = sitemap().filter((e) => e.url === u);
      expect(entries, u).toHaveLength(1);
      const langs = Object.keys(entries[0].alternates?.languages ?? {}).sort();
      // MM86: /tools/motion lists only the reviewed locales covering its whole body.
      const codes = u.endsWith('/tools/motion')
        ? fullyCoveredLocaleCodes('motion')
        : locales.filter((l) => l.translated && l.reviewed).map((l) => l.code);
      expect(langs).toEqual([...codes, 'x-default'].sort());
    }
    // MM85: tutorials are in the review sitemap now.
    expect(urls()).toContain(new URL('/tutorials/motion', ORIGIN).toString());
  });

  it('unset behaves the same as empty / "false"', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', 'false');
    expect(urls()).toEqual(REVIEW_SAFE_URLS);
  });

  it('only the allowlist is indexable; PENDING_ALLOWLIST stays noindex', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', '');
    for (const s of REVIEW_INDEXED_TOOL_SLUGS) expect(isReviewIndexedToolSlug(s)).toBe(true);
    for (const s of PENDING_ALLOWLIST) expect(isReviewIndexedToolSlug(s)).toBe(false);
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
  it('lists every tool slug, blog post and tutorial exactly once', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', 'true');
    const list = urls();
    expect(new Set(list).size).toBe(list.length);
    for (const t of TOOL_PAGES) {
      expect(list).toContain(new URL(`/tools/${t.slug}`, ORIGIN).toString());
    }
    for (const s of PENDING_ALLOWLIST) {
      expect(list).toContain(new URL(`/tools/${s}`, ORIGIN).toString());
    }
    for (const p of BLOG_POSTS) expect(list).toContain(new URL(p.path, ORIGIN).toString());
    const tutorials = PUBLIC_ROUTES.filter((p) => p.startsWith('/tutorials/'));
    // MM48 adds /tutorials/motion to the five earlier tutorials.
    expect(tutorials.length).toBe(8);
    expect(tutorials).toContain('/tutorials/motion');
    for (const p of tutorials) expect(list).toContain(new URL(p, ORIGIN).toString());
    // Every flag-off URL is still present.
    for (const u of TODAY_URLS) expect(list).toContain(u);
  });

  it('URL count = core (16) + tool slugs + blog + tutorials + changelog', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', 'true');
    // /tools/content-studio and /tools/motion are core routes, so they are not double counted.
    const toolsOutsideCore = TOOL_PAGES.filter((t) => t.slug !== 'content-studio' && t.slug !== 'motion' && t.slug !== 'aperture' && t.slug !== 'medi').length;
    const expected = 16 + toolsOutsideCore + BLOG_POSTS.length + 8 + 1;
    expect(urls()).toHaveLength(expected);
    expect(urls()).toContain(new URL('/changelog', ORIGIN).toString());
  });

  it('every primary tool page becomes indexable', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', 'true');
    for (const t of TOOL_PAGES) expect(isReviewIndexedToolSlug(t.slug)).toBe(true);
  });

  it('blog entries carry their real dateModified and hreflang alternates', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', 'true');
    const post = BLOG_POSTS[0];
    const entry = sitemap().find((e) => e.url === new URL(post.path, ORIGIN).toString());
    expect(entry?.lastModified).toEqual(new Date(post.dateModified));
    expect(entry?.alternates?.languages?.['x-default']).toBe(new URL(post.path, ORIGIN).toString());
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
  // Replaces MM68's "every locale on every entry": the 14 unreviewed locales
  // (he-IL, es-ES and the 12 model-written ones) are noindex, so no sitemap
  // entry may name them. Tool entries may list fewer (body coverage, S2).
  const reviewed = locales.filter((l) => l.translated && l.reviewed);
  const unreviewed = locales.filter((l) => l.translated && !l.reviewed);

  it.each(['', 'true'])('non-tool entries carry exactly the reviewed locales plus x-default (NEXT_PUBLIC_SEO_FULL_INDEX=%j)', (flag) => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', flag);
    const expected = [...reviewed.map((l) => l.code), 'x-default'].sort();
    for (const e of sitemap()) {
      if (new URL(e.url).pathname.startsWith('/tools/')) continue;
      expect(Object.keys(e.alternates?.languages ?? {}).sort(), e.url).toEqual(expected);
    }
  });

  it.each(['', 'true'])('no unreviewed locale appears anywhere in the sitemap (NEXT_PUBLIC_SEO_FULL_INDEX=%j)', (flag) => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', flag);
    const entries = sitemap();
    const all = entries.flatMap((e) => [e.url, ...Object.values(e.alternates?.languages ?? {})]);
    for (const l of unreviewed) {
      expect(all.filter((u) => new URL(u as string).pathname.split('/')[1] === l.prefix), l.prefix).toEqual([]);
      for (const e of entries) expect(Object.keys(e.alternates?.languages ?? {}), e.url).not.toContain(l.code);
    }
  });
});

describe('MM85 real dates', () => {
  it.each(['', 'true'])('no lastModified equals the build time (NEXT_PUBLIC_SEO_FULL_INDEX=%j)', (flag) => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', flag);
    const before = Date.now();
    const entries = sitemap();
    for (const e of entries) {
      const d = e.lastModified as Date;
      expect(d, e.url).toBeInstanceOf(Date);
      expect(Number.isNaN(d.getTime()), e.url).toBe(false);
      // A real calendar day (UTC midnight), never "now".
      expect(d.toISOString().endsWith('T00:00:00.000Z'), e.url).toBe(true);
      expect(d.getTime()).toBeLessThan(before);
    }
  });

  it('blog and tutorial entries carry their own dates; the three posts are not one shared date', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', '');
    const byUrl = new Map(sitemap().map((e) => [e.url, (e.lastModified as Date).toISOString().slice(0, 10)]));
    for (const p of BLOG_POSTS) expect(byUrl.get(new URL(p.path, ORIGIN).toString())).toBe(p.dateModified);
    expect(new Set(BLOG_POSTS.map((p) => p.dateModified)).size).toBeGreaterThan(1);
    expect(byUrl.get(new URL('/tutorials/motion', ORIGIN).toString())).toBe('2026-10-26');
    expect(byUrl.get(new URL('/contact', ORIGIN).toString())).toBe('2026-10-28');
    // MM84 rewrote the copy-bar tool pages and set their lastReviewed to the rewrite date.
    expect(byUrl.get(new URL('/tools/convert-video-to-animated-gif', ORIGIN).toString())).toBe('2026-10-29');
  });

  it('the full-index /changelog entry is the newest changelog date', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', 'true');
    const e = sitemap().find((x) => x.url === new URL('/changelog', ORIGIN).toString());
    expect((e?.lastModified as Date).toISOString().slice(0, 10)).toBe(CHANGELOG[0].date);
  });
});
