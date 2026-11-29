import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  auth: null as unknown,
  startCheckout: vi.fn(async () => ({ ok: true })),
  track: vi.fn(),
}));

vi.mock('@/i18n/useLocalization', async () => {
  const m = await import('@/lib/billing/test-utils');
  return { useLocalization: () => m.fakeLocalization() };
});
vi.mock('@/i18n/useLocalizedHref', () => ({ useLocalizedHref: () => (p: string) => p }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => h.auth }));
vi.mock('@/lib/analytics', () => ({
  analytics: { track: h.track },
  EVENTS: {
    UPGRADE_CTA_CLICKED: 'upgrade_cta_clicked',
    PROMO_PLAN_SELECTED: 'promo_plan_selected',
  },
}));
vi.mock('@/lib/billing/useUpgradeAction', () => ({ useBillingFallback: () => async () => undefined }));
vi.mock('@/lib/billing/useBillingStatus', () => ({ useBillingStatus: () => ({ data: undefined }) }));
vi.mock('@/lib/auth/accountApi', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth/accountApi')>()),
  fetchTiers: vi.fn(() => new Promise(() => {})),
}));
vi.mock('@/lib/billing/checkout', async (orig) => ({
  ...(await orig<typeof import('@/lib/billing/checkout')>()),
  startCheckout: h.startCheckout,
}));

import { PromoFreeLink, PromoPaidStatus, PromoPlanCta } from './promo-plan-cta';
import { takePendingCheckout } from '@/lib/billing/checkout';
import { resetPricingIntervalForTests } from '@/components/pricing/interval-store';

function authAs(tier: string) {
  h.auth = { tier, loading: false, user: tier === 'anonymous' ? null : { uid: 'u1' }, openAuth: vi.fn() };
  return h.auth as { openAuth: ReturnType<typeof vi.fn> };
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  window.history.pushState(null, '', '/sign-up?m=hoodie');
  resetPricingIntervalForTests();
});
afterEach(() => {
  cleanup();
  h.track.mockClear();
  h.startCheckout.mockClear();
});

describe('PromoPlanCta (MM145 decision 12)', () => {
  it('anonymous Premium → promo_plan_selected, upgrade_cta_clicked (promo_signup), auth modal, pending checkout', () => {
    const auth = authAs('anonymous');
    render(<PromoPlanCta plan="premium" label="Get Premium" purchasable tone="primary" testId="cta" />);
    fireEvent.click(screen.getByTestId('cta'));
    expect(h.track).toHaveBeenCalledWith('promo_plan_selected', {
      plan: 'premium',
      interval: 'monthly',
      campaign: 'merch',
      item: 'hoodie',
    });
    expect(h.track).toHaveBeenCalledWith('upgrade_cta_clicked', {
      placement: 'promo_signup',
      cta_id: 'promo_signup_premium',
      from_tier: 'anonymous',
    });
    expect(auth.openAuth).toHaveBeenCalledWith({ intent: 'upgrade', source: 'promo_signup_premium' });
    expect(takePendingCheckout()).toMatchObject({ plan: 'premium', placement: 'promo_signup' });
  });

  it('a signed-in free user goes straight to Checkout with placement promo_signup', async () => {
    authAs('free');
    render(<PromoPlanCta plan="pro" label="Go Pro" purchasable tone="quiet" testId="cta" />);
    fireEvent.click(screen.getByTestId('cta'));
    await waitFor(() => expect(h.startCheckout).toHaveBeenCalled());
    expect(h.startCheckout).toHaveBeenCalledWith('monthly', 'promo_signup', 'en-US', 'pro');
  });

  it('renders nothing for a paid user, who gets the status block instead', () => {
    authAs('premium');
    const { container } = render(<PromoPlanCta plan="premium" label="Get Premium" purchasable tone="primary" />);
    expect(container.innerHTML).toBe('');
    render(
      <PromoPaidStatus
        labels={{ youAreOn: 'You’re on {{plan}}.', openDarkroom: 'Open Darkroom', manage: 'Manage', planNames: { premium: 'Premium' } }}
      />,
    );
    expect(screen.getByText('You’re on Premium.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open Darkroom' }).getAttribute('href')).toBe('/tools/content-studio');
  });

  it('"or start free" opens the sign-up with source promo_signup_free', () => {
    const auth = authAs('anonymous');
    render(<PromoFreeLink label="or start free" />);
    fireEvent.click(screen.getByTestId('promo-cta-free'));
    expect(h.track).toHaveBeenCalledWith('promo_plan_selected', { plan: 'free', campaign: 'merch', item: 'hoodie' });
    expect(auth.openAuth).toHaveBeenCalledWith({ intent: 'signup', source: 'promo_signup_free' });
  });

  it('"or start free" is hidden once signed in', () => {
    authAs('free');
    const { container } = render(<PromoFreeLink label="or start free" />);
    expect(container.innerHTML).toBe('');
  });
});
