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
    const html = renderToStaticMarkup(<VoicesPage locale={code} />);
    expect(html).toMatch(/<img[^>]*alt="[^"]{20,}"[^>]*src="\/voices\/sumrak-cover.webp"|<img[^>]*src="\/voices\/sumrak-cover.webp"[^>]*alt="[^"]{20,}"/);
    expect(html).not.toContain('voices.sumrakImageAlt');
  });
});
