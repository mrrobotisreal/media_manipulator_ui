/**
 * MM175: `/alternatives/<slug>`. The route renders a known slug and 404s an unknown one; the
 * `reviewed` flag alone decides robots, structured data, the sitemap entry and the link from
 * the tool page (ticket decision 4, acceptance 2).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
// The tool page's client islands render nothing here.
vi.mock('@/components/tools/tool-analytics-boundary', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/components/tools/embedded-tool-panel-client', () => ({ default: () => null }));
vi.mock('@/components/history/recent-strip', () => ({ RecentStrip: () => null }));
vi.mock('@/components/ad-banner', () => ({ default: () => null }));
vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => null }));

import AlternativePageRoute, { dynamicParams, generateMetadata, generateStaticParams } from './page';
import ToolSlugPage from '../../tools/[slug]/page';
import sitemap from '@/app/sitemap';
import { ALTERNATIVE_PAGES, getAlternativePage } from '@/content/alternatives';
import { tiersFixture } from '@/lib/billing/test-utils';

const ORIGIN = 'https://www.media-manipulator.com';
const URL_REMOVE_BG = `${ORIGIN}/alternatives/remove-bg`;
const params = (slug: string, lang = 'en') => ({ params: Promise.resolve({ lang, slug }) });
const render = async (slug: string, lang = 'en') => renderToStaticMarkup(await AlternativePageRoute(params(slug, lang)));
const toolHtml = async (lang = 'en') =>
  renderToStaticMarkup(await ToolSlugPage({ params: Promise.resolve({ lang, slug: 'remove-background-from-image' }) }));

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, json: async () => tiersFixture() });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

/** Runs `fn` with remove-bg flipped to reviewed, then restores the shipped state. */
async function asHidden<T>(fn: () => Promise<T> | T): Promise<T> {
  const page = getAlternativePage('remove-bg')!;
  const before = { reviewed: page.reviewed, lastReviewed: page.lastReviewed };
  page.reviewed = false;
  page.lastReviewed = undefined;
  try {
    return await fn();
  } finally {
    page.reviewed = before.reviewed;
    page.lastReviewed = before.lastReviewed;
  }
}

describe('MM175: the route', () => {
  it('prerenders every entry (the page itself 404s other languages), and 404s anything else', () => {
    // Every slug for every parent: an empty list for one language leaves Next with slug-less
    // params and it prerenders nothing, English included.
    expect(generateStaticParams()).toEqual(ALTERNATIVE_PAGES.map((p) => ({ slug: p.slug })));
    expect(dynamicParams).toBe(false);
  });

  it('renders remove-bg: one H1, the tool action, the disclaimer, the sources', async () => {
    const html = await render('remove-bg');
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toContain('A remove.bg alternative for transparent cutouts');
    expect(html).toContain('href="/tools/remove-background-from-image"');
    expect(html).toContain('data-track="alt.cta:open-tool"');
    expect(html).toContain('not affiliated with remove.bg');
    expect(html).toContain('https://web.archive.org/web/20261130182714/https://www.remove.bg/faq');
    for (const id of ['alt-hero', 'alt-what-happened', 'alt-checklist', 'alt-compare', 'alt-steps', 'alt-limits', 'alt-faq', 'alt-sources']) {
      expect(html, id).toContain(`data-section="${id}"`);
    }
  });

  it('fills our numbers from /api/tiers (the fixture), never a literal', async () => {
    const html = await render('remove-bg');
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/tiers$/), expect.anything());
    // tiersFixture: guests 5 a day and 200 MB, free 30 a day and 1 GB, Premium $9 (odd on purpose).
    expect(html).toContain('5 cutouts a day without signing in');
    expect(html).toContain('JPG, PNG or WebP, up to 200 MB as a guest or 1 GB with a free account');
    expect(html).toContain('Premium, at $9 a month, raises that to 300 a day');
    expect(html).toContain('deleted after 24 hours');
  });

  it('falls back to number-free sentences when the API is unreachable', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    const html = await render('remove-bg');
    expect(html).toContain('A free daily allowance without signing in');
    expect(html).not.toMatch(/\{[a-z]+\.[a-zA-Z.]+\}/);
  });

  it('carries no ad', async () => {
    const html = await render('remove-bg');
    expect(html).not.toContain('adsbygoogle');
    expect(html).not.toContain('incontent');
  });

  it('404s an unknown slug and a non-English segment', async () => {
    await expect(render('not-a-page')).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(render('remove-bg', 'de')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(await generateMetadata(params('not-a-page'))).toEqual({});
  });
});

