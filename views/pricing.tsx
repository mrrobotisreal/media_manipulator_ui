// The pricing comparison. A React Server Component: every number is fetched at
// build/revalidate time from GET /api/tiers and lands in the prerendered HTML,
// so a crawler reads the real matrix and the browser downloads no extra JS for
// this page at all.
//
// Nothing here is a literal. internal/tiers/tiers.go, fed by TIER_* config, is
// the single source of truth; a table of hard-coded numbers would be a second
// one that silently disagrees the first time a limit is retuned.

import { CODEC_NAMES, STATIC_STUDIO_OUTPUTS } from '@/lib/studio/studioOutputs';
import Link from 'next/link';

import { getServerT } from '@/lib/i18n/server';
import { localizeHref } from '@/i18n/locales';
import { Panel } from '@/components/darkroom/panel';
import { AnimatedShinyText } from '@/components/magicui/animated-shiny-text';
import { LazyBorderBeam } from '@/components/promo/lazy-border-beam';
import { JobsCompletedCounter } from '@/components/stats/jobs-completed-counter';
import { PricingFinalBand } from '@/components/pricing/pricing-final-band';
import { PricingTracker, PricingUpgradeLink } from '@/components/pricing/pricing-tracker';
import {
  CheckoutCancelledNote,
  PlanPricing,
  PricingIntervalToggle,
  type PlanPricingLabels,
} from '@/components/pricing/premium-cta';
import { CurrencyToggle } from '@/components/pricing/currency-toggle';
import type { BillingCurrency, PaidPlan, TierDescriptor, TierLimits, TiersResponse } from '@/lib/auth/accountApi';
import { formatBytes, formatDuration } from '@/lib/auth/formatLimits';
import { planPrices, yearlyMonthsFree } from '@/lib/billing/price';
import { cn } from '@/lib/utils';
import { PHOTO_BRAND } from '@/lib/photo/brand';
import { MEDI_BRAND } from '@/lib/assistant/brand';

type T = ReturnType<typeof getServerT>;

/** Ordered so the table reads left-to-right as increasing capability. */
const TIER_ORDER = ['anonymous', 'free', 'premium', 'pro'] as const;
export type TierKey = (typeof TIER_ORDER)[number];

/**
 * The panels above the table (MM40: Free · Premium · Pro). The anonymous tier is the first
 * column of the comparison table and a slim strip above the panels, not a fourth panel.
 */
const PANEL_ORDER = ['free', 'premium', 'pro'] as const;

const isPaid = (tier: TierKey): tier is PaidPlan => tier === 'premium' || tier === 'pro';

export interface Row {
  key: string;
  render: (limits: TierLimits, t: T, tier: TierKey) => React.ReactNode;
  /** Present only when every served tier carries the field (older APIs omit Motion). */
  served?: (limits: TierLimits) => boolean;
  /** MM209: present only while this switch from GET /api/features is on. */
  feature?: 'connector';
}

/** The switches from GET /api/features that add rows (all off when the API did not answer). */
export interface PricingFeatures {
  connector: boolean;
}

const count = (n: number, t: T) => (n < 0 ? t('interface:pricing.values.unlimited') : `${n}`);

/**
 * "MP4 (H.264, H.265), MOV (…), WebM (VP9), MKV (…), MP3, WAV, Opus · Opus, Vorbis audio ·
 * Embedded captions · Advanced settings" from a tier's tokens. MM119: audio codecs beyond
 * the universal AAC/PCM/MP3 and the embedded captions token get their own segment. MM120: the
 * lossless codecs (FLAC, 24-bit PCM) get a "Lossless …" segment of their own (Pro column).
 */
