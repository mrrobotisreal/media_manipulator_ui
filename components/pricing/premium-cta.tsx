'use client';

import * as React from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { X } from 'lucide-react';

import { Segmented } from '@/components/darkroom/segmented';
import { Button } from '@/components/ui/button';
import { InteractiveHoverButton } from '@/components/magicui/interactive-hover-button';
import { PlanChangeDialog } from '@/components/account/plan-change-dialog';
import { analytics, EVENTS } from '@/lib/analytics';
import { isPaidTier, type BillingCurrency, type BillingInterval, type PaidPlan } from '@/lib/auth/accountApi';
import { readLastInterval } from '@/lib/billing/checkout';
import { formatPrice } from '@/lib/billing/price';
import { useCurrency } from '@/lib/billing/useCurrency';
import { usePlanChange } from '@/lib/billing/usePlanChange';
import { useLocalization } from '@/i18n/useLocalization';
import { cn } from '@/lib/utils';
import { setPricingInterval, usePricingInterval } from './interval-store';
import { usePlanCta } from './use-plan-cta';

/**
 * A paid column's price, CTA and plan state on /pricing (Premium and Pro, MM40): the page's
 * client islands (see pricing-tracker.tsx for why the page is otherwise a server component).
 *
 * All strings arrive as props from the server view so `pages.json` stays out of the client
 * bundle (the plan-change dialog reads the small `billing.planChange` client strings). Prices
 * come from /api/tiers via the same props, never from literals here. The routing table lives
 * in lib/billing/pricingCta.ts; one interval toggle (PricingIntervalToggle) drives both
 * columns through ./interval-store.
 */

export interface PlanPricingLabels {
  /** The interval suffixes ("/mo", "/yr"); the island formats the numeral in the currency. */
  perMonth: string;
  perYear: string;
  /** e.g. "2 months free"; empty when the yearly price is not a discount. */
  yearlyBonus: string;
  blurb: string;
  cancelAnytime: string;
  refund: string;
  taxNote: string;
  /** Buy this plan (anonymous and free). */
  ctaUpgrade: string;
  ctaManage: string;
  ctaOperator: string;
  ctaUnavailable: string;
  ctaBusy: string;
  /** "Your plan" chip on the caller's own column. */
  currentPlan: string;
  /** Pro column for a Premium subscriber. */
  ctaChangeUp: string;
  /** Premium column for a Pro subscriber. */
  ctaChangeDown: string;
  /** Premium column once a downgrade is scheduled; `{{date}}` is filled in here. */
  pendingFrom: string;
}