describe('MM175: the reviewed flag', () => {
  it('is reviewed (Mitch, 2026-12-10)', () => {
    expect(getAlternativePage('remove-bg')?.reviewed).toBe(true);
    expect(getAlternativePage('remove-bg')?.lastReviewed).toBe('2026-12-10');
  });

  it('reviewed: true is indexable, listed, linked, with structured data; false is the reverse', async () => {
    // Reviewed (as shipped).
    const shown = await generateMetadata(params('remove-bg'));
    expect(shown.robots).toEqual({ index: true, follow: true });
    const entry = sitemap().find((e) => e.url === URL_REMOVE_BG);
    expect(entry?.lastModified).toEqual(new Date('2026-12-10'));
    const tool = await toolHtml();
    expect(tool).toContain('href="/alternatives/remove-bg"');
    expect(tool).toContain('data-track="tool.alternative:remove-bg"');
    // The comparison pages are English only, so a translated tool page never links one.
    expect(await toolHtml('de')).not.toContain('/alternatives/remove-bg');
    const html = await render('remove-bg');
    expect(html).toContain('"@type":"FAQPage"');
    expect(html).toContain('5 cutouts a day without an account');

    // Hidden.
    await asHidden(async () => {
      const hidden = await generateMetadata(params('remove-bg'));
      expect(hidden.robots).toEqual({ index: false, follow: true });
      expect(hidden.alternates?.canonical).toBe(URL_REMOVE_BG);
      expect(hidden.alternates?.languages).toBeUndefined();
      expect(sitemap().map((e) => e.url)).not.toContain(URL_REMOVE_BG);
      expect(await toolHtml()).not.toContain('/alternatives/remove-bg');
      expect(await render('remove-bg')).not.toContain('application/ld+json');
    });

    // And back.
    expect(sitemap().map((e) => e.url)).toContain(URL_REMOVE_BG);
  });
});

// MM187: every entry, not only remove-bg, is hidden as shipped and becomes indexable, listed and
// linked from its English tool page by the flag alone. The tool page is rendered through
// ToolLandingPage (the content-studio route wraps the same component around its editor panel).
import ToolLandingPage from '@/components/tools/tool-landing-page';
import { getLocalizedToolBySlug } from '@/i18n/toolPageContent';
import { pageToolSlugs } from '@/content/alternatives';

const landingHtml = (toolSlug: string, locale = 'en-US') =>
  renderToStaticMarkup(<ToolLandingPage tool={getLocalizedToolBySlug(toolSlug, locale)!} panel={<div />} locale={locale} />);

async function flipped<T>(slug: string, fn: () => Promise<T> | T): Promise<T> {
  const page = getAlternativePage(slug)!;
  const before = { reviewed: page.reviewed, lastReviewed: page.lastReviewed };
  page.reviewed = false;
  page.lastReviewed = undefined;
  try {
    return await fn();
  } finally {
    page.reviewed = before.reviewed;
    page.lastReviewed = before.lastReviewed;
  }
}

