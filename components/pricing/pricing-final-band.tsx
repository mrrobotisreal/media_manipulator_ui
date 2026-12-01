'use client';

import * as React from 'react';

import { InteractiveHoverButton } from '@/components/magicui/interactive-hover-button';
import { usePlanCta } from './use-plan-cta';

export interface PricingFinalBandLabels {
  /** The Premium blurb as the band's headline (already translated; no new claim). */
  title: string;
  /** "Cancel any time · 14-day refund on your first payment · No tax is added on top". */
  terms: string;
  premium: string;
  pro: string;
  busy: string;
}

/**
 * MM147: the closing band under the FAQ, /sign-up's final band for /pricing. Only for visitors
 * who can still buy (anonymous: sign up, then Checkout; free: Checkout now), through the same
 * usePlanCta routing as the columns. Its placements are `pricing_final_<plan>`, so
 * upgrade_cta_clicked's cta_id and the auth modal source tell a band click from a column click
 * (the ctaPlacement stays `pricing_page`, checkout_started keeps `pricing_<plan>`). The
 * post-sign-up continuation is placement-agnostic: whichever island of the plan mounts first
 * takes the marker, once. Paid callers, operators and translator deployments
 * get nothing here: their plan changes live in the columns, which own the confirm dialog.
 * Renders until the auth state says otherwise, like /sign-up's UnlessPaid, so the prerendered
 * page carries it.
 */
export const PricingFinalBand: React.FC<{
  labels: PricingFinalBandLabels;
  premiumPurchasable: boolean;
  proPurchasable: boolean;
  hasPro: boolean;
}> = ({ labels, premiumPurchasable, proPurchasable, hasPro }) => {
  // checkout_started keeps the column's placement (pricing_<plan>) so the paid funnel by
  // placement reads the same; the click and the auth source say "final band".
  const premium = usePlanCta({
    plan: 'premium',
    purchasable: premiumPurchasable,
    placement: 'pricing_final_premium',
    ctaPlacement: 'pricing_page',
    checkoutPlacement: 'pricing_premium',
  });
  const pro = usePlanCta({
    plan: 'pro',
    purchasable: proPurchasable,
    placement: 'pricing_final_pro',
    ctaPlacement: 'pricing_page',
    checkoutPlacement: 'pricing_pro',
  });
  const sells = (kind: string) => kind === 'signup' || kind === 'checkout';
  const ctas = [
    { plan: 'premium' as const, cta: premium, label: labels.premium, tone: 'primary' as const },
    ...(hasPro ? [{ plan: 'pro' as const, cta: pro, label: labels.pro, tone: 'quiet' as const }] : []),
  ].filter((c) => sells(c.cta.kind));
  if (!ctas.length) return null;

  return (
    <section aria-labelledby="pricing-final" className="mt-14" data-testid="pricing-final-band" data-section="pricing-final-band">
      <div className="relative flex flex-col gap-6 overflow-hidden rounded-lg border border-premium/45 bg-surface-raised p-4 shadow-[var(--shadow-raised)] sm:p-6 md:flex-row md:items-center md:justify-between lg:p-8">
        <div className="max-w-xl">
          <h2
            id="pricing-final"
            className="text-xl font-semibold leading-snug tracking-[-0.02em] text-balance text-foreground sm:text-2xl"
          >
            {labels.title}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{labels.terms}</p>
        </div>
        <div className="grid gap-3 sm:flex sm:flex-wrap md:shrink-0 md:justify-end">
          {ctas.map(({ plan, cta, label, tone }) => (
            <InteractiveHoverButton
              key={plan}
              tone={tone}
              onClick={() => void cta.run()}
              disabled={!cta.ready || cta.busy}
              className="w-full sm:w-auto sm:min-w-44"
              data-cta={cta.kind}
              data-testid={`pricing-final-${plan}`}
              data-track={`pricing.final:${plan}`}
              data-track-via="upgrade_cta_clicked"
            >
              {cta.busy ? labels.busy : label}
            </InteractiveHoverButton>
          ))}
        </div>
      </div>
    </section>
  );
};

export default PricingFinalBand;
