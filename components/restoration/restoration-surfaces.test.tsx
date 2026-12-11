/**
 * MM194: AI video restoration on the three surfaces the ticket names, rendered from the server
 * pages with the capabilities request mocked.
 *  - Decision 2: the home card sits beside the Darkroom card (one row from lg), its title and
 *    body carrying the server's numbers; `data-track="home.feature:video-restoration"`.
 *  - Decision 3: a fifth card in the /tools featured row, after Medi, quiet;
 *    `data-track="tools.featured:video-restoration"`.
 *  - Decision 4: the restoration page states its limits in one line inside the header.
 *  - The request failing shows the cards without numbers; restoration switched off shows none.
 *  - Decision 5: no competitor name or price on any of them.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/lib/analytics', () => ({ analytics: { track: vi.fn() }, EVENTS: { FEATURE_USED: 'feature_used' } }));
vi.mock('@/components/tools/tool-analytics-boundary', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/components/video-restore/video-restore-host-client', () => ({ default: () => <div data-testid="restore-panel" /> }));
vi.mock('@/components/ad-banner', () => ({ default: () => null }));
vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => null }));
// The home page's own client island is large; the slot it renders the card into is what matters.
vi.mock('@/views/file-converter-app', () => ({
  default: ({ featureCard }: { featureCard?: React.ReactNode }) => <div data-testid="converter">{featureCard}</div>,
}));
vi.mock('@/components/reviews/reviews-marquee', () => ({ ReviewsMarquee: () => null }));
vi.mock('@/components/voices/voice-showcase-section', () => ({ default: () => null }));
vi.mock('@/components/app-waitlist/app-waitlist-note', () => ({ AppWaitlistNote: () => null }));

import HomePage from '@/app/(localized)/[lang]/page';
import ToolsIndexPage from '@/app/(localized)/[lang]/tools/page';
import AiVideoRestorationRoute from '@/app/(localized)/[lang]/tools/ai-video-restoration/page';

const CAPS = {
  enabled: true,
  maxClipSeconds: 12,
  recommendedClipSeconds: 8,
  maxFrames: 360,
  maxSourceWidth: 1280,
  maxSourceHeight: 720,
  maxUploadSizeBytes: 1073741824,
  resultLinkTtlSeconds: 3600,
  models: ['realesrgan', 'swinir', 'hat', 'basicvsrpp', 'rvrt'].map((id) => ({
    id,
    group: 'frame',
    displayName: id,
    scales: [2, 4],
    available: true,
    estSecondsPerFrame: 1,
  })),
};

type Reply = { status: number; body: unknown } | 'throw';
let reply: Reply = { status: 200, body: CAPS };

beforeEach(() => {
  reply = { status: 200, body: CAPS };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (!String(url).endsWith('/video-restore/capabilities')) return new Response('{}', { status: 404 });
      if (reply === 'throw') throw new TypeError('offline');
      return new Response(JSON.stringify(reply.body), { status: reply.status });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const params = (lang = 'en') => ({ params: Promise.resolve({ lang }) });
const home = async (lang = 'en') => renderToStaticMarkup(await HomePage(params(lang)));
const tools = async (lang = 'en') => renderToStaticMarkup(await ToolsIndexPage(params(lang)));
const restorePage = async (lang = 'en') => renderToStaticMarkup(await AiVideoRestorationRoute(params(lang)));
const text = (html: string) => html.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');

/** The markup from the element carrying `attr="value"` to the end of its first link. */
const block = (html: string, attr: string) => {
  const start = html.indexOf(attr);
  return start < 0 ? '' : html.slice(html.lastIndexOf('<', start), html.indexOf('</a>', start) + 4);
};

/** The limits line: its whole `<ul …>…</ul>`. */
const limitsLine = (html: string) => {
  const at = html.indexOf('data-testid="restoration-limits"');
  return at < 0 ? '' : html.slice(html.lastIndexOf('<ul', at), html.indexOf('</ul>', at) + 5);
};

const COMPETITORS = /topaz|videoupscaler|\$\s?\d|€\s?\d|per month|\/mo\b/i;

