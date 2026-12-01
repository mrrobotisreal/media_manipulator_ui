'use client';

import * as React from 'react';
import Link from 'next/link';

import { InteractiveHoverButton } from '@/components/magicui/interactive-hover-button';
import { usePlanCta, usePlanPriceText } from '@/components/pricing/use-plan-cta';
import { analytics, EVENTS } from '@/lib/analytics';
import { useAuth } from '@/lib/auth/AuthProvider';
import { isPaidTier, type BillingCurrency, type PaidPlan } from '@/lib/auth/accountApi';
import { useLocalization } from '@/i18n/useLocalization';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';
import { cn } from '@/lib/utils';
import { promoCampaignProps } from './promo-attribution';

/**
 * The /sign-up plan CTAs (MM145 decision 12). The routing is /pricing's own
 * (components/pricing/use-plan-cta.ts → lib/billing/pricingCta.ts), with the promo
 * placements: auth source `promo_signup_<plan>`, upgrade_cta_clicked and checkout_started
 * placement `promo_signup`.
 *
 *   anonymous → sign up (AuthModal), then straight on to Stripe Checkout
 *   free      → Stripe Checkout now
 *   paid      → no buy button: PromoPaidStatus says which plan they are on instead
 *               (plan changes stay on /pricing and in Billing)
 *
 * Strings arrive as props from the server view (pages.json is server-only); the billing
 * state labels come from the client bundle, as on /pricing.
 */

const PROMO_PLACEMENT = 'promo_signup';

export function PromoPlanCta({
  plan,
  label,
  purchasable,
  tone,
  className,
  testId,
  track,
}: {
  plan: PaidPlan;
  label: string;
  purchasable: boolean;
  tone: 'primary' | 'quiet';
  className?: string;
  testId?: string;
  /** MM170: `data-track` heatmap label; the click is already `promo_plan_selected`. */
  track?: string;
}) {
  const { t } = useLocalization(['interface']);
  const { kind, tier, ready, busy, interval, run } = usePlanCta({
    plan,
    purchasable,
    placement: `${PROMO_PLACEMENT}_${plan}`,
    ctaPlacement: PROMO_PLACEMENT,
    checkoutPlacement: PROMO_PLACEMENT,
  });

  // Paid callers (and operators) see PromoPaidStatus instead: this page sells, it does not
  // change plans (that lives on /pricing and in Billing).
  if (isPaidTier(tier)) return null;

  if (kind === 'unavailable') {
    return (
      <InteractiveHoverButton tone="quiet" disabled className={cn('w-full', className)} data-testid={testId}>
        {t(plan === 'pro' ? 'interface:billing.unavailablePro' : 'interface:billing.unavailable')}
      </InteractiveHoverButton>
    );
  }

  const onClick = () => {
    analytics.track(EVENTS.PROMO_PLAN_SELECTED, { plan, interval, ...promoCampaignProps() });
    run();
  };

  return (
    <InteractiveHoverButton
      tone={tone}
      onClick={onClick}
      disabled={!ready || busy}
      className={cn('w-full', className)}
      data-testid={testId}
      data-cta={kind}
      data-track={track}
      data-track-via={track ? 'promo_plan_selected' : undefined}
    >
      {busy ? t('interface:billing.busy') : label}
    </InteractiveHoverButton>
  );
}

/** "or start free": the account sign-up, for visitors without one. */
export function PromoFreeLink({ label, className, track }: { label: string; className?: string; track?: string }) {
  const auth = useAuth();
  if (!auth || auth.user) return null;
  const onClick = () => {
    analytics.track(EVENTS.PROMO_PLAN_SELECTED, { plan: 'free', ...promoCampaignProps() });
    analytics.track(EVENTS.UPGRADE_CTA_CLICKED, {
      placement: PROMO_PLACEMENT,
      cta_id: `${PROMO_PLACEMENT}_free`,
      from_tier: auth.tier,
    });
    auth.openAuth({ intent: 'signup', source: `${PROMO_PLACEMENT}_free` });
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={auth.loading}
      className={cn(
        'inline-flex min-h-11 items-center text-sm text-muted-foreground underline decoration-edge-strong underline-offset-4 transition-colors duration-[var(--dur-fast)] hover:text-foreground hover:decoration-primary disabled:opacity-60',
        className,
      )}
      data-testid="promo-cta-free"
      data-track={track}
      data-track-via={track ? 'promo_plan_selected' : undefined}
    >
      {label}
    </button>
  );
}

/** A paid plan's live price in the visitor's currency and the shared interval. */
export function PromoPrice({
  prices,
  className,
}: {
  prices: Partial<Record<BillingCurrency, { monthly?: number; yearly?: number }>>;
  className?: string;
}) {
  const { t } = useLocalization(['interface']);
  const { text } = usePlanPriceText(prices, {
    perMonth: t('interface:billing.perMonth'),
    perYear: t('interface:billing.perYear'),
  });
  return <span className={cn('num', className)}>{text}</span>;
}

/**
 * For a signed-in Premium/Pro (or operator) visitor: no sales pitch, just where they stand
 * and the way into the editor.
 */
export function PromoPaidStatus({
  labels,
  className,
}: {
  labels: { youAreOn: string; openDarkroom: string; manage: string; planNames: Record<string, string> };
  className?: string;
}) {
  const auth = useAuth();
  const localized = useLocalizedHref();
  if (!auth || !isPaidTier(auth.tier)) return null;
  const plan = labels.planNames[auth.tier] ?? auth.tier;
  return (
    <div className={cn('flex flex-col gap-3', className)} data-testid="promo-paid-status">
      <p className="text-base font-medium text-foreground">{labels.youAreOn.replace('{{plan}}', plan)}</p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Link
          href={localized('/tools/content-studio')}
          data-track="signup.paid:open-darkroom"
          className="inline-flex h-11 items-center rounded-md border border-primary bg-primary px-6 text-sm font-semibold text-primary-foreground transition-shadow duration-[var(--dur-base)] ease-[var(--ease-instrument)] hover:shadow-[var(--glow-primary)]"
        >
          {labels.openDarkroom}
        </Link>
        <Link
          href={localized('/account?tab=billing')}
          data-track="signup.paid:manage"
          className="text-sm text-muted-foreground underline decoration-edge-strong underline-offset-4 hover:text-foreground"
        >
          {labels.manage}
        </Link>
      </div>
    </div>
  );
}

/** True when the visitor is signed in on a paid tier (hides the buy CTAs' container). */
export function useIsPaid(): boolean {
  const auth = useAuth();
  return !!auth && isPaidTier(auth.tier);
}

/** Renders its children only for visitors who can still buy (anonymous / free). */
export function UnlessPaid({ children }: { children: React.ReactNode }) {
  return useIsPaid() ? null : <>{children}</>;
}