export function studioFormatsSummary(
  formats: readonly string[],
  advanced: boolean,
  advancedLabel: string,
  labels: { audio?: (codecs: string) => string; embedded?: string; lossless?: (codecs: string) => string } = {},
): string {
  const have = new Set(formats);
  const name = (key: string) => (key === 'webm' ? 'WebM' : key === 'opus' ? 'Opus' : key.toUpperCase());
  const parts = STATIC_STUDIO_OUTPUTS.containers
    .filter((c) => have.has(c.key))
    .map((c) => {
      if (c.audioOnly) return name(c.key);
      const codecs = c.videoCodecs.filter((v) => have.has(v)).map((v) => CODEC_NAMES[v] ?? v);
      return codecs.length ? `${name(c.key)} (${codecs.join(', ')})` : name(c.key);
    });
  const segments = [parts.join(', ')];
  const lossless = ['flac', 'pcm_s24le'];
  const extraAudio = STATIC_STUDIO_OUTPUTS.codecs
    .filter((c) => c.kind === 'audio' && !['aac', 'pcm_s16le', 'mp3', ...lossless].includes(c.key) && have.has(c.key))
    .map((c) => CODEC_NAMES[c.key] ?? c.key);
  // ("opus" is one token: the .opus container and the Opus codec, like mp3.)
  if (extraAudio.length && labels.audio) segments.push(labels.audio(extraAudio.join(', ')));
  const losslessHave = lossless.filter((k) => have.has(k)).map((k) => CODEC_NAMES[k] ?? k);
  if (losslessHave.length && labels.lossless) segments.push(labels.lossless(losslessHave.join(', ')));
  if (have.has('subs_embedded') && labels.embedded) segments.push(labels.embedded);
  if (advanced) segments.push(advancedLabel);
  return segments.join(' · ');
}

/**
 * One row per matrix line. `render` returns a string for measured values and a
 * marked-up node for the yes/no lines, so a boolean never renders as the word
 * "true" and a number never loses its tabular alignment.
 */
