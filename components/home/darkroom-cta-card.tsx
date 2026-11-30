'use client';

import Link from 'next/link';
import { ArrowRight, Clapperboard, Sparkles } from 'lucide-react';

import { Backlight } from '@/components/magicui/backlight';
import { MagicCard } from '@/components/magicui/magic-card';
import { useAfterIdle } from '@/components/magicui/use-after-idle';
import { LazyBorderBeam } from '@/components/promo/lazy-border-beam';
import { useLocalization } from '@/i18n/useLocalization';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';

/**
 * The home page's "Try Darkroom" card: MM148's one focal moment (decision 2). Same link,
 * same copy, same accessible name as before; three Magic UI layers on top:
 *
 *  - Backlight: a teal plate behind the card, blurred into a soft glow round its edges. The
 *    card's surface is opaque, so only the halo shows. It brightens on hover/focus.
 *  - Border Beam (teal, --accent-data): one short segment travelling the hairline. It
 *    replaces the 2px left border (banned by the design floor). Mounted after idle through
 *    LazyBorderBeam, so `motion` is not in the first load; absolutely positioned, so the
 *    card does not move when it arrives.
 *  - Magic Card: the cursor spotlight (a CSS gradient, no `motion`), and the same spotlight
 *    on keyboard focus.
 *
 * Everything else on the page stays quiet so this reads as the one thing that moves at rest.
 */
export function DarkroomCtaCard() {
  const { t } = useLocalization(['interface']);
  const localized = useLocalizedHref();
  const idle = useAfterIdle();

  return (
    <div className="group/dr relative isolate mt-8 mb-8 w-full max-w-5xl" data-testid="home-darkroom-card">
      <Backlight
        blur={22}
        saturate={1.4}
        className="pointer-events-none absolute inset-x-6 inset-y-3 -z-10 opacity-60 transition-opacity duration-300 ease-[var(--ease-instrument)] group-hover/dr:opacity-100 group-focus-within/dr:opacity-100 light:opacity-80"
        contentClassName="size-full"
      >
        {/* Light mode: a stronger plate and resting opacity, since a teal halo on a near-white page
            reads much fainter than on the dark surface (Mitch, 2026-11-29). */}
        <div aria-hidden="true" className="size-full rounded-lg bg-[color-mix(in_oklab,var(--accent-data)_45%,transparent)] light:bg-[color-mix(in_oklab,var(--accent-data)_75%,transparent)]" />
      </Backlight>
      <MagicCard asChild gradientSize={280} className="rounded-lg">
        <Link
          href={localized('/tools/content-studio')}
          className="group block rounded-lg border border-edge bg-surface-1 p-4 shadow-[inset_0_1px_0_var(--edge-highlight)] transition-shadow duration-[var(--dur-base)] ease-[var(--ease-instrument)] hover:shadow-[var(--glow-data)] focus-visible:shadow-[var(--glow-data)] sm:p-6"
          // No aria-label. The card's own text — title, badge, description,
          // CTA — is a better accessible name than a two-word override, and an
          // aria-label that omits the visible text fails WCAG 2.5.3 Label in
          // Name (the visible label must appear in the accessible name).
        >
          {idle ? (
            <LazyBorderBeam
              size={110}
              duration={9}
              borderWidth={1.5}
              colorFrom="var(--accent-data)"
              colorTo="color-mix(in oklab, var(--accent-data) 50%, transparent)"
            />
          ) : null}
          <div className="flex items-center gap-4">
            <div className="shrink-0 rounded-lg bg-data/10 p-3">
              <Clapperboard aria-hidden="true" className="h-7 w-7 text-data" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-semibold text-card-foreground">
                  {t('interface:home.contentStudioCta.title')}
                </span>
                {/* text-success-foreground, not text-foreground: #ECEFF4 on
                    #4ADE80 measures 1.51:1. Every bg-success fill takes the
                    paired foreground token (globals.css). */}
                <span className="inline-flex items-center gap-1 rounded-md bg-success px-2 py-0.5 text-xs font-medium text-success-foreground">
                  <Sparkles aria-hidden="true" className="h-3 w-3" />
                  {t('interface:home.contentStudioCta.badge')}
                </span>
              </span>
              <p className="mt-1 text-sm text-muted-foreground">{t('interface:home.contentStudioCta.body')}</p>
            </div>
            <span className="hidden shrink-0 items-center gap-1 text-sm font-medium text-data transition-transform duration-[var(--dur-base)] ease-[var(--ease-instrument)] group-hover:translate-x-0.5 group-focus-visible:translate-x-0.5 sm:inline-flex">
              {t('interface:home.contentStudioCta.cta')}
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
        </Link>
      </MagicCard>
    </div>
  );
}

export default DarkroomCtaCard;
