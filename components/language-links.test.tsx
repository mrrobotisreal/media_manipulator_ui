/**
 * MM174 acceptance 4 (growth spec §4.2, F5.1): every localized page's server
 * HTML carries an ordinary `<a href>` to each other indexable locale's home
 * page, and a translator deployment renders none.
 *
 * Tested on server output: `renderToStaticMarkup` of the server component and
 * of the real localized root layout (the client `Providers` island is stubbed
 * to render its `languageLinks` prop where the footer would).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { locales, reviewedLocales } from '@/i18n/locales';

// Each test re-imports the layout's module graph after resetModules (slow on a cold
// cache), hence the 30 s timeouts, as in lib/translator/hardening.test.tsx.
// lib/fonts.ts uses next/font/local, a build-time transform with no runtime outside Next.
vi.mock('next/font/local', () => ({
  default: () => ({ variable: 'font-var', className: 'font-class', style: { fontFamily: 'f' } }),
}));

async function loadWithRole(role: string) {
  vi.stubEnv('NEXT_PUBLIC_DEPLOY_ROLE', role);
  vi.stubEnv('NEXT_PUBLIC_TRANSLATOR_LOCALE', role ? 'de-DE' : '');
  vi.resetModules();
  vi.doMock('@/app/providers', () => ({
    default: ({ children, languageLinks }: { children: React.ReactNode; languageLinks?: React.ReactNode }) => (
      <>
        <main>{children}</main>
        <footer>{languageLinks}</footer>
      </>
    ),
  }));
  const [{ LanguageLinks }, layout] = await Promise.all([
    import('@/components/language-links'),
    import('@/app/(localized)/[lang]/layout'),
  ]);
  return { LanguageLinks, Layout: layout.default };
}

const pageHtml = async (Layout: Awaited<ReturnType<typeof loadWithRole>>['Layout'], lang: string) =>
  renderToStaticMarkup(await Layout({ children: <p>page</p>, params: Promise.resolve({ lang }) }));

afterEach(() => {
  vi.doUnmock('@/app/providers');
  vi.unstubAllEnvs();
});

describe('MM174: plain language links in the footer (production)', { timeout: 30_000 }, () => {
  it('the English page links /uk, /ru and /de with ordinary anchors, each named in its own language', async () => {
    const { Layout } = await loadWithRole('');
    const html = await pageHtml(Layout, 'en');
    expect(html).toContain('<a href="/de" hrefLang="de-DE" lang="de-DE"');
    expect(html).toContain('<a href="/ru" hrefLang="ru-RU" lang="ru-RU"');
    expect(html).toContain('<a href="/uk" hrefLang="uk-UA" lang="uk-UA"');
    expect(html).toMatch(/<a href="\/de"[^>]*>Deutsch<\/a>/);
    expect(html).toMatch(/<a href="\/ru"[^>]*>Русский<\/a>/);
    expect(html).toMatch(/<a href="\/uk"[^>]*>Українська<\/a>/);
    // The current locale is text, not a link.
    expect(html).not.toMatch(/<a href="\/"[^>]*>English<\/a>/);
    expect(html).toMatch(/<span lang="en-US" aria-current="true"[^>]*>English<\/span>/);
  });

  it.each(reviewedLocales.map((l) => [l.prefix, l.code]))('%s: links every other indexable locale, and no unreviewed one', async (prefix, code) => {
    const { Layout } = await loadWithRole('');
    const html = await pageHtml(Layout, prefix);
    for (const other of reviewedLocales) {
      const href = other.code === 'en-US' ? '/' : `/${other.prefix}`;
      const link = new RegExp(`<a href="${href}" hrefLang="${other.code}"[^>]*>${other.label}</a>`);
      expect(link.test(html), `${code} → ${other.code}`).toBe(other.code !== code);
    }
    for (const l of locales.filter((x) => !x.reviewed)) {
      expect(html, l.code).not.toContain(`hrefLang="${l.code}"`);
      expect(html, l.code).not.toContain(`href="/${l.prefix}"`);
    }
  });

  it('an unreviewed locale\'s pages still link the indexable ones (the list does not depend on the page locale)', async () => {
    const { Layout } = await loadWithRole('');
    const html = await pageHtml(Layout, 'fr');
    for (const l of reviewedLocales) expect(html, l.code).toContain(`hrefLang="${l.code}"`);
  });

  it('the list is a labelled navigation landmark in the page language', async () => {
    const { LanguageLinks } = await loadWithRole('');
    expect(renderToStaticMarkup(<LanguageLinks locale="de-DE" />)).toContain('<nav aria-label="Sprache"');
    expect(renderToStaticMarkup(<LanguageLinks locale="en-US" />)).toContain('<nav aria-label="Language"');
  });
});

describe('MM174: translator deployments', { timeout: 30_000 }, () => {
  it('render no language links', async () => {
    const { Layout, LanguageLinks } = await loadWithRole('translator');
    expect(renderToStaticMarkup(<LanguageLinks locale="de-DE" />)).toBe('');
    const html = await pageHtml(Layout, 'de');
    expect(html).not.toContain('footer-languages');
    expect(html).not.toContain('hrefLang=');
  });
});
