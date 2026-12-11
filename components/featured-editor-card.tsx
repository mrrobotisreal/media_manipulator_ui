'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, Sparkles } from 'lucide-react';

import { Backlight } from '@/components/magicui/backlight';
import { MagicCard } from '@/components/magicui/magic-card';
import { useAfterIdle } from '@/components/magicui/use-after-idle';
import { LazyBorderBeam } from '@/components/promo/lazy-border-beam';
import { cn } from '@/lib/utils';

/**
 * A featured editor card (Darkroom, Motion, Aperture): icon tile, title + badge, one line of
 * body, and an "Open"-style arrow, all one link. MM148 built it for the home page's "Try
 * Darkroom" card; MM155 shares it with the three featured cards on /tools.
 *
 * `variant="focal"` is the one thing on a page that moves at rest (MM148 decision 2, MM155
 * decision 2), with three Magic UI layers:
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
 * `variant="quiet"` (MM155 decision 3, Motion and Aperture on /tools): the Magic Card
 * spotlight plus a teal hairline on hover/focus only. No beam and no backlight, so nothing
 * moves at rest.
 *
 * The icon arrives as an element so a server page can pass a lucide icon straight through.
 * No aria-label on the link: the card's own text (title, badge, body, CTA) is a better
 * accessible name, and an aria-label that omits the visible text fails WCAG 2.5.3 Label in
 * Name.
 */
export interface FeaturedEditorCardProps {
  href: string;
  icon: React.ReactNode;
  title: React.ReactNode;
  badge: React.ReactNode;
  /** `success` on the home card (MM148), `data` on /tools. */
  badgeTone?: 'success' | 'data';
  body: React.ReactNode;
  cta: React.ReactNode;
  variant?: 'focal' | 'quiet';
  /** Classes for the outer wrapper (spacing and width). */
  className?: string;
  /** data-testid on the outer wrapper. */
  testId?: string;
  /** data-testid on the link itself. */
  linkTestId?: string;
  /** MM170: `data-section` on the outer wrapper (dwell + heatmap region). */
  section?: string;
  /** MM170: `data-track` on the link (heatmap label / ui_interaction name). */
  track?: string;
  /**
   * MM194: fill the wrapper's height (a grid cell beside another card) and centre the content,
   * so two cards in one row are the same height; the CTA moves under the body.
   */
  stretch?: boolean;
}

// text-success-foreground, not text-foreground: #ECEFF4 on #4ADE80 measures 1.51:1. Every
// bg-success fill takes the paired foreground token (globals.css).
const BADGE: Record<NonNullable<FeaturedEditorCardProps['badgeTone']>, string> = {
  success: 'bg-success text-success-foreground',
  data: 'bg-data text-data-foreground',
};

const CTA =
  'hidden items-center gap-1 text-sm font-medium text-data transition-transform duration-[var(--dur-base)] ease-[var(--ease-instrument)] group-hover:translate-x-0.5 group-focus-visible:translate-x-0.5 sm:inline-flex';

export function FeaturedEditorCard({
  href,
  icon,
  title,
  badge,
  badgeTone = 'data',
  body,
  cta,
  variant = 'focal',
  className,
  testId,
  linkTestId,
  section,
  track,
  stretch = false,
}: FeaturedEditorCardProps) {
  const idle = useAfterIdle();
  const focal = variant === 'focal';

  return (
    <div className={cn('group/dr relative isolate', stretch && 'h-full', className)} data-testid={testId} data-section={section}>
      {focal ? (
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
      ) : null}
      <MagicCard asChild gradientSize={280} className="rounded-lg">
        <Link
          href={href}
          data-testid={linkTestId}
          data-track={track}
          className={cn(
            'group block rounded-lg border border-edge bg-surface-1 p-4 shadow-[inset_0_1px_0_var(--edge-highlight)] sm:p-6',
            stretch && 'flex h-full flex-col justify-center',
            focal
              ? 'transition-shadow duration-[var(--dur-base)] ease-[var(--ease-instrument)] hover:shadow-[var(--glow-data)] focus-visible:shadow-[var(--glow-data)]'
              : 'transition-[border-color] duration-[var(--dur-base)] ease-[var(--ease-instrument)] hover:border-data focus-visible:border-data',
          )}
        >
          {focal && idle ? (
            <LazyBorderBeam
              size={110}
              duration={9}
              borderWidth={1.5}
              colorFrom="var(--accent-data)"
              colorTo="color-mix(in oklab, var(--accent-data) 50%, transparent)"
            />
          ) : null}
          <div className="flex items-center gap-4">
            <div className="shrink-0 rounded-lg bg-data/10 p-3">{icon}</div>
            <div className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-semibold text-card-foreground">{title}</span>
                <span className={cn('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium', BADGE[badgeTone])}>
                  <Sparkles aria-hidden="true" className="h-3 w-3" />
                  {badge}
                </span>
              </span>
              <p className="mt-1 text-sm text-muted-foreground">{body}</p>
              {/* MM194: in a two-card row the CTA sits under the body, so a long translated
                  title keeps the card's full width instead of wrapping beside the CTA. */}
              {stretch ? <span className={cn(CTA, 'mt-3')}>{cta}<ArrowRight aria-hidden="true" className="h-4 w-4" /></span> : null}
            </div>
            {stretch ? null : (
              <span className={cn(CTA, 'shrink-0')}>
                {cta}
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </span>
            )}
          </div>
        </Link>
      </MagicCard>
    </div>
  );
}

export default FeaturedEditorCard;