export const ROWS: Row[] = [
  {
    key: 'opsPerDay',
    render: (l, t) => (l.opsPerDay < 0 ? t('interface:pricing.values.unlimited') : `${l.opsPerDay}`),
  },
  {
    key: 'aiOpsPerDay',
    render: (l, t) => (l.aiOpsPerDay < 0 ? t('interface:pricing.values.unlimited') : `${l.aiOpsPerDay}`),
  },
  { key: 'exportsPerDay', render: (l, t) => count(l.exportsPerDay, t) },
  { key: 'maxFileBytes', render: (l) => formatBytes(l.maxFileBytes) },
  { key: 'maxVideoSeconds', render: (l) => formatDuration(l.maxVideoSeconds) },
  {
    key: 'maxOutputHeight',
    render: (l, t) => t('interface:pricing.values.heightSuffix', { values: { height: l.maxOutputHeight } }),
  },
  {
    key: 'studioProjects',
    render: (l, t) =>
      l.studioProjects < 0
        ? t('interface:pricing.values.unlimited')
        : `${l.studioProjects}`,
  },
  {
    // MM118: the Darkroom output formats each plan exports, from the served token set and the
    // output table (container names and codecs are universal, so only "Advanced" is copy).
    key: 'studioFormats',
    render: (l, t) =>
      studioFormatsSummary(l.studioFormats ?? [], !!l.studioAdvanced, t('interface:pricing.values.studioAdvanced'), {
        audio: (codecs) => t('interface:pricing.values.studioAudio', { values: { codecs } }),
        embedded: t('interface:pricing.values.studioEmbeddedCaptions'),
        lossless: (codecs) => t('interface:pricing.values.studioLossless', { values: { codecs } }),
      }),
    served: (l) => Array.isArray(l.studioFormats),
  },
  {
    // MM121: animated captions (word-timed karaoke fill, highlight, pop and the caption looks)
    // are every signed-in plan's; guests get three looks (design §6.4, a product rule, not a limit).
    key: 'studioAnimatedCaptions',
    render: (_l, t, tier) => (tier === 'anonymous' ? t('interface:pricing.values.captionLooksGuest') : t('interface:pricing.values.yes')),
    served: (l) => Array.isArray(l.studioFormats),
  },
  {
    // MM122: the per-word caption timing and emphasis editor (Premium and Pro).
    key: 'studioCaptionWordEdit',
    render: (l, t) => t(l.captionWordEdit ? 'interface:pricing.values.yes' : 'interface:pricing.values.no'),
    served: (l) => typeof l.captionWordEdit === 'boolean',
  },
  {
    // MM122: saved caption looks on the account (Premium 10, Pro unlimited, none below).
    key: 'studioCaptionLooksSaved',
    render: (l, t) =>
      (l.captionLooksSaved ?? 0) === 0 ? t('interface:pricing.values.no') : count(l.captionLooksSaved ?? 0, t),
    served: (l) => typeof l.captionLooksSaved === 'number',
  },
  {
    key: 'vectorExportsPerDay',
    render: (l, t) => count(l.vectorExportsPerDay ?? 0, t),
    served: (l) => typeof l.vectorExportsPerDay === 'number',
  },
  {
    key: 'vectorProjects',
    // The anonymous allowance lives in the browser only (the server never stores it).
    render: (l, t, tier) =>
      tier === 'anonymous' && (l.vectorProjects ?? 0) > 0
        ? t('interface:pricing.values.localOnly', { values: { count: l.vectorProjects ?? 0 } })
        : count(l.vectorProjects ?? 0, t),
    served: (l) => typeof l.vectorProjects === 'number',
  },
  {
    // MM100: Aperture rows. Each is hidden when the API predates MM95 (no `photo*` fields).
    key: 'photoProjects',
    // The anonymous allowance is one browser-local project; the server stores none.
    render: (l, t, tier) =>
      tier === 'anonymous' && (l.photoProjects ?? 0) === 0 ? t('interface:pricing.values.photoLocalOnly') : count(l.photoProjects ?? 0, t),
    served: (l) => typeof l.photoProjects === 'number',
  },
  {
    key: 'photoMaxMegapixels',
    render: (l, t) => t('interface:pricing.values.megapixels', { values: { count: l.photoMaxMegapixels ?? 0 } }),
    served: (l) => typeof l.photoMaxMegapixels === 'number',
  },
  {
    key: 'photoBatch',
    render: (l, t) => ((l.photoBatch ?? 0) > 0 ? `${l.photoBatch}` : t('interface:pricing.values.notAvailable')),
    served: (l) => typeof l.photoBatch === 'number',
  },
  {
    // MM111: Medi rows, hidden when the API predates MM104 (no `assistantTurns`).
    key: 'assistantGuide',
    render: (_l, t) => t('interface:pricing.values.yes'),
    served: (l) => typeof l.assistantTurns === 'number',
  },
  {
    key: 'assistantTurns',
    render: (l, t) =>
      (l.assistantTurns ?? 0) < 0
        ? t('interface:pricing.values.unlimited')
        : (l.assistantTurns ?? 0) === 0
          ? t('interface:pricing.values.signInToUse')
          : `${l.assistantTurns}`,
    served: (l) => typeof l.assistantTurns === 'number',
  },
  {
    // MM209 decision 7: the AI app connector's daily calls, only once MCP_PUBLIC opens it to
    // every signed-in account (features.connector); anonymous visitors cannot connect an app.
    key: 'connectorCallsPerDay',
    render: (l, t) =>
      (l.connectorCallsPerDay ?? 0) < 0
        ? t('interface:pricing.values.unlimited')
        : (l.connectorCallsPerDay ?? 0) === 0
          ? t('interface:pricing.values.signInToUse')
          : `${l.connectorCallsPerDay}`,
    served: (l) => typeof l.connectorCallsPerDay === 'number',
    feature: 'connector',
  },
  {
    // MM236: AI video restoration's comparison clip, and the long-video mode (paid plans).
    // Hidden when the API predates MM236; "Not available" where a plan has no long mode.
    key: 'restoreClipSeconds',
    render: (l) => formatDuration(l.restoreClipSeconds ?? 0),
    served: (l) => typeof l.restoreClipSeconds === 'number' && l.restoreClipSeconds > 0,
  },
  {
    key: 'restoreLongSeconds',
    render: (l, t) =>
      (l.restoreLongSeconds ?? 0) > 0 ? formatDuration(l.restoreLongSeconds ?? 0) : t('interface:pricing.values.notAvailable'),
    served: (l) => typeof l.restoreLongSeconds === 'number',
  },
  {
    key: 'priorityGpu',
    render: (l, t) =>
      l.priorityGpu
        ? t('interface:pricing.values.gpuPriority')
        : t('interface:pricing.values.gpuStandard'),
  },
  {
    key: 'adsRemoved',
    render: (l, t) =>
      l.adsRemoved
        ? t('interface:pricing.values.adsRemoved')
        : t('interface:pricing.values.adsShown'),
  },
];

