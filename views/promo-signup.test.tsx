/**
 * MM153: /sign-up places the reviews marquee slot after "What you get" and before the final
 * band, and renders exactly as before without it.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
// The client islands around the page body render nothing here.
vi.mock('@/components/promo/promo-tracker', () => ({ PromoTracker: () => null, PromoCelebration: () => null }));
vi.mock('@/components/promo/promo-film', () => ({ PromoFilm: () => null }));
vi.mock('@/components/stats/jobs-completed-counter', () => ({ JobsCompletedCounter: () => null }));
vi.mock('@/components/promo/lazy-border-beam', () => ({ LazyBorderBeam: () => null }));
vi.mock('@/components/pricing/currency-toggle', () => ({ CurrencyToggle: () => null }));
vi.mock('@/components/pricing/premium-cta', () => ({ PricingIntervalToggle: () => null }));
vi.mock('@/components/promo/promo-plan-cta', () => ({
  PromoFreeLink: () => null,
  PromoPaidStatus: () => null,
  PromoPlanCta: () => null,
  PromoPrice: () => null,
  UnlessPaid: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import PromoSignupView from './promo-signup';

describe('MM153: /sign-up reviews marquee slot', () => {
  it('sits between What you get and the final band', () => {
    const html = renderToStaticMarkup(<PromoSignupView data={null} reviews={<section data-testid="reviews-slot" />} />);
    const what = html.indexOf('id="promo-what"');
    const slot = html.indexOf('data-testid="reviews-slot"');
    const final = html.indexOf('id="promo-final"');
    expect(what).toBeGreaterThan(-1);
    expect(slot).toBeGreaterThan(what);
    expect(final).toBeGreaterThan(slot);
  });

  it('renders nothing extra without the slot', () => {
    expect(renderToStaticMarkup(<PromoSignupView data={null} />)).not.toContain('reviews-slot');
  });
});
