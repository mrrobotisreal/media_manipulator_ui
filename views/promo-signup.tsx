// /sign-up: the merch QR and campaign landing page (MM145 decisions 1, 9-12, 15).
//
// A React Server Component, ISR like /pricing: every limit comes from GET /api/tiers at
// build/revalidate time (via the same ROWS renderers /pricing uses) and every price from
// lib/billing/price.ts, so nothing here is a literal number. The client islands are the
// film (poster + lazy dialog), the plan CTAs (/pricing's own sign-up → Checkout routing,
// placement `promo_signup`), the toggles, the live counter and the page tracker.
//
// English only until MM146 translates it; strings live in interface/pages.json
// `promoSignup` (English in all 18 locales for the parity test).
//
// No ads (ads mount only inside tool landing pages: components/tools/tool-landing-page.tsx),
// noindex/follow, not in the sitemap.

import type { ReactNode } from 'react';
import Link from 'next/link';

import { Panel } from '@/components/darkroom/panel';
import { AnimatedShinyText } from '@/components/magicui/animated-shiny-text';
import { CurrencyToggle } from '@/components/pricing/currency-toggle';
import { PricingIntervalToggle } from '@/components/pricing/premium-cta';
import { LazyBorderBeam } from '@/components/promo/lazy-border-beam';
import { PromoFilm } from '@/components/promo/promo-film';
import {
  PromoFreeLink,
  PromoPaidStatus,
  PromoPlanCta,
  PromoPrice,
  UnlessPaid,
} from '@/components/promo/promo-plan-cta';
import { PromoCelebration, PromoTracker } from '@/components/promo/promo-tracker';
import { JobsCompletedCounter } from '@/components/stats/jobs-completed-counter';
import type { PaidPlan, TierDescriptor, TiersResponse } from '@/lib/auth/accountApi';
import { planPrices } from '@/lib/billing/price';
import { getServerT } from '@/lib/i18n/server';
import { PHOTO_BRAND } from '@/lib/photo/brand';
import { MEDI_BRAND } from '@/lib/assistant/brand';
import { cn } from '@/lib/utils';
import { NUMERIC_ROWS, ROWS, planPricesByCurrency, type TierKey } from './pricing';

type T = ReturnType<typeof getServerT>;

const LOCALE = 'en-US';
const K = 'interface:promoSignup';

/**
 * The most persuasive lines of the /pricing matrix, in reading order: volume, AI, size,
 * length, resolution, editor exports, GPU priority, ads. Each renders through /pricing's
 * own ROWS renderer, so a retuned limit shows up here without an edit.
 */
const PROMO_ROW_KEYS = [
  'opsPerDay',
  'aiOpsPerDay',
  'maxFileBytes',
  'maxVideoSeconds',
  'maxOutputHeight',
  'exportsPerDay',
  'priorityGpu',
  'adsRemoved',
] as const;

const WHAT_KEYS = ['darkroom', 'aperture', 'motion', 'tools', 'gpu'] as const;

const LINK =
  'text-primary underline decoration-primary/40 underline-offset-4 transition-colors hover:decoration-primary';

function promoRows(columns: TierDescriptor[]) {
  return PROMO_ROW_KEYS.map((key) => ROWS.find((row) => row.key === key)).filter(
    (row): row is (typeof ROWS)[number] =>
      Boolean(row) && (!row!.served || columns.every((c) => row!.served!(c.limits))),
  );
}