/** The value cell. Measured numbers are monospace; prose is not. */
const ValueCell: React.FC<{ children: React.ReactNode; numeric: boolean }> = ({
  children,
  numeric,
}) => (
  <span className={cn('text-sm text-foreground', numeric && 'num')}>{children}</span>
);

export const NUMERIC_ROWS = new Set([
  'opsPerDay',
  'aiOpsPerDay',
  'exportsPerDay',
  'vectorExportsPerDay',
  'vectorProjects',
  'photoProjects',
  'photoMaxMegapixels',
  'photoBatch',
  'assistantTurns',
  'connectorCallsPerDay',
  'maxFileBytes',
  'maxVideoSeconds',
  'maxOutputHeight',
  'studioProjects',
  'restoreClipSeconds',
  'restoreLongSeconds',
]);

const CURRENCIES: readonly BillingCurrency[] = ['usd', 'eur'];

/** A plan's served numerals per currency (MM69), for the column island to format. */
export function planPricesByCurrency(data: TiersResponse, plan: PaidPlan) {
  return Object.fromEntries(CURRENCIES.map((c) => [c, planPrices(data, plan, c)])) as Record<
    BillingCurrency,
    { monthly: number | undefined; yearly: number | undefined }
  >;
}

function planLabels(t: T, data: TiersResponse, plan: PaidPlan): PlanPricingLabels {
  const { monthly, yearly } = planPrices(data, plan);
  // "N months free" is derived from the two served prices, never hard-coded (same numerals
  // in both currencies, so either one gives the same figure).
  const months = yearlyMonthsFree(monthly, yearly);
  return {
    perMonth: t('interface:billing.perMonth'),
    perYear: t('interface:billing.perYear'),
    yearlyBonus: months >= 1 ? t('interface:billing.yearlyBonus', { values: { months } }) : '',
    blurb: t(`interface:pricing.tierBlurb.${plan}`),
    cancelAnytime: t('interface:billing.cancelAnytime'),
    refund: t('interface:billing.refund'),
    taxNote: t('interface:billing.taxNote'),
    ctaUpgrade: t(plan === 'pro' ? 'interface:billing.upgradePro' : 'interface:billing.upgrade'),
    ctaManage: t('interface:billing.manage'),
    ctaOperator: t('interface:billing.operator'),
    ctaUnavailable: t(plan === 'pro' ? 'interface:billing.unavailablePro' : 'interface:billing.unavailable'),
    ctaBusy: t('interface:billing.busy'),
    currentPlan: t('interface:pricing.currentPlan'),
    ctaChangeUp: t('interface:billing.upgradePro'),
    ctaChangeDown: t('interface:billing.switchToPremium'),
    pendingFrom: t('interface:pricing.pendingFrom'),
  };
}