describe('MM194 decision 2: the home card beside Darkroom', () => {
  it('renders the server numbers, links the tool page and carries its data-track', async () => {
    const html = await home();
    const card = block(html, 'data-testid="home-restoration-card"');
    expect(card).toContain('href="/tools/ai-video-restoration"');
    expect(card).toContain('data-track="home.feature:video-restoration"');
    expect(card).toContain('data-section="home-video-restoration"');
    expect(text(card)).toContain('Compare 5 AI restoration models on your own clip');
    expect(text(card)).toContain('Pick up to 12 seconds of any video');
    expect(card).not.toMatch(COMPETITORS);
  });

  it('a localized page links the localized address', async () => {
    const card = block(await home('de'), 'data-testid="home-restoration-card"');
    expect(card).toContain('href="/de/tools/ai-video-restoration"');
    expect(text(card)).toContain('5');
  });

  it('the request failed: the card shows with no number in it', async () => {
    reply = 'throw';
    const card = block(await home(), 'data-testid="home-restoration-card"');
    expect(card).not.toBe('');
    expect(text(card)).not.toMatch(/\d/);
  });

  it('switched off on the server: no card', async () => {
    reply = { status: 200, body: { ...CAPS, enabled: false } };
    expect(await home()).not.toContain('home-restoration-card');
  });
});

describe('MM194 decision 3: the /tools featured row', () => {
  it('a fifth featured card after Medi, quiet, with the numbers and its data-track', async () => {
    const html = await tools();
    const order = ['tools-featured-darkroom', 'tools-featured-motion', 'tools-featured-aperture', 'tools-featured-medi', 'tools-featured-video-restoration'].map(
      (id) => html.indexOf(`data-testid="${id}"`),
    );
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const card = block(html, 'data-testid="tools-featured-video-restoration"');
    expect(card).toContain('href="/tools/ai-video-restoration"');
    expect(card).toContain('data-track="tools.featured:video-restoration"');
    expect(text(card)).toContain('Compare 5 AI restoration models');
    expect(card).not.toMatch(COMPETITORS);
    // The grid card stays: the featured card is an addition, not a move.
    expect(html.indexOf('data-testid="tool-card-ai-video-restoration"')).toBeGreaterThan(-1);
  });

  it('switched off: no featured card', async () => {
    reply = { status: 503, body: { error: 'not configured' } };
    expect(await tools()).toContain('data-testid="tools-featured-video-restoration"');
    reply = { status: 200, body: { ...CAPS, enabled: false } };
    expect(await tools()).not.toContain('data-testid="tools-featured-video-restoration"');
  });
});

describe('MM194 decision 4: the limits in one line at the top of the tool page', () => {
  it('inside the header, after the tagline and before the panel', async () => {
    const html = await restorePage();
    const header = html.slice(html.indexOf('data-section="tool-header"'), html.indexOf('</header>'));
    const line = limitsLine(html);
    expect(line).not.toBe('');
    expect(header).toContain(line);
    expect(text(line)).toMatch(/Clips up to 12 seconds .*Source up to 1280 × 720 .*5 models to compare .*One AI job per run/);
    expect(html.indexOf('data-testid="restoration-limits"')).toBeLessThan(html.indexOf('data-testid="restore-panel"'));
    expect(line).toContain('aria-label="Restoration limits"');
    expect(text(line)).not.toMatch(COMPETITORS);
  });

  it('the request failed: one sentence with no number; switched off: no line', async () => {
    reply = 'throw';
    const line = limitsLine(await restorePage());
    expect(text(line)).toContain('Short clips, AI jobs counted by length');
    expect(text(line)).not.toMatch(/\d/);
    reply = { status: 200, body: { ...CAPS, enabled: false } };
    expect(await restorePage()).not.toContain('data-testid="restoration-limits"');
  });

  it('translated in Russian, with the server numbers', async () => {
    const line = limitsLine(await restorePage('ru'));
    expect(text(line)).toMatch(/12/);
    expect(text(line)).toMatch(/1280 × 720/);
    expect(text(line)).not.toMatch(/Clips up to|One AI job/);
  });
});