export const PlanPricing: React.FC<{
  plan: PaidPlan;
  labels: PlanPricingLabels;
  purchasable: boolean;
  /**
   * This plan's served numerals per currency (MM69: identical numerals today). A missing
   * yearly numeral means the column always shows monthly.
   */
  prices: Partial<Record<BillingCurrency, { monthly?: number; yearly?: number }>>;
}> = ({ plan, labels, purchasable, prices }) => {
  const { language, formatDate } = useLocalization(['interface']);
  const { currency } = useCurrency();
  const own = prices[currency] ?? prices.usd ?? {};
  const [confirming, setConfirming] = React.useState(false);
  const planChange = usePlanChange();
  const placement = `pricing_${plan}`;
  const { kind, tier, ready, busy, interval, status, run } = usePlanCta({
    plan,
    purchasable,
    placement,
    ctaPlacement: 'pricing_page',
  });

  const onCta = () => {
    if (run() === 'confirm') setConfirming(true);
  };

  const confirm = () => {
    void planChange.run(kind === 'upgrade' ? 'upgrade' : 'downgrade').then((outcome) => {
      if (outcome) setConfirming(false);
    });
  };

  const yearly = interval === 'yearly' && typeof own.yearly === 'number';
  const subInterval = status?.interval ?? null;
  const dialogPrice = subInterval === 'yearly' ? own.yearly : subInterval === 'monthly' ? own.monthly : undefined;
  const money = (amount: number | undefined) =>
    typeof amount === 'number' ? formatPrice(amount, currency, language?.code) : '';
  const shown = yearly ? `${money(own.yearly)}${labels.perYear}` : typeof own.monthly === 'number' ? `${money(own.monthly)}${labels.perMonth}` : '';

  let cta: React.ReactNode;
  switch (kind) {
    case 'operator':
      cta = <p className="mt-1 text-sm text-data">{labels.ctaOperator}</p>;
      break;
    case 'unavailable':
      // MM52: on a translator deployment Checkout, the portal and plan changes are disabled;
      // the existing "not available" label is the reason (no new copy, design §2.15).
      cta = (
        <Button className="mt-1 w-full" variant="outline" disabled>
          {labels.ctaUnavailable}
        </Button>
      );
      break;
    case 'pending':
      cta = (
        <p className="mt-1 text-sm text-foreground" data-testid="pricing-pending">
          {status?.pendingPlan ? labels.pendingFrom.replace('{{date}}', formatDate(status.pendingPlan.at)) : null}
        </p>
      );
      break;
    default: {
      const label =
        kind === 'portal'
          ? labels.ctaManage
          : kind === 'upgrade'
            ? labels.ctaChangeUp
            : kind === 'downgrade'
              ? labels.ctaChangeDown
              : labels.ctaUpgrade;
      const disabled = !ready || busy || planChange.busy;
      // MM170: the heatmap label; the click itself is already an event (portal_opened, or
      // upgrade_cta_clicked for signup / checkout / upgrade). A downgrade only opens the dialog.
      const via = kind === 'portal' ? 'portal_opened' : kind === 'downgrade' ? undefined : 'upgrade_cta_clicked';
      // MM147: the purchase CTAs (signup / checkout / upgrade) are the /sign-up hover button;
      // portal and downgrade stay outline buttons (they manage, they do not sell).
      cta =
        kind === 'downgrade' || kind === 'portal' ? (
          <Button className="mt-1 w-full" variant="outline" onClick={onCta} disabled={disabled} data-cta={kind} data-track={`pricing.plan:${plan}`} data-track-via={via}>
            {busy ? labels.ctaBusy : label}
          </Button>
        ) : (
          <InteractiveHoverButton tone="primary" className="mt-1 w-full" onClick={onCta} disabled={disabled} data-cta={kind} data-track={`pricing.plan:${plan}`} data-track-via={via}>
            {busy ? labels.ctaBusy : label}
          </InteractiveHoverButton>
        );
    }
  }

  return (
    <div className="flex flex-col gap-2" data-testid={`${plan}-pricing`} data-cta={kind}>
      {isPaidTier(tier) && tier === plan ? (
        <p className="w-fit rounded-full border border-premium/40 px-2 py-0.5 text-xs font-medium text-premium">
          {labels.currentPlan}
        </p>
      ) : null}
      <p className="num text-2xl leading-none text-foreground" data-testid={`${plan}-price`} data-currency={currency}>
        {shown}
      </p>
      {yearly && labels.yearlyBonus ? (
        <p className="text-xs font-medium text-premium">{labels.yearlyBonus}</p>
      ) : null}
      <p className="text-sm leading-relaxed text-muted-foreground">{labels.blurb}</p>
      {tier !== 'operator' ? (
        <ul className={cn('grid gap-0.5 text-xs text-muted-foreground')}>
          <li>{labels.cancelAnytime}</li>
          <li>{labels.refund}</li>
          <li>{labels.taxNote}</li>
        </ul>
      ) : null}
      {cta}
      {kind === 'upgrade' || kind === 'downgrade' ? (
        <PlanChangeDialog
          open={confirming}
          onOpenChange={setConfirming}
          target={kind === 'upgrade' ? 'pro' : 'premium'}
          interval={subInterval}
          price={dialogPrice}
          currency={currency}
          periodEnd={status?.renewsAt}
          busy={planChange.busy}
          onConfirm={confirm}
        />
      ) : null}
    </div>
  );
};

/** The one interval toggle for both paid columns; the USD/EUR toggle sits beside it (MM69). */
export const PricingIntervalToggle: React.FC<{ label: string; monthly: string; yearly: string }> = ({
  label,
  monthly,
  yearly,
}) => {
  const value = usePricingInterval();
  // The last-used interval is restored after mount, not during render, so SSR and the first
  // client render agree.
  React.useEffect(() => {
    setPricingInterval(readLastInterval());
  }, []);
  return (
    <Segmented<BillingInterval>
      name="pricing-interval"
      label={label}
      value={value}
      onValueChange={setPricingInterval}
      options={[
        { value: 'monthly', label: monthly },
        { value: 'yearly', label: yearly },
      ]}
      className="w-full max-w-[240px]"
    />
  );
};

/**
 * `/pricing?checkout=cancelled`: Stripe's cancel URL. Fires `checkout_abandoned` once and
 * shows a dismissible note, then strips the query so a refresh does not re-fire it.
 */
export const CheckoutCancelledNote: React.FC<{ message: string; dismiss: string }> = ({
  message,
  dismiss,
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const [shown, setShown] = React.useState(false);
  const fired = React.useRef(false);

  React.useEffect(() => {
    if (fired.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('checkout') !== 'cancelled') return;
    fired.current = true;
    analytics.track(EVENTS.CHECKOUT_ABANDONED, {});
    setShown(true);
    params.delete('checkout');
    const rest = params.toString();
    router.replace(rest ? `${pathname}?${rest}` : pathname, { scroll: false });
  }, [pathname, router]);

  if (!shown) return null;
  return (
    <div
      role="status"
      className="mb-6 flex items-start justify-between gap-3 rounded-md border border-edge bg-surface-2 px-4 py-3 text-sm text-muted-foreground"
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={() => setShown(false)}
        aria-label={dismiss}
        className="shrink-0 text-muted-foreground hover:text-foreground"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
};

export default PlanPricing;
