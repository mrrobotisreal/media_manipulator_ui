/**
 * MM156: /voices keeps its sections and test ids, and the "Need a voiceover for your edit?"
 * card shows the Сумрак cover (lazy, sized, alt text in every locale) linking where the
 * paragraph's link goes.
 */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

import { locales } from '@/i18n/locales';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
// The beam is a next/dynamic chunk mounted after idle; never rendered on the server.
vi.mock('@/components/promo/lazy-border-beam', () => ({ LazyBorderBeam: () => null }));

import VoicesPage from './voices';

const SUMRAK = 'https://www.winapps.io/projects/sumrak';

/** The page's top-level `data-section` values, in document order. */
const sections = (html: string) => [...html.matchAll(/data-section="([a-z0-9-]+)"/g)].map((m) => m[1]);
const before = (list: string[], a: string, b: string) => list.indexOf(a) >= 0 && list.indexOf(a) < list.indexOf(b);

describe('/voices section order (MM207)', () => {
  it('tools on: the three tools first, then consent, watermark, privacy and limits, the maker last', () => {
    const html = renderToStaticMarkup(<VoicesPage locale="en-US" toolsFirst />);
    const order = sections(html);
    expect(html).toContain('data-order="tools-first"');
    expect(order.slice(0, 3)).toEqual(['voices-hero', 'voices-make-your-own', 'voices-tools']);
    for (const [a, b] of [
      ['voices-tools', 'voices-consent'],
      ['voices-consent', 'voices-watermark'],
      ['voices-watermark', 'voices-privacy'],
      ['voices-privacy', 'voices-limits'],
      ['voices-limits', 'voices-maker'],
    ]) {
      expect(before(order, a, b), `${a} before ${b}`).toBe(true);
    }
    // The maker section is last and holds the showcase, how to use it, Darkroom and Сумрак.
    const maker = html.slice(html.indexOf('data-section="voices-maker"'));
    expect(order.indexOf('voices-maker')).toBe(order.indexOf('voices-links') + 1);
    for (const id of ['voice-showcase', 'voices-how-to', 'voices-darkroom']) expect(maker).toContain(`data-section="${id}"`);
    expect(maker).toContain('data-testid="voices-showcase-frame"');
    expect(maker).toContain('data-track="voices.darkroom:open"');
    expect(maker).toContain('data-track="voices.sumrak:image"');
  });

  it('tools on: the H1 is about the tools; Mitch’s name moves to the maker section', () => {
    const html = renderToStaticMarkup(<VoicesPage locale="en-US" toolsFirst />);
    expect(html.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1]).toBe('Clone, design or change a voice');
    const hero = html.slice(0, html.indexOf('</header>'));
    expect(hero).not.toContain('Mitchell Wintrow');
    expect(hero).not.toContain('ElevenLabs');
    const maker = html.slice(html.indexOf('data-section="voices-maker"'));
    expect(maker).toContain('<h2 id="voices-maker-title"');
    expect(maker).toContain('Mitchell Wintrow');
    // "Above" and "below" are only true in the showcase-first order.
    expect(html).not.toContain('data-testid="voices-two-kinds"');
    expect(html).not.toMatch(/voices (above|below)/i);
  });

  it('tools on: the three cards keep their data-track values and lead the page', () => {
    const html = renderToStaticMarkup(<VoicesPage locale="en-US" toolsFirst />);
    const first = html.indexOf('data-track="voices.make:clone"');
    expect(first).toBeGreaterThan(html.indexOf('</header>'));
    expect(first).toBeLessThan(html.indexOf('data-section="voices-tools"'));
    for (const key of ['design', 'change']) expect(html).toContain(`data-track="voices.make:${key}"`);
  });

  it('tools off (or unknown): today’s order, showcase first, with Mitch’s name in the hero', () => {
    const html = renderToStaticMarkup(<VoicesPage locale="en-US" />);
    const order = sections(html);
    expect(html).toContain('data-order="showcase-first"');
    expect(order.slice(0, 4)).toEqual(['voices-hero', 'voice-showcase', 'voices-make-your-own', 'voices-two-kinds']);
    expect(order.at(-2)).toBe('voices-how-to');
    expect(order.at(-1)).toBe('voices-darkroom');
    expect(order).not.toContain('voices-maker');
    expect(html.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1]).toBe('My voices on ElevenLabs');
    expect(html.slice(0, html.indexOf('</header>'))).toContain('Mitchell Wintrow');
  });

  it.each(locales.map((l) => [l.code]))('%s: both orders render every key (no raw keys)', (code) => {
    for (const toolsFirst of [true, false]) {
      const html = renderToStaticMarkup(<VoicesPage locale={code} toolsFirst={toolsFirst} />);
      expect(html).not.toMatch(/voices\.(toolsFirst|makeYourOwn|tools|maker)\./);
      expect(html.match(/<h1[^>]*>/g)?.length).toBe(1);
    }
  });
});

describe('/voices (MM156)', () => {
  it('keeps the sections and test ids, with the demo in the focal frame', () => {
    const html = renderToStaticMarkup(<VoicesPage locale="en-US" />);
    for (const id of ['voices-showcase-frame', 'voices-two-kinds', 'voices-tools', 'voices-consent', 'voices-watermark', 'voices-privacy']) {
      expect(html).toContain(`data-testid="${id}"`);
    }
    expect(html).toMatch(/^(<link [^>]*>)*<div class="mm-motion-always /);
    expect(html).toContain('href="/tools/content-studio"');
    expect(html.match(/data-magic-card-spotlight=""/g)?.length).toBeGreaterThanOrEqual(2 + 3 + 1 + 3);
  });

  it('puts the Сумрак cover above the Сумрак paragraph, lazy and sized, linking to winapps', () => {
    const html = renderToStaticMarkup(<VoicesPage locale="en-US" />);
    const block = html.slice(html.indexOf('data-testid="voices-sumrak-image"') - 200);
    expect(block).toMatch(new RegExp(`<a href="${SUMRAK}"[^>]*data-testid="voices-sumrak-image"`));
    expect(block).toMatch(/<img[^>]*src="\/voices\/sumrak-cover.webp"/);
    expect(block).toMatch(/<img[^>]*width="720"[^>]*height="344"/);
    expect(block).toMatch(/<img[^>]*loading="lazy"/);
    expect(block).toContain('alt="Сумрак app icon and wordmark with the tagline Learn Russian, one nightmare at a time"');
    expect(block.indexOf('sumrak-cover.webp')).toBeLessThan(block.indexOf('They also narrate the stories'));
  });

  it.each(locales.map((l) => [l.code]))('%s renders the cover with an alt text', (code) => {
    const html = renderToStaticMarkup(<VoicesPage locale={code} toolsFirst />);
    expect(html).toMatch(/<img[^>]*alt="[^"]{20,}"[^>]*src="\/voices\/sumrak-cover.webp"|<img[^>]*src="\/voices\/sumrak-cover.webp"[^>]*alt="[^"]{20,}"/);
    expect(html).not.toContain('voices.sumrakImageAlt');
  });
});