const TierHeader: React.FC<{
  tier: TierKey;
  t: T;
  data: TiersResponse;
  locale: string;
}> = ({ tier, t, data, locale }) => {
  if (isPaid(tier)) {
    const purchasable = tier === 'pro' ? data.proPurchasable === true : data.premiumPurchasable;
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-[-0.02em] text-premium">
            {t(`interface:pricing.tier.${tier}`)}
          </h2>
          {tier === 'pro' ? (
            <span className="rounded-full bg-premium/15 px-2 py-0.5 text-xs font-medium text-premium" data-testid="pro-badge">
              {t('interface:pricing.proBadge')}
            </span>
          ) : (
            // MM147: the /sign-up recommended card's badge, on the panel that carries the beam.
            <span className="rounded-xs border border-premium/40 px-2 py-0.5 text-xs font-medium text-premium" data-testid="premium-badge">
              {t('interface:pricing.recommended')}
            </span>
          )}
        </div>
        {/* Price, CTA and plan state live in one client island per column so the page stays a
            server component and the matrix stays in the prerendered HTML. */}
        <PlanPricing
          plan={tier}
          labels={planLabels(t, data, tier)}
          purchasable={purchasable}
          prices={planPricesByCurrency(data, tier)}
        />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-base font-semibold tracking-[-0.02em] text-foreground">
        {t(`interface:pricing.tier.${tier}`)}
      </h2>
      <p className="num text-2xl leading-none text-foreground">
        {t('interface:pricing.free_price')}
      </p>
      <p className="text-sm leading-relaxed text-muted-foreground">
        {t(`interface:pricing.tierBlurb.${tier}`)}
      </p>
      {tier === 'free' ? (
        // The one genuine upgrade CTA on this page: /account's signed-out state IS the
        // sign-up panel, so clicking this is a visitor deciding to create an account after
        // reading the comparison. Worth the client island (see pricing-tracker.tsx).
        <PricingUpgradeLink
          href={localizeHref('/account', locale)}
          ctaId="pricing_free_tier"
          className="mt-1 inline-flex w-fit items-center text-sm text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
        >
          {t('interface:pricing.cta.free')}
        </PricingUpgradeLink>
      ) : (
        <Link
          // Anonymous: straight into the tools, which is the whole promise of the tier —
          // navigation, not an upgrade, so it stays a plain server-rendered link with no
          // client JS and no upgrade event.
          href={localizeHref('/tools', locale)}
          data-track="pricing.cta:anonymous-tools"
          className="mt-1 inline-flex w-fit items-center text-sm text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
        >
          {t(`interface:pricing.cta.${tier}`)}
        </Link>
      )}
    </div>
  );
};

const RowList: React.FC<{ rows: Row[]; column: TierDescriptor; t: T }> = ({ rows, column, t }) => (
  <dl className="mt-5 grid gap-2 md:hidden">
    {rows.map((row) => (
      <div
        key={row.key}
        className="flex items-baseline justify-between gap-4 border-b border-edge pb-2 last:border-0 last:pb-0"
      >
        <dt className="text-sm text-muted-foreground">{t(`interface:pricing.rows.${row.key}`, { values: { brand: PHOTO_BRAND, medi: MEDI_BRAND } })}</dt>
        <dd className="text-end">
          <ValueCell numeric={NUMERIC_ROWS.has(row.key)}>
            {row.render(column.limits, t, column.tier as TierKey)}
          </ValueCell>
        </dd>
      </div>
    ))}
  </dl>
);

export const PricingUnavailable: React.FC<{ locale?: string }> = ({ locale }) => {
  const t = getServerT('interface', locale);
  const loc = locale ?? 'en-US';
  return (
    <Panel className="mx-auto max-w-2xl text-center">
      <h2 className="text-lg font-semibold text-foreground">
        {t('interface:pricing.unavailableTitle')}
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {t('interface:pricing.unavailableBody')}
      </p>
      <Link
        href={localizeHref('/tools', loc)}
        className="mt-4 inline-flex text-sm text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
      >
        {t('interface:pricing.cta.anonymous')}
      </Link>
    </Panel>
  );
};

