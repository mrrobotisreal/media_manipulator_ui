// Growth G5 (docs/growth/03-seo-spec.md §4.4): one trail feeds the visible breadcrumb and the
// BreadcrumbList data of the 18 non-tool routes, in the page's language, at the locale's addresses.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { BREADCRUMB_PATHS, breadcrumbListLd, breadcrumbTrail, hasBreadcrumbTrail } from '@/lib/breadcrumbs';
import { getSeoForPath, SITE_ORIGIN } from '@/lib/seo';
import { blogIndexJsonLd, blogPostJsonLd, BLOG_POSTS } from '@/lib/blogPosts';
import { defaultLocale, locales, localizeHref } from '@/i18n/locales';

type Ld = { '@type': string; itemListElement: { '@type': string; position: number; name: string; item: string }[] };

const SPEC_ROUTES = [
  '/about',
  '/contact',
  '/how-it-works',
  '/tools',
  '/tutorials',
  '/blog',
  '/blog/video/video-compression-guide',
  '/blog/image/image-optimization-guide',
  '/blog/audio/audio-quality-guide',
  '/blog/introducing-sumrak',
  '/tutorials/video/getting-started',
  '/tutorials/image/getting-started',
  '/tutorials/audio/getting-started',
  '/tutorials/ai-frame-interpolation',
  '/tutorials/content-studio',
  '/tutorials/motion',
  '/tutorials/aperture',
  '/tutorials/medi',
];

// Words that are the same in English and the locale's own copy (checked against the bundles):
// "Blog" in most Latin-script languages, "Tutorials" in German, "Contact" in French, "Home" in Italian.
const SAME_AS_ENGLISH = new Set(['Blog', 'Tutorials', 'Contact', 'Home']);

describe('breadcrumb trails (G5)', () => {
  it('covers exactly the 18 routes of spec §4.4', () => {
    expect([...BREADCRUMB_PATHS].sort()).toEqual([...SPEC_ROUTES].sort());
    expect(hasBreadcrumbTrail('/tools/compress-video')).toBe(false);
    expect(hasBreadcrumbTrail('/')).toBe(false);
  });

  it.each(locales.map((l) => l.code))('%s: every trail starts at home, ends at the page, under the locale prefix', (code) => {
    for (const p of BREADCRUMB_PATHS) {
      const trail = breadcrumbTrail(p, code);
      expect(trail[0].href).toBe(localizeHref('/', code));
      expect(trail.at(-1)!.href).toBe(localizeHref(p, code));
      expect(trail.length).toBe(p.startsWith('/blog/') || p.startsWith('/tutorials/') ? 3 : 2);
      for (const item of trail) {
        expect(item.name.trim(), `${code} ${p}`).not.toBe('');
        expect(item.name, `${code} ${p}`).not.toMatch(/[<>{}]|\b[a-z][A-Za-z]+\.[a-z][A-Za-z.]+\b/);
      }
    }
  });

  it.each(locales.filter((l) => l.code !== defaultLocale).map((l) => l.code))('%s: no name is left in English', (code) => {
    for (const p of BREADCRUMB_PATHS) {
      const en = breadcrumbTrail(p, defaultLocale);
      breadcrumbTrail(p, code).forEach((item, i) => {
        if (item.lang === 'en') return; // the English-only Sumrak post, marked as such
        if (item.name === en[i].name) expect(SAME_AS_ENGLISH.has(item.name), `${code} ${p} "${item.name}"`).toBe(true);
      });
    }
  });

  it.each(locales.map((l) => l.code))('%s: the BreadcrumbList is the visible trail, with absolute addresses', (code) => {
    for (const p of BREADCRUMB_PATHS) {
      const ld = breadcrumbListLd(p, code) as unknown as Ld;
      const trail = breadcrumbTrail(p, code);
      expect(ld['@type']).toBe('BreadcrumbList');
      expect(ld.itemListElement.map((e) => e.position)).toEqual(trail.map((_, i) => i + 1));
      expect(ld.itemListElement.map((e) => e.name)).toEqual(trail.map((i) => i.name));
      expect(ld.itemListElement.map((e) => e.item)).toEqual(trail.map((i) => (i.href === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${i.href}`)));
    }
  });

  it('names the pages as the site does (en, de)', () => {
    expect(breadcrumbTrail('/tutorials/motion', 'en-US').map((i) => i.name)).toEqual(['Home', 'Tutorials', expect.stringContaining('Motion')]);
    expect(breadcrumbListLd('/about', 'de-DE')).toMatchObject({
      itemListElement: [
        { name: 'Startseite', item: `${SITE_ORIGIN}/de` },
        { name: 'Über uns', item: `${SITE_ORIGIN}/de/about` },
      ],
    });
    expect(breadcrumbListLd('/about', 'en-US')).toMatchObject({
      itemListElement: [{ item: `${SITE_ORIGIN}/` }, { item: `${SITE_ORIGIN}/about` }],
    });
  });

  it('the audio guide shows its struck word in the trail and leaves it out of the data', () => {
    const last = breadcrumbTrail('/blog/audio/audio-quality-guide', 'en-US').at(-1)!;
    expect(last.struck).toEqual({ before: 'The Sound of', word: 'Silence', after: 'Quality: Bitrates, Sample Rates, and Formats' });
    expect(last.name).toBe('The Sound of Quality: Bitrates, Sample Rates, and Formats');
    expect(breadcrumbTrail('/blog/audio/audio-quality-guide', 'zh-CN').at(-1)!.name).not.toMatch(/\s/);
  });

  it('the English-only Sumrak post keeps its English title, marked lang="en" outside English', () => {
    const post = BLOG_POSTS.find((p) => p.path === '/blog/introducing-sumrak')!;
    expect(breadcrumbTrail(post.path, 'en-US').at(-1)).toEqual({ name: post.title, href: post.path });
    expect(breadcrumbTrail(post.path, 'ru-RU').at(-1)).toEqual({ name: post.title, href: `/ru${post.path}`, lang: 'en' });
  });
});

describe('one BreadcrumbList per page (G5)', () => {
  const count = (blocks: { '@type'?: unknown }[]) => blocks.filter((b) => b['@type'] === 'BreadcrumbList').length;

  it('the route SEO blocks and the blog data no longer carry an English BreadcrumbList for the 18 routes', () => {
    for (const p of BREADCRUMB_PATHS) expect(count(getSeoForPath(p).jsonLd), p).toBe(0);
    expect(count(blogIndexJsonLd())).toBe(0);
    for (const post of BLOG_POSTS) expect(count(blogPostJsonLd(post)), post.path).toBe(0);
  });

  it('tool pages keep theirs (built by lib/seo.ts, untouched by G5)', () => {
    expect(count(getSeoForPath('/tools/compress-video').jsonLd)).toBe(1);
  });

  it('the trail component is a server component (no client JavaScript added)', () => {
    const src = readFileSync(path.join(__dirname, '../components/seo/breadcrumbs.tsx'), 'utf8');
    expect(src).not.toMatch(/^\s*['"]use client['"]/m);
    expect(src).toContain('data-breadcrumb=""');
  });
});
