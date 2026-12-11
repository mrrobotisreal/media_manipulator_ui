import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

import { indexableToolSlugs } from '@/content/reviewAllowlist';
import { locales } from '@/i18n/locales';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

// MM181: the Darkroom card's test renders a client component (useLocalization reads the router).
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/' }));

import HomeContent from './home-content';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ');
const words = (html: string) => text(html).split(/\s+/).filter(Boolean).length;

describe('MM85 home page (acceptance 5)', () => {
  it('English homeContent prose is at least 450 words and has the four sections', () => {
    const html = renderToStaticMarkup(<HomeContent locale="en-US" />);
    // The homeContent strings themselves (the tool grid's names and taglines are not counted).
    const pages = JSON.parse(readFileSync(join(__dirname, '..', '..', 'i18n', 'locales', 'en-us', 'interface', 'pages.json'), 'utf8'));
    const all = (v: unknown): string => (typeof v === 'string' ? v : Array.isArray(v) ? v.map(all).join(' ') : v && typeof v === 'object' ? Object.values(v).map(all).join(' ') : '');
    expect(words(all(pages.homeContent))).toBeGreaterThanOrEqual(450);
    // And it is all in the server-rendered HTML.
    expect(words(html)).toBeGreaterThanOrEqual(450);
    for (const h of ['Tools for every kind of media file', 'Three steps, no account', 'The things we leave out on purpose', 'Built by one engineer, operated by CreaTV Ltd.']) {
      expect(html).toContain(h);
    }
    expect(html).toContain('href="/about"');
    expect(html).toContain('href="/contact"');
  });

  it('links only indexable tool pages (the 19 and the quality-gated pages)', () => {
    const html = renderToStaticMarkup(<HomeContent locale="en-US" />);
    const slugs = [...html.matchAll(/href="\/tools\/([^"/]+)"/g)].map((m) => m[1]);
    expect(slugs.length).toBeGreaterThan(15);
    for (const s of slugs) expect(indexableToolSlugs()).toContain(s);
    // MM195: the approved upscaler joins the popular list.
    expect(slugs).toContain('ai-image-upscaler');
  });

  it.each(locales.map((l) => [l.code]))('%s renders every section with no raw keys or stray tags', (code) => {
    const html = renderToStaticMarkup(<HomeContent locale={code} />);
    expect(html).not.toContain('homeContent.');
    expect(html).not.toMatch(/&lt;\/?[a-zA-Z]+&gt;/);
    expect((html.match(/<h2/g) ?? []).length).toBe(5);
  });

  it('the converter (dropzone) precedes the popular chips and the Darkroom card in source order', () => {
    const src = readFileSync(join(__dirname, '..', '..', 'views', 'file-converter-app.tsx'), 'utf8');
    const dropzone = src.indexOf("t('interface:home.upload.dragDrop')");
    const chips = src.indexOf("t('accessibility:home.popularTools')");
    // MM148: the card is its own component (Backlight + Border Beam + Magic Card).
    const darkroom = src.indexOf('<DarkroomCtaCard />');
    expect(dropzone).toBeGreaterThan(0);
    expect(chips).toBeGreaterThan(dropzone);
    expect(darkroom).toBeGreaterThan(chips);
    const card = readFileSync(join(__dirname, 'darkroom-cta-card.tsx'), 'utf8');
    expect(card).toContain("t('interface:home.contentStudioCta.title')");
    expect(card).toContain("localized('/tools/content-studio')");
  });
});

describe('MM153: the reviews marquee slot', () => {
  it('sits after How it works and before Popular tools, and is absent when the slot is empty', () => {
    const withSlot = renderToStaticMarkup(<HomeContent locale="en-US" reviews={<section data-testid="reviews-slot" />} />);
    const how = withSlot.indexOf('Three steps, no account');
    const slot = withSlot.indexOf('data-testid="reviews-slot"');
    const popular = withSlot.indexOf('Popular tools') >= 0 ? withSlot.indexOf('Popular tools') : withSlot.indexOf('href="/tools/');
    expect(how).toBeGreaterThan(-1);
    expect(slot).toBeGreaterThan(how);
    expect(withSlot.lastIndexOf('<ul class="grid grid-cols-1 gap-2 sm:grid-cols-2">')).toBeGreaterThan(slot);
    expect(popular).toBeGreaterThan(-1);
    const without = renderToStaticMarkup(<HomeContent locale="en-US" />);
    expect(without).not.toContain('lg:order-1 lg:col-span-2');
  });
});

describe('MM181: the home cards say what the editors are', () => {
  it('Medi’s card in the Popular grid reads "Medi · AI copilot", and no other card gains a descriptor', () => {
    const html = renderToStaticMarkup(<HomeContent locale="en-US" />);
    const medi = html.match(/<a[^>]*href="\/tools\/medi"[^>]*>([\s\S]*?)<\/a>/);
    expect(medi).not.toBeNull();
    expect(text(medi![1]).replace(/\s+/g, ' ').trim()).toMatch(/^Medi · , AI copilot /);
    expect(medi![1]).toContain('<span class="sr-only">,</span>');
    expect((html.match(/class="sr-only">,<\/span>/g) ?? []).length).toBe(1);
  });

  it('the Darkroom card’s title reads "Darkroom · Video editor"', async () => {
    const { render, screen, cleanup } = await import('@testing-library/react');
    const { I18nextProvider } = await import('react-i18next');
    const { createI18nInstance } = await import('@/i18n');
    const { DarkroomCtaCard } = await import('./darkroom-cta-card');
    render(
      <I18nextProvider i18n={createI18nInstance('en-US')}>
        <DarkroomCtaCard />
      </I18nextProvider>,
    );
    const card = screen.getByTestId('home-darkroom-card');
    expect(card.textContent).toContain('Darkroom ·, Video editor');
    expect(screen.getByRole('link').getAttribute('href')).toBe('/tools/content-studio');
    expect(screen.getByRole('link').getAttribute('data-track')).toBe('home.darkroom:open');
    cleanup();
  });
});

describe('MM179: nothing on the home page is wider than a 320px phone', () => {
  // An implicit grid track is `auto` and grows to its widest unbreakable content (a long
  // translated word, a nowrap name); `grid-cols-1` is minmax(0, 1fr) and never does.
  it('the content grid and the popular-tools list use a minmax(0, 1fr) column below their breakpoints', () => {
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(<HomeContent locale="vi-VN" />), 'text/html');
    const cls = (el: Element | null) => (el?.getAttribute('class') ?? '').split(/\s+/);
    expect(cls(doc.querySelector('[data-testid="home-content"]'))).toContain('grid-cols-1');
    expect(cls(doc.querySelector('[data-section="home-popular-tools"] ul'))).toContain('grid-cols-1');
  });

  it('the converter grid in the hero does the same', () => {
    const src = readFileSync(join(__dirname, '..', '..', 'views', 'file-converter-app.tsx'), 'utf8');
    expect(src).toMatch(/className="mx-auto grid w-full max-w-\[1600px\] grid-cols-1 [^"]*" data-section="home-converter"/);
  });
});