/** `reviews` is the MM153 reviews marquee slot from the page (nothing below 8 featured reviews). */
export const PricingView: React.FC<{ data: TiersResponse; locale?: string; reviews?: React.ReactNode; features?: PricingFeatures }> = ({
  data,
  locale,
  reviews,
  features,
}) => {
  const t = getServerT('interface', locale);
  const loc = locale ?? 'en-US';
  const byTier = new Map<string, TierDescriptor>(
    data.tiers.map((entry) => [entry.tier, entry]),
  );
  const columns = TIER_ORDER.map((tier) => byTier.get(tier)).filter(
    (entry): entry is TierDescriptor => Boolean(entry),
  );
  const panels = PANEL_ORDER.map((tier) => byTier.get(tier)).filter(
    (entry): entry is TierDescriptor => Boolean(entry),
  );
  const anonymous = byTier.get('anonymous');
  const rows = ROWS.filter(
    (row) => (!row.feature || features?.[row.feature] === true) && (!row.served || columns.every((c) => row.served!(c.limits))),
  );
  const hasMotion = rows.some((row) => row.key.startsWith('vector'));
  // The toggle shows when any paid column has a yearly price to switch to.
  const hasYearly = panels.some((c) => isPaid(c.tier as TierKey) && typeof planPrices(data, c.tier as PaidPlan).yearly === 'number');

  return (
    // mm-motion-always: the beam, the kicker sweep, the counter and the CTA flood run even with
    // "Reduce motion" on, as on /sign-up (Mitch, 2026-11-28); see app/globals.css.
    <div className="mm-motion-always container mx-auto max-w-[1100px] px-4 py-12 md:py-16">
      {/* Renders nothing; emits pricing_viewed once. */}
      <PricingTracker />
      <CheckoutCancelledNote
        message={t('interface:billing.cancelledNote')}
        dismiss={t('interface:billing.dismiss')}
      />
      <header className="mb-10 max-w-2xl" data-section="pricing-hero">
        <AnimatedShinyText className="text-xs font-medium uppercase tracking-[0.12em]">
          {t('interface:pricing.eyebrow')}
        </AnimatedShinyText>
        <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-foreground md:text-4xl">
          {t('interface:pricing.title')}
        </h1>
        <p className="mt-4 text-base leading-relaxed text-muted-foreground">
          {t('interface:pricing.subtitle')}
        </p>
        {/* The live public counter; renders nothing until the API answers. */}
        <JobsCompletedCounter variant="hero" className="mt-5" />
      </header>

      {/* One interval for both paid columns, and the USD / EUR toggle beside it (MM69; it
          renders nothing until the browser's /api/tiers answer says EUR is sold). */}
      <div className="mb-6 flex flex-wrap items-center gap-3" data-testid="pricing-toggles" data-section="pricing-toggles">
        {hasYearly ? (
          <PricingIntervalToggle
            label={t('interface:billing.intervalLabel')}
            monthly={t('interface:billing.monthly')}
            yearly={t('interface:billing.yearly')}
          />
        ) : null}
        <CurrencyToggle placement="pricing" />
      </div>

      {anonymous ? (
        // The no-account tier: a slim strip rather than a fourth panel (MM40), with its full
        // row list below md, where the comparison table is hidden.
        // MM147: quiet like Free (hairline, no fill), so the paid panels lead.
        <Panel className="mb-6 bg-transparent shadow-none" data-testid="pricing-anonymous" data-section="pricing-anonymous">
          <TierHeader tier="anonymous" t={t} data={data} locale={loc} />
          <RowList rows={rows} column={anonymous} t={t} />
        </Panel>
      ) : null}

      {/* One panel per paid-or-free tier. Below md it carries the full row list, so the
          comparison is readable on a phone without a sideways-scrolling table; from md up
          the list collapses and the aligned table below takes over. */}
      <div className="grid gap-6 md:grid-cols-3" data-section="pricing-plans">
        {panels.map((column) => (
          <Panel
            key={column.tier}
            // MM147: the paid panels sit one step up (raised surface + offset shadow) on an
            // amber hairline; Premium's is the strongest and carries /sign-up's Border Beam.
            // Free is the hairline alone, no fill.
            className={cn(
              'relative',
              isPaid(column.tier as TierKey)
                ? 'bg-surface-raised shadow-[inset_0_1px_0_var(--edge-highlight),var(--shadow-raised)]'
                : 'bg-transparent shadow-none',
              // overflow-hidden: the beam's travelling square must not widen the page on a phone.
              column.tier === 'premium' && 'overflow-hidden border-premium/60',
              column.tier === 'pro' && 'border-premium/40',
            )}
            data-testid={`pricing-panel-${column.tier}`}
            data-section={`pricing-plan-${column.tier}`}
          >
            {column.tier === 'premium' ? <LazyBorderBeam size={90} duration={10} /> : null}
            <TierHeader
              tier={column.tier as TierKey}
              t={t}
              data={data}
              locale={loc}
            />
            <RowList rows={rows} column={column} t={t} />
          </Panel>
        ))}
      </div>

      {/* md+: the values aligned in columns, which is what makes a comparison
          a comparison rather than four lists side by side. */}
      <div className="mt-10 hidden md:block" data-section="pricing-comparison">
        <table className="w-full border-collapse text-start" data-testid="pricing-table">
          <caption className="sr-only">{t('interface:pricing.title')}</caption>
          <thead>
            <tr className="border-b border-edge-strong">
              <th
                scope="col"
                className="w-1/3 py-3 pe-4 text-start text-xs font-medium uppercase tracking-wide text-muted-foreground"
              >
                {t('interface:pricing.eyebrow')}
              </th>
              {columns.map((column) => (
                <th
                  key={column.tier}
                  scope="col"
                  className={cn(
                    'py-3 ps-3 pe-4 text-start text-xs font-medium uppercase tracking-wide',
                    isPaid(column.tier as TierKey) ? 'text-premium' : 'text-muted-foreground',
                    column.tier === 'premium' && 'bg-premium/5',
                  )}
                >
                  {t(`interface:pricing.tier.${column.tier}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b border-edge last:border-0">
                <th
                  scope="row"
                  className="py-3 pe-4 text-start text-sm font-normal text-muted-foreground"
                >
                  {t(`interface:pricing.rows.${row.key}`, { values: { brand: PHOTO_BRAND, medi: MEDI_BRAND } })}
                </th>
                {columns.map((column) => (
                  <td
                    key={column.tier}
                    className={cn('py-3 ps-3 pe-4', column.tier === 'premium' && 'bg-premium/5')}
                    data-tier={column.tier}
                    data-row={row.key}
                  >
                    <ValueCell numeric={NUMERIC_ROWS.has(row.key)}>
                      {row.render(column.limits, t, column.tier as TierKey)}
                    </ValueCell>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {hasMotion ? (
        <p data-testid="pricing-motion-note" className="mt-4 text-sm text-muted-foreground">
          {t('interface:pricing.motionNote')}
        </p>
      ) : null}
      <p data-testid="pricing-retention-note" className="mt-4 text-sm text-muted-foreground">
        {t('interface:pricing.retentionNote')}
      </p>

      {reviews ? <div data-section="pricing-reviews">{reviews}</div> : null}

      {/* MM176: `/faq` and the footer's FAQ link land here (`/pricing#faq`). The scroll margin
          keeps the heading clear of the sticky header (56px, 64px from md). */}
      <section id="faq" className="mt-14 max-w-2xl scroll-mt-24" data-section="pricing-faq">
        <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
          {t('interface:pricing.faqTitle')}
        </h2>
        <dl className="mt-5 grid gap-5">
          {(['1', '2', '3', '4', '5'] as const).map((n) => (
            <div key={n}>
              <dt className="text-sm font-medium text-foreground">
                {t(`interface:pricing.faq.q${n}`, { values: { brand: PHOTO_BRAND } })}
              </dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                {t(`interface:pricing.faq.a${n}`, { values: { brand: PHOTO_BRAND } })}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {byTier.has('premium') ? (
        <PricingFinalBand
          labels={{
            title: t('interface:pricing.tierBlurb.premium'),
            terms: [t('interface:billing.cancelAnytime'), t('interface:billing.refund'), t('interface:billing.taxNote')].join(' · '),
            premium: t('interface:billing.upgrade'),
            pro: t('interface:billing.upgradePro'),
            busy: t('interface:billing.busy'),
          }}
          premiumPurchasable={data.premiumPurchasable}
          proPurchasable={data.proPurchasable === true}
          hasPro={byTier.has('pro')}
        />
      ) : null}
    </div>
  );
};

export default PricingView;
