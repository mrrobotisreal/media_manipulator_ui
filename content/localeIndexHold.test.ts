import { describe, expect, it } from 'vitest';
import { buildToolMetadata, isToolPageIndexable, localeIndexing } from '@/lib/metadata';
import { fullyCoveredLocaleCodes, localeBodyCoverage } from '@/i18n/toolPageContent';
import { LOCALE_INDEX_HOLD_PATHS, isLocaleIndexHeld, isLocalePathHeld } from '@/content/localeIndexHold';
import { locales } from '@/i18n/locales';
import { blogPostMetadata, getBlogPost } from '@/lib/blogPosts';

// Mitch, 2026-11-04: keep the translated Aperture landing out of the index during the AdSense review.
describe('locale index hold (Aperture landing)', () => {
  it('the uk/ru/de bodies are complete, yet only English is indexable and advertised', () => {
    expect(isLocaleIndexHeld('aperture')).toBe(true);
    for (const code of ['uk-UA', 'ru-RU', 'de-DE']) {
      expect(localeBodyCoverage('aperture', code).complete, code).toBe(true);
      expect(isToolPageIndexable('aperture', code), code).toBe(false);
      const meta = buildToolMetadata('aperture', code);
      expect(meta.robots, code).toMatchObject({ index: false, follow: true });
      expect(meta.alternates?.languages, code).toBeUndefined();
    }
    expect(isToolPageIndexable('aperture', 'en-US')).toBe(true);
    expect(fullyCoveredLocaleCodes('aperture')).toEqual(['en-US']);
  });

  it('other reviewed pages keep the MM86 rule', () => {
    expect(isLocaleIndexHeld('compress-image')).toBe(false);
    expect(isToolPageIndexable('compress-image', 'de-DE')).toBe(true);
  });
});

// MM174 (growth spec §4.2, F5.3): two English-only texts served under the reviewed locales.
describe('locale index hold (paths)', () => {
  const HELD = ['/blog/introducing-sumrak', '/changelog'];
  const nonEnglish = locales.filter((l) => l.code !== 'en-US');

  it('holds exactly the Сумрак post and the changelog', () => {
    expect([...LOCALE_INDEX_HOLD_PATHS].sort()).toEqual([...HELD].sort());
    for (const p of HELD) expect(isLocalePathHeld(p), p).toBe(true);
    for (const p of ['/blog', '/about', '/blog/video/video-compression-guide']) expect(isLocalePathHeld(p), p).toBe(false);
  });

  it.each(HELD.map((p) => [p]))('%s: English stays indexable with no alternates; every other locale is noindex, follow', (path) => {
    const en = localeIndexing(path, 'en-US');
    expect(en.robots).toEqual({ index: true, follow: true });
    expect(en.languages).toBeUndefined();
    for (const l of nonEnglish) {
      const r = localeIndexing(path, l.code);
      expect(r.robots, l.code).toEqual({ index: false, follow: true });
      expect(r.languages, l.code).toBeUndefined();
    }
  });

  it('a path outside the hold keeps the MM86 rule', () => {
    expect(localeIndexing('/blog', 'de-DE').robots).toEqual({ index: true, follow: true });
    expect(Object.keys(localeIndexing('/blog', 'de-DE').languages ?? {})).toContain('x-default');
    expect(localeIndexing('/blog', 'fr-FR').robots).toEqual({ index: false, follow: true });
  });

  it('the two pages apply it in their own head (blog post and changelog metadata)', async () => {
    const post = getBlogPost('/blog/introducing-sumrak')!;
    expect(blogPostMetadata(post, 'en-US').robots).toEqual({ index: true, follow: true });
    expect(blogPostMetadata(post, 'en-US').alternates?.languages).toBeUndefined();
    const { generateMetadata } = await import('@/app/(localized)/[lang]/changelog/page');
    const enChangelog = await generateMetadata({ params: Promise.resolve({ lang: 'en' }) });
    expect(enChangelog.robots).toEqual({ index: true, follow: true });
    expect(enChangelog.alternates?.languages).toBeUndefined();
    for (const prefix of ['de', 'ru', 'uk']) {
      const l = locales.find((x) => x.prefix === prefix)!;
      expect(blogPostMetadata(post, l.code).robots, prefix).toEqual({ index: false, follow: true });
      expect(blogPostMetadata(post, l.code).alternates?.languages, prefix).toBeUndefined();
      const meta = await generateMetadata({ params: Promise.resolve({ lang: prefix }) });
      expect(meta.robots, prefix).toEqual({ index: false, follow: true });
      expect(meta.alternates?.languages, prefix).toBeUndefined();
    }
  });
});