describe('MM187: every comparison page', () => {
  it.each(ALTERNATIVE_PAGES.map((p) => [p.slug]))('%s renders: one H1, the primary action, every source, no ad', async (slug) => {
    const page = getAlternativePage(slug)!;
    const html = await render(slug);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toContain(`href="/tools/${page.toolSlug}"`);
    expect(html).toContain('data-track="alt.cta:open-tool"');
    expect(html).toContain(`not affiliated with ${page.competitor}`);
    for (const s of page.sources) expect(html, s.id).toContain(`href="${s.href}"`);
    for (const toolSlug of pageToolSlugs(page)) expect(html, toolSlug).toContain(`href="/tools/${toolSlug}"`);
    expect(html).not.toContain('adsbygoogle');
    expect(html).not.toMatch(/\{[a-z]+\.[a-zA-Z.]+\}/);
    await expect(render(slug, 'fr')).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it.each(ALTERNATIVE_PAGES.map((p) => [p.slug]))('%s: reviewed as shipped (indexed, listed, linked), and the flag alone hides it', async (slug) => {
    const page = getAlternativePage(slug)!;
    const url = `${ORIGIN}/alternatives/${slug}`;
    const link = `href="/alternatives/${slug}"`;

    expect((await generateMetadata(params(slug))).robots).toEqual({ index: true, follow: true });
    expect(sitemap().find((e) => e.url === url)?.lastModified).toEqual(new Date('2026-12-10'));
    const tool = landingHtml(page.toolSlug);
    expect(tool).toContain(link);
    expect(tool).toContain(`data-track="tool.alternative:${slug}"`);
    expect(landingHtml(page.toolSlug, 'de')).not.toContain(link);
    expect(await render(slug)).toContain('"@type":"FAQPage"');

    await flipped(slug, async () => {
      const hidden = await generateMetadata(params(slug));
      expect(hidden.robots).toEqual({ index: false, follow: true });
      expect(hidden.alternates?.canonical).toBe(url);
      expect(hidden.alternates?.languages).toBeUndefined();
      expect(sitemap().map((e) => e.url)).not.toContain(url);
      expect(landingHtml(page.toolSlug)).not.toContain(link);
      expect(await render(slug)).not.toContain('application/ld+json');
    });

    expect(sitemap().map((e) => e.url)).toContain(url);
  });
});

describe('MM187: VEED', () => {
  it('fills Darkroom numbers from /api/tiers and keeps VEED figures as read', async () => {
    const html = await render('veed');
    // tiersFixture: guests 5 exports a day at 1080 lines, free 30 at 1440, Premium $9 (odd on purpose).
    expect(html).toContain('5 exports a day as a guest, no sign-in');
    expect(html).toContain('1080 lines; 1440 with a free account');
    expect(html).toContain('Premium, $9 a month for one account');
    expect(html).toContain('Creator, $25 a month per user, billed monthly');
    expect(html).toContain('data-state="limited"');
    expect(html).toContain('data-testid="alt-tools"');
  });

  it('falls back to number-free sentences when the API is unreachable', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    const html = await render('veed');
    expect(html).toContain('A daily export allowance for guests, no sign-in');
    expect(html).not.toContain('$9');
  });
});

describe('MM187: Kapwing', () => {
  it('fills Darkroom numbers from /api/tiers and keeps Kapwing figures as read', async () => {
    const html = await render('kapwing');
    // tiersFixture: Premium $9 a month, $90 a year; free accounts 30 exports and 5 projects.
    expect(html).toContain('Premium: $9, or $90 for a year');
    expect(html).toContain('raises the allowance to 30 exports a day and 5 saved projects');
    expect(html).toContain('Pro: $24 billed monthly, or $16 a month on the annual plan');
    expect(html).toContain('id="alt-where-kapwing-wins"');
  });
});

describe('MM187: Clideo', () => {
  it('compares against the single-purpose tools, with live limits', async () => {
    const html = await render('clideo');
    // tiersFixture: guests 200 MB and 5 minutes, free 1 GB and 20 minutes, Premium $9 / $90.
    expect(html).toContain('href="/tools/video-trimmer"');
    expect(html).toContain('200 MB per file, 1 GB with a free account');
    expect(html).toContain('5 minutes as a guest, 20 minutes with a free account');
    expect(html).toContain('Premium, $9 a month or $90 a year');
    expect(html).toContain('Pro, $12 a month or $108 a year');
  });
});

describe('MM187: FreeConvert', () => {
  it('compares jobs against conversion minutes, with live limits', async () => {
    const html = await render('freeconvert');
    // tiersFixture: guests 5 jobs, 200 MB, 5 minutes; free 30 jobs and 20 minutes.
    expect(html).toContain('href="/tools/compress-video"');
    expect(html).toContain('5 jobs, one per file');
    expect(html).toContain('Up to 200 MB and 5 minutes of video');
    expect(html).toContain('5 for a guest and 30 with a free account');
    expect(html).toContain('Basic, $12.99 a month, or $10.83 a month paid yearly');
    // Only allowlisted tool pages are linked, never the thin converter hubs.
    expect(html).not.toContain('href="/tools/video-converter"');
    expect(html).not.toContain('href="/tools/image-converter"');
  });
});
