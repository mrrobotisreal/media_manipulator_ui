'use client';

import * as React from 'react';

import { analytics, EVENTS } from '@/lib/analytics';
import { useAuth } from '@/lib/auth/AuthProvider';
import type { BillingCurrency, BillingInterval, PaidPlan, Tier } from '@/lib/auth/accountApi';
import {
  openPortal,
  pendingCheckoutPlan,
  setPendingCheckout,
  startCheckout,
  takePendingCheckout,
} from '@/lib/billing/checkout';
import { formatPrice } from '@/lib/billing/price';
import { pricingCta, type PricingCtaKind } from '@/lib/billing/pricingCta';
import { useBillingStatus } from '@/lib/billing/useBillingStatus';
import { useCurrency, useCurrencyLockFrom } from '@/lib/billing/useCurrency';
import { useBillingFallback } from '@/lib/billing/useUpgradeAction';
import { useLocalization } from '@/i18n/useLocalization';
import { isIrreversibleActionHidden } from '@/lib/translator/mode';
import { setPricingInterval, usePricingInterval } from './interval-store';

/**
 * One paid plan's CTA routing, shared by /pricing's PlanPricing column and the /sign-up
 * promo page (MM145 decision 12), so both run the SAME sign-up → Checkout continuation:
 *
 *   anonymous → setPendingCheckout + openAuth({intent:'upgrade', source}); after sign-up
 *               the island for that plan takes the marker and opens Checkout
 *   free      → Checkout straight away
 *   paid      → portal / plan change (the caller confirms upgrade/downgrade)
 *
 * The routing table is lib/billing/pricingCta.ts. `ctaPlacement` is the
 * upgrade_cta_clicked placement ('pricing_page' | 'promo_signup'); `placement` is what
 * Checkout, the portal and the fallback report (and the auth modal's source).
 */
export interface UsePlanCtaOptions {
  plan: PaidPlan;
  purchasable: boolean;
  /** Checkout / portal placement and the auth modal source, e.g. `pricing_premium`. */
  placement: string;
  /** upgrade_cta_clicked placement. */
  ctaPlacement: string;
  /** checkout_started placement when it differs from `placement` (promo: 'promo_signup'). */
  checkoutPlacement?: string;
}

export interface PlanCta {
  kind: PricingCtaKind;
  tier: Tier;
  ready: boolean;
  busy: boolean;
  interval: BillingInterval;
  status: ReturnType<typeof useBillingStatus>['data'];
  /**
   * Run the CTA. Returns 'confirm' when the caller must confirm a plan change first
   * (upgrade / downgrade); everything else is handled here.
   */
  run: () => 'confirm' | void;
}

export function usePlanCta({ plan, purchasable, placement, ctaPlacement, checkoutPlacement }: UsePlanCtaOptions): PlanCta {
  const auth = useAuth();
  const fallback = useBillingFallback();
  const { language } = useLocalization(['interface']);
  const interval = usePricingInterval();
  const [busy, setBusy] = React.useState(false);
  const continued = React.useRef(false);

  const tier = auth?.tier ?? 'anonymous';
  const ready = !!auth && !auth.loading;
  const startPlacement = checkoutPlacement ?? placement;
  // Subscribers' plan state (pending downgrade, interval, renewal date) for the change CTAs.
  const statusQuery = useBillingStatus(tier === 'premium' || tier === 'pro');
  const status = statusQuery.data;
  useCurrencyLockFrom(status);
  const subscribed = !status ? undefined : !status.manualGrant && status.plan !== null;

  const checkout = React.useCallback(
    async (chosen: BillingInterval) => {
      setBusy(true);
      try {
        const outcome = await startCheckout(chosen, startPlacement, language?.code, plan);
        await fallback(outcome, startPlacement);
      } finally {
        setBusy(false);
      }
    },
    [fallback, language?.code, startPlacement, plan],
  );

  // Post-sign-in continuation: an anonymous visitor chose a plan and an interval, signed up,
  // and lands here a free account. Only an island for the marker's plan takes it;
  // takePendingCheckout() clears it as it reads and the ref guards StrictMode, so
  // checkout_started cannot double-fire (a page with two islands per plan still runs one).
  React.useEffect(() => {
    if (!ready || !auth?.user || continued.current || pendingCheckoutPlan() !== plan) return;
    continued.current = true;
    const pending = takePendingCheckout();
    if (!pending) return;
    setPricingInterval(pending.interval);
    if (tier === 'free' && purchasable) void checkout(pending.interval);
  }, [ready, auth?.user, tier, purchasable, checkout, plan]);

  let kind = pricingCta({
    plan,
    tier,
    purchasable,
    pendingPlan: status?.pendingPlan,
    hidden: isIrreversibleActionHidden(),
  });
  // A team-granted plan has no subscription to change (the API answers not_subscription).
  if ((kind === 'upgrade' || kind === 'downgrade') && subscribed === false) kind = 'unavailable';

  const run = (): 'confirm' | void => {
    if (!auth) return;
    if (kind === 'portal') {
      setBusy(true);
      void openPortal(placement, language?.code)
        .then((outcome) => fallback(outcome, placement))
        .finally(() => setBusy(false));
      return;
    }
    if (kind === 'downgrade') return 'confirm';
    analytics.track(EVENTS.UPGRADE_CTA_CLICKED, { placement: ctaPlacement, cta_id: placement, from_tier: tier });
    if (kind === 'upgrade') return 'confirm';
    if (kind === 'signup') {
      setPendingCheckout(interval, startPlacement, plan);
      auth.openAuth({ intent: 'upgrade', source: placement });
      return;
    }
    if (kind === 'checkout') void checkout(interval);
  };

  return { kind, tier, ready, busy, interval, status, run };
}

/** A plan's price text in the visitor's currency and the shared interval ("$8/mo"). */
export function usePlanPriceText(
  prices: Partial<Record<BillingCurrency, { monthly?: number; yearly?: number }>>,
  labels: { perMonth: string; perYear: string },
): { text: string; yearly: boolean; currency: BillingCurrency } {
  const { language } = useLocalization(['interface']);
  const interval = usePricingInterval();
  const { currency } = useCurrency();
  const own = prices[currency] ?? prices.usd ?? {};
  const yearly = interval === 'yearly' && typeof own.yearly === 'number';
  const money = (amount: number | undefined) =>
    typeof amount === 'number' ? formatPrice(amount, currency, language?.code) : '';
  const text = yearly
    ? `${money(own.yearly)}${labels.perYear}`
    : typeof own.monthly === 'number'
      ? `${money(own.monthly)}${labels.perMonth}`
      : '';
  return { text, yearly, currency };
}
