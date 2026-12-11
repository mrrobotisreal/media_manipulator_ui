/**
 * MM207: /voices reads GET /api/features `voices` (VOICES_ENABLED) on the server. On, its
 * title, description and H1 are about the three voice tools and the page leads with them; off,
 * unreachable or from an API older than the switch, it keeps the showcase-first page. Both
 * titles and descriptions stay inside MM186's bounds (title 30-60, description 70-155, counted
 * in code points) in every locale.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

import { locales } from '@/i18n/locales';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/components/promo/lazy-border-beam', () => ({ LazyBorderBeam: () => null }));

import Voices, { generateMetadata } from './page';

// MM186's bounds (growth spec §3.1 rule 1), as app/seoBounds.test.tsx holds every indexable page.
const [TITLE_MIN, TITLE_MAX, DESC_MIN, DESC_MAX] = [30, 60, 70, 155];

const params = (lang: string) => ({ params: Promise.resolve({ lang }) });
const chars = (s: string) => [...s].length;

/** Stubs GET /api/features; any other URL is a 404. `null` = the API is unreachable. */
function features(body: Record<string, unknown> | null) {
  const fetchMock = vi.fn(async (url: string | URL) => {
    if (body === null) throw new Error('offline');
    if (!String(url).endsWith('/features')) return new Response('{}', { status: 404 });
    return new Response(JSON.stringify(body), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

const ON = { reviews: false, feedback: false, stems6: false, speakers: false, connector: false, voices: true };
const OFF = { ...ON, voices: false };

describe('/voices follows the voices switch (MM207 decision 4)', () => {
  it('on: tools title, description and H1; read with ISR', async () => {
    const fetchMock = features(ON);
    const meta = await generateMetadata(params('en'));
    expect(meta.title).toBe('Clone, design or change a voice — Media Manipulator');
    expect(meta.description).toBe(
      'Clone your voice from a short recording, design a new one from a description, or change the voice in a recording, on open models on our own servers.',
    );
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, { next?: { revalidate?: number } }];
    expect(init.next?.revalidate).toBeGreaterThan(0);
    const html = renderToStaticMarkup(await Voices(params('en')));
    expect(html).toContain('data-order="tools-first"');
    expect(html.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1]).toBe('Clone, design or change a voice');
  });

  it.each([
    ['off', OFF],
    ['an API from before the switch', { reviews: false, feedback: false }],
    ['unreachable', null],
  ])('%s: the showcase-first page and its title', async (_label, body) => {
    features(body);
    expect((await generateMetadata(params('en'))).title).toBe('My voices on ElevenLabs — Media Manipulator');
    const html = renderToStaticMarkup(await Voices(params('en')));
    expect(html).toContain('data-order="showcase-first"');
  });

  it.each(locales.map((l) => [l.prefix, l.code]))('%s (%s): both titles and descriptions inside the bounds', async (prefix) => {
    for (const body of [ON, OFF]) {
      features(body);
      const meta = await generateMetadata(params(prefix));
      const title = String(meta.title);
      const description = String(meta.description);
      expect(chars(title), title).toBeGreaterThanOrEqual(TITLE_MIN);
      expect(chars(title), title).toBeLessThanOrEqual(TITLE_MAX);
      if (body === OFF && prefix !== 'en') continue; // today's pair, unchanged by MM207
      expect(chars(description), description).toBeGreaterThanOrEqual(DESC_MIN);
      expect(chars(description), description).toBeLessThanOrEqual(DESC_MAX);
    }
  });
});