function LimitList({
  rows,
  column,
  t,
  tone = 'default',
}: {
  rows: ReturnType<typeof promoRows>;
  column: TierDescriptor;
  t: T;
  tone?: 'default' | 'quiet';
}) {
  return (
    <dl className="grid gap-0">
      {rows.map((row) => (
        <div
          key={row.key}
          className="flex items-baseline justify-between gap-4 border-b border-edge py-2.5 last:border-0"
          data-row={row.key}
        >
          <dt className="text-sm text-muted-foreground">
            {t(`interface:pricing.rows.${row.key}`, { values: { brand: PHOTO_BRAND, medi: MEDI_BRAND } })}
          </dt>
          <dd
            className={cn(
              'text-end text-sm',
              tone === 'quiet' ? 'text-muted-foreground' : 'text-foreground',
              NUMERIC_ROWS.has(row.key) && 'num',
            )}
          >
            {row.render(column.limits, t, column.tier as TierKey)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function HeroActions({ t, data, area }: { t: T; data: TiersResponse | null; area: 'hero' | 'final' }) {
  // Unknown purchasability (API unreachable at build) does not hide the button: the
  // Checkout request answers authoritatively and the shared fallback explains a refusal.
  const premiumPurchasable = data ? data.premiumPurchasable : true;
  const proPurchasable = data ? data.proPurchasable === true : true;
  return (
    <>
      <UnlessPaid>
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
            <PromoPlanCta
              plan="premium"
              label={t(`${K}.ctaPremium`)}
              purchasable={premiumPurchasable}
              tone="primary"
              className="sm:w-auto sm:min-w-44"
              testId="promo-hero-premium"
              track={`signup.${area}:premium`}
            />
            <PromoPlanCta
              plan="pro"
              label={t(`${K}.ctaPro`)}
              purchasable={proPurchasable}
              tone="quiet"
              className="sm:w-auto sm:min-w-36"
              testId="promo-hero-pro"
              track={`signup.${area}:pro`}
            />
          </div>
          <PromoFreeLink label={t(`${K}.ctaFree`)} className="w-fit" track={`signup.${area}:free`} />
        </div>
      </UnlessPaid>
      <PromoPaidStatus
        labels={{
          youAreOn: t(`${K}.youAreOn`),
          openDarkroom: t(`${K}.openDarkroom`),
          manage: t(`${K}.manage`),
          planNames: {
            premium: t('interface:pricing.tier.premium'),
            pro: t('interface:pricing.tier.pro'),
            operator: t('interface:pricing.tier.operator'),
          },
        }}
      />
    </>
  );
}

function PaidPlanColumn({
  plan,
  column,
  data,
  rows,
  t,
  lead,
}: {
  plan: PaidPlan;
  column: TierDescriptor;
  data: TiersResponse;
  rows: ReturnType<typeof promoRows>;
  t: T;
  lead: boolean;
}) {
  const purchasable = plan === 'pro' ? data.proPurchasable === true : data.premiumPurchasable;
  return (
    <Panel
      as="article"
      className={cn('relative flex flex-col gap-5', lead ? 'overflow-hidden border-premium/50' : 'border-edge')}
      data-testid={`promo-plan-${plan}`}
      data-section={`signup-plan-${plan}`}
    >
      {lead ? <LazyBorderBeam size={90} duration={10} /> : null}
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className={cn('text-lg font-semibold tracking-[-0.02em]', lead ? 'text-premium' : 'text-foreground')}>
            {t(`interface:pricing.tier.${plan}`)}
          </h3>
          {lead ? (
            <span className="rounded-xs border border-premium/40 px-2 py-0.5 text-xs font-medium text-premium">
              {t(`${K}.recommended`)}
            </span>
          ) : null}
        </div>
        <PromoPrice prices={planPricesByCurrency(data, plan)} className="text-3xl leading-none text-foreground" />
        <p className="text-sm leading-relaxed text-muted-foreground">{t(`interface:pricing.tierBlurb.${plan}`)}</p>
      </header>
      <LimitList rows={rows} column={column} t={t} />
      <div className="mt-auto flex flex-col gap-2 pt-1">
        <UnlessPaid>
          <PromoPlanCta
            plan={plan}
            label={t(plan === 'pro' ? `${K}.ctaPro` : `${K}.ctaPremium`)}
            purchasable={purchasable}
            tone={lead ? 'primary' : 'quiet'}
            testId={`promo-plan-cta-${plan}`}
            track={`signup.plan:${plan}`}
          />
        </UnlessPaid>
        <p className="text-xs text-muted-foreground">
          {t('interface:billing.cancelAnytime')} · {t('interface:billing.taxNote')}
        </p>
      </div>
    </Panel>
  );
}

function Plans({ t, data }: { t: T; data: TiersResponse }) {
  const byTier = new Map(data.tiers.map((entry) => [entry.tier, entry]));
  const premium = byTier.get('premium');
  const pro = byTier.get('pro');
  const free = byTier.get('free');
  // No anonymous tier on this page (decision 11): it is not part of the offer.
  const columns = [premium, pro, free].filter((c): c is TierDescriptor => Boolean(c));
  const rows = promoRows(columns);
  const hasYearly = (['premium', 'pro'] as const).some(
    (plan) => byTier.has(plan) && typeof planPrices(data, plan).yearly === 'number',
  );

  return (
    <section aria-labelledby="promo-plans" className="border-t border-edge py-12 sm:py-16" data-testid="promo-plans" data-section="signup-plans">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-xl">
          <h2 id="promo-plans" className="text-2xl font-semibold tracking-[-0.03em] text-foreground sm:text-3xl">
            {t(`${K}.plansTitle`)}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(`${K}.plansIntro`)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {hasYearly ? (
            <PricingIntervalToggle
              label={t('interface:billing.intervalLabel')}
              monthly={t('interface:billing.monthly')}
              yearly={t('interface:billing.yearly')}
            />
          ) : null}
          <CurrencyToggle placement="promo_signup" />
        </div>
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-[1.12fr_1fr_0.88fr] lg:items-stretch">
        {premium ? <PaidPlanColumn plan="premium" column={premium} data={data} rows={rows} t={t} lead /> : null}
        {pro ? <PaidPlanColumn plan="pro" column={pro} data={data} rows={rows} t={t} lead={false} /> : null}
        {free ? (
          // Free is visually quiet: no fill, no button, a hairline and a text link.
          <article
            className="flex flex-col gap-5 border-t border-edge px-1 pt-6 lg:border-t-0 lg:border-s lg:ps-6 lg:pt-6"
            data-testid="promo-plan-free"
            data-section="signup-plan-free"
          >
            <header className="flex flex-col gap-3">
              <h3 className="text-lg font-semibold tracking-[-0.02em] text-foreground">{t(`${K}.freeName`)}</h3>
              <p className="num text-3xl leading-none text-muted-foreground">{t(`${K}.freePrice`)}</p>
              <p className="text-sm leading-relaxed text-muted-foreground">{t(`${K}.freeLead`)}</p>
            </header>
            <LimitList rows={rows} column={free} t={t} tone="quiet" />
            <div className="mt-auto">
              <PromoFreeLink label={t(`${K}.ctaFree`)} track="signup.plan:free" />
            </div>
          </article>
        ) : null}
      </div>

      <p className="mt-8 text-sm">
        <Link href="/pricing" className={LINK} data-testid="promo-compare-all" data-track="signup.plans:compare-all">
          {t(`${K}.compareAll`)} <span aria-hidden="true">→</span>
        </Link>
      </p>
    </section>
  );
}

function WhatYouGet({ t }: { t: T }) {
  return (
    <section aria-labelledby="promo-what" className="border-t border-edge py-12 sm:py-16" data-section="signup-what-you-get">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-14">
        <div className="flex flex-col gap-6">
          <h2 id="promo-what" className="text-2xl font-semibold tracking-[-0.03em] text-foreground sm:text-3xl">
            {t(`${K}.whatTitle`)}
          </h2>
          {/* A real screen from the product, not an illustration: Aperture mid-edit. */}
          <figure className="overflow-hidden rounded-lg border border-edge-strong">
            <img
              src="/tutorials/aperture-editor.webp"
              alt={t(`${K}.apertureShotAlt`)}
              width={1600}
              height={911}
              loading="lazy"
              decoding="async"
              className="block h-auto w-full"
            />
          </figure>
        </div>
        {/* A spec sheet, not a card grid: one hairline-ruled list of what is actually there. */}
        <dl className="grid content-start">
          {WHAT_KEYS.map((key) => (
            <div
              key={key}
              className="grid gap-1.5 border-b border-edge py-5 first:pt-0 last:border-0 sm:grid-cols-[9rem_1fr] sm:gap-6"
            >
              <dt className={cn('text-base font-semibold', key === 'gpu' ? 'text-data' : 'text-foreground')}>
                {t(`${K}.what.${key}.name`)}
              </dt>
              <dd className="max-w-[60ch] text-sm leading-relaxed text-muted-foreground">
                {t(`${K}.what.${key}.body`)}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function FinalBand({ t, data }: { t: T; data: TiersResponse | null }) {
  return (
    <section aria-labelledby="promo-final" className="pb-16 sm:pb-24" data-section="signup-final-band">
      <Panel className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
        <div className="max-w-lg">
          <h2 id="promo-final" className="text-2xl font-semibold tracking-[-0.03em] text-foreground">
            {t(`${K}.finalTitle`)}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(`${K}.finalBody`)}</p>
        </div>
        <div className="md:min-w-[22rem]">
          <HeroActions t={t} data={data} area="final" />
        </div>
      </Panel>
    </section>
  );
}

/**
 * `reviews` is the MM153 reviews marquee, rendered by the page (a server component that
 * fetches the featured reviews); it renders nothing below 8 of them.
 */
export function PromoSignupView({ data, reviews }: { data: TiersResponse | null; reviews?: ReactNode }) {
  const t = getServerT('interface', LOCALE);
  return (
    // mm-motion-always: every animation on this page runs even with "Reduce motion" on
    // (Mitch, 2026-11-28); see app/globals.css.
    <div className="mm-motion-always container mx-auto max-w-[1100px] px-4">
      <PromoTracker />

      <section aria-labelledby="promo-headline" className="pt-8 pb-10 sm:pt-14 sm:pb-12" data-section="signup-hero">
        <PromoCelebration
          labels={{
            welcomeTitle: t(`${K}.welcomeTitle`),
            welcomeBody: t(`${K}.welcomeBody`),
            successTitle: t(`${K}.checkoutSuccessTitle`),
            successBody: t(`${K}.checkoutSuccessBody`),
            dismiss: t(`${K}.dismiss`),
          }}
        />
        {/* Phone: copy, film, actions in one column (the film sits above the buttons so
            the first screen holds all of it). Desktop: copy and actions left, film right. */}
        <div className="grid gap-6 lg:grid-cols-[1fr_1.08fr] lg:gap-x-12 lg:gap-y-8">
          <div className="flex flex-col gap-4 lg:col-start-1 lg:row-start-1 lg:self-end">
            <AnimatedShinyText className="text-xs font-medium uppercase tracking-[0.12em]">
              {t(`${K}.kicker`)}
            </AnimatedShinyText>
            <h1
              id="promo-headline"
              className="text-[2rem] font-semibold leading-[1.08] tracking-[-0.035em] text-balance text-foreground sm:text-5xl lg:text-[3.4rem]"
            >
              {t(`${K}.headline`)}
            </h1>
            <p className="max-w-[46ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
              {t(`${K}.offer`)}
            </p>
          </div>
          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center" data-section="signup-film">
            <PromoFilm
              labels={{
                alt: t(`${K}.filmAlt`),
                watch: t(`${K}.watchFilm`),
                length: t(`${K}.filmLength`),
                title: t(`${K}.filmTitle`),
                close: t(`${K}.closeFilm`),
              }}
            />
          </div>
          <div className="flex flex-col gap-5 lg:col-start-1 lg:row-start-2 lg:self-start">
            <HeroActions t={t} data={data} area="hero" />
            <JobsCompletedCounter variant="hero" />
          </div>
        </div>
      </section>

      {data ? (
        <Plans t={t} data={data} />
      ) : (
        <p className="border-t border-edge py-10 text-sm">
          <Link href="/pricing" className={LINK} data-track="signup.plans:compare-all">
            {t(`${K}.compareAll`)} <span aria-hidden="true">→</span>
          </Link>
        </p>
      )}
      <WhatYouGet t={t} />
      {reviews ? <div data-section="signup-reviews">{reviews}</div> : null}
      <FinalBand t={t} data={data} />
    </div>
  );
}

export default PromoSignupView;
