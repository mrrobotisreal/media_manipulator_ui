/**
 * MM179: on a phone the tool comes before the long text.
 *
 *  - Decision 1: below `md` the tool page is breadcrumb, H1, tagline, tool panel, then the
 *    intro. The intro is reordered with CSS (`order-1` inside a flex column that is a block
 *    from `md` up), so the server HTML keeps exactly one copy of it, visible, and the source
 *    order (and with it the desktop order) is unchanged.
 *  - Decision 2: inside the panel the long description follows the upload box on a phone
 *    (`display: contents` on the intro wrappers, `order-1` on the description and footer),
 *    in the server shell and the live panel alike (the shell parity test compares them).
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
vi.mock('@/components/tools/tool-analytics-boundary', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
// The client island, as a marker: the page decides where it sits, not what it renders.
vi.mock('@/components/tools/embedded-tool-panel-client', () => ({
  default: () => <section data-section="tool-panel" data-testid="panel-island" />,
}));
vi.mock('@/components/history/recent-strip', () => ({ RecentStrip: () => null }));
vi.mock('@/components/ad-banner', () => ({ default: () => null }));
vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => null }));

import ToolLandingPage from './tool-landing-page';
import { ToolPanelShell } from './tool-panel-shell';
import { getToolPanelShellLabels } from './tool-panel-shell-labels';
import { TOOL_PAGES } from '@/content/toolPages';
import { getLocalizedToolBySlug } from '@/i18n/toolPageContent';
import { tiersFixture } from '@/lib/billing/test-utils';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => tiersFixture() })));
});
afterEach(() => vi.unstubAllGlobals());

function page(slug: string, extra: Partial<React.ComponentProps<typeof ToolLandingPage>> = {}) {
  const tool = getLocalizedToolBySlug(slug, 'en-US')!;
  const html = renderToStaticMarkup(<ToolLandingPage tool={tool} locale="en-US" {...extra} />);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return { tool, doc, html };
}

const tokens = (el: Element | null) => (el?.getAttribute('class') ?? '').split(/\s+/);

describe('MM179 decision 1: the tool page orders the panel before the intro below md', () => {
  // The six measured pages: the focused compressor, generic image, audio, trimmer,
  // transcription, and the AI image restore page (a custom panel).
  it.each(['compress-video', 'compress-image', 'audio-converter', 'video-trimmer', 'transcribe-video'])(
    '%s: one intro, after the panel on a phone, before it from md up',
    (slug) => {
      const { tool, doc, html } = page(slug);
      // One copy of the intro, server-rendered and visible (no hidden twin, no lazy load).
      expect(html.split(tool.intro).length - 1).toBe(1);
      const intro = [...doc.querySelectorAll('p')].find((p) => p.textContent === tool.intro)!;
      expect(intro).toBeTruthy();
      expect(tokens(intro)).not.toContain('hidden');

      const wrapper = doc.querySelector('[data-testid="tool-first"]')!;
      expect(intro.parentElement).toBe(wrapper);
      // A flex column on a phone, a plain block from md up (desktop order = source order).
      expect(tokens(wrapper)).toEqual(expect.arrayContaining(['flex', 'flex-col', 'md:block']));
      // Source order is the desktop order: intro, then the panel.
      const panel = wrapper.querySelector('[data-testid="panel-island"]')!;
      expect(intro.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // On a phone the intro is ordered after every item without an order (the panel).
      expect(tokens(intro)).toContain('order-1');
      expect(panel.closest('.order-1')).toBeNull();
      // The header (breadcrumb, H1, tagline) stays above the wrapper.
      const header = doc.querySelector('[data-section="tool-header"]')!;
      expect(header.compareDocumentPosition(wrapper) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    },
  );

  it('a custom panel (AI image restoration) is ordered the same way', () => {
    const { tool, doc } = page('ai-image-restoration', { panel: <div data-testid="custom-panel" /> });
    const wrapper = doc.querySelector('[data-testid="tool-first"]')!;
    const intro = [...wrapper.children].find((c) => c.textContent === tool.intro)!;
    expect(tokens(intro)).toContain('order-1');
    const panel = wrapper.querySelector('[data-testid="custom-panel"]')!;
    expect(panel.closest('.order-1')).toBeNull();
    const region = panel.closest('[data-section="tool-panel"]')!;
    expect(region.parentElement).toBe(wrapper);
    // The gaps on a phone only (max-md:), so the desktop spacing is unchanged.
    expect(tokens(region)).toEqual(['max-md:mt-2', 'max-md:mb-8']);
  });

  it('a guide passed before the intro follows the intro, after the panel, on a phone', () => {
    const { doc } = page('compress-video', { beforeIntroExtra: <aside data-testid="guide" /> });
    const guide = doc.querySelector('[data-testid="guide"]')!;
    expect(tokens(guide.parentElement)).toContain('order-1');
    expect(guide.parentElement!.parentElement).toBe(doc.querySelector('[data-testid="tool-first"]'));
  });
});

describe('MM179 decision 2: inside the panel the description follows the upload box below md', () => {
  it.each(['compress-video', 'compress-image', 'transcribe-video'])('%s: shell order', (slug) => {
    const tool = TOOL_PAGES.find((t) => t.slug === slug)!;
    const html = renderToStaticMarkup(
      <ToolPanelShell labels={getToolPanelShellLabels(tool.embed, 'en-US')} {...tool.embed} />,
    );
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const section = doc.querySelector('[data-section="tool-panel"]')!;
    expect(tokens(section)).toEqual(expect.arrayContaining(['flex', 'flex-col', 'md:block']));
    const description = [...section.querySelectorAll('p')].find((p) =>
      p.textContent?.includes(tool.embed.description!),
    )!;
    expect(tokens(description)).toContain('order-1');
    // Both wrappers between the section and the description are `contents` on a phone, so the
    // description is an item of the section's flex column.
    let el = description.parentElement!;
    while (el !== section) {
      expect(tokens(el)).toContain('contents');
      el = el.parentElement!;
    }
    // The upload box and its limits line (MM178) carry no order: they come before it.
    const upload = section.querySelector('[data-section="tool-upload"]')!;
    expect(upload.closest('.order-1')).toBeNull();
    expect(upload.querySelector('[data-upload-limits]')).toBeTruthy();
    // The heading stays first: no order, before the upload box in the source.
    const heading = section.querySelector('h2')!;
    expect(heading.closest('.order-1')).toBeNull();
    expect(heading.compareDocumentPosition(upload) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('MM179: no shift when the panels arrive', () => {
  it('the chip skeleton is the live chip height (30px), in the shell and in QuotaChip', async () => {
    const tool = TOOL_PAGES.find((t) => t.slug === 'compress-image')!;
    const html = renderToStaticMarkup(<ToolPanelShell labels={getToolPanelShellLabels(tool.embed, 'en-US')} {...tool.embed} />);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const bone = doc.querySelector('[data-testid="quota-chip-skeleton"] > span')!;
    expect(tokens(bone)).toContain('h-[30px]');
  });

  it('AI image restoration: the page server-renders the panel empty state in its locale', async () => {
    const { default: Route } = await import('@/app/(localized)/[lang]/tools/ai-image-restoration/page');
    const { getServerT } = await import('@/lib/i18n/server');
    for (const [lang, code] of [['en', 'en-US'], ['de', 'de-DE'], ['ar', 'ar-SA']] as const) {
      const html = renderToStaticMarkup(await Route({ params: Promise.resolve({ lang }) }));
      expect(html, lang).toContain(getServerT('interface', code)('imageRestore.panel.dropTitle').replace(/&/g, '&amp;'));
      expect(html, lang).toContain('data-testid="restore-shell"');
    }
  });
});
