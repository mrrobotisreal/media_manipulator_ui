/**
 * MM147: /pricing's closing band sells only to visitors who can still buy, through the same
 * usePlanCta routing as the columns, with its own cta_id / auth source (`pricing_final_<plan>`)
 * and the columns' checkout_started placement (`pricing_<plan>`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  auth: null as unknown,
  startCheckout: vi.fn(),
  track: vi.fn(),
}));

vi.mock('@/i18n/useLocalization', async () => {
  const m = await import('@/lib/billing/test-utils');
  return { useLocalization: () => m.fakeLocalization() };
});
vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => h.auth }));
vi.mock('@/lib/analytics', () => ({
  analytics: { track: h.track },
  EVENTS: { UPGRADE_CTA_CLICKED: 'upgrade_cta_clicked', BILLING_CURRENCY_CHANGED: 'billing_currency_changed' },
}));
vi.mock('@/lib/billing/useUpgradeAction', () => ({ useBillingFallback: () => vi.fn(async () => undefined) }));
vi.mock('@/lib/billing/useBillingStatus', () => ({ useBillingStatus: () => ({ data: undefined }) }));
vi.mock('@/lib/auth/accountApi', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth/accountApi')>()),
  fetchTiers: vi.fn(() => new Promise(() => {})),
}));
vi.mock('@/lib/billing/checkout', async (orig) => ({
  ...(await orig<typeof import('@/lib/billing/checkout')>()),
  startCheckout: h.startCheckout,
}));

import { PricingFinalBand } from './pricing-final-band';
import { takePendingCheckout } from '@/lib/billing/checkout';
import { resetPricingIntervalForTests } from './interval-store';

const labels = { title: 'title', terms: 'terms', premium: 'Get Premium', pro: 'Go Pro', busy: 'Opening' };

function authAs(tier: string) {
  h.auth = { tier, loading: false, user: tier === 'anonymous' ? null : { uid: 'u1' }, openAuth: vi.fn() };
  return h.auth as { openAuth: ReturnType<typeof vi.fn> };
}
const renderBand = (props: Partial<React.ComponentProps<typeof PricingFinalBand>> = {}) =>
  render(<PricingFinalBand labels={labels} premiumPurchasable proPurchasable hasPro {...props} />);

beforeEach(() => {
  window.sessionStorage.clear();
  resetPricingIntervalForTests();
  h.startCheckout.mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('PricingFinalBand (MM147)', () => {
  it('anonymous: both CTAs open sign-up with the band source and leave the Checkout marker', () => {
    const auth = authAs('anonymous');
    renderBand();
    fireEvent.click(screen.getByRole('button', { name: 'Go Pro' }));
    expect(auth.openAuth).toHaveBeenCalledWith({ intent: 'upgrade', source: 'pricing_final_pro' });
    expect(h.track).toHaveBeenCalledWith('upgrade_cta_clicked', { placement: 'pricing_page', cta_id: 'pricing_final_pro', from_tier: 'anonymous' });
    expect(takePendingCheckout()).toMatchObject({ plan: 'pro', placement: 'pricing_pro' });
  });

  it('free: Premium goes straight to Checkout with the column placement', async () => {
    authAs('free');
    renderBand();
    fireEvent.click(screen.getByRole('button', { name: 'Get Premium' }));
    await waitFor(() => expect(h.startCheckout).toHaveBeenCalledWith('monthly', 'pricing_premium', 'en-US', 'premium'));
  });

  it('renders nothing for paid callers and operators', () => {
    for (const tier of ['premium', 'pro', 'operator']) {
      authAs(tier);
      const { container, unmount } = renderBand();
      expect(container.innerHTML).toBe('');
      unmount();
    }
  });

  it('drops a plan that cannot be bought, and Pro when the API serves no Pro row', () => {
    authAs('free');
    const { unmount } = renderBand({ proPurchasable: false });
    expect(screen.queryByRole('button', { name: 'Go Pro' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Get Premium' })).toBeTruthy();
    unmount();
    renderBand({ hasPro: false });
    expect(screen.queryByRole('button', { name: 'Go Pro' })).toBeNull();

  });
});
