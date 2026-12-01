'use client';

import * as React from 'react';

import { Panel } from '@/components/darkroom/panel';
import { Backlight } from '@/components/magicui/backlight';
import { useAfterIdle } from '@/components/magicui/use-after-idle';
import { LazyBorderBeam } from '@/components/promo/lazy-border-beam';
import { cn } from '@/lib/utils';

/**
 * MM157: the /tutorials page's one focal moment, the "Newest" panel.
 *
 *  - Backlight: a soft teal plate behind the panel, blurred into a halo round its edges (the
 *    panel's surface is opaque, so only the halo shows). It brightens while the pointer or
 *    keyboard focus is inside.
 *  - Border Beam (teal, --accent-data): one short segment travelling the hairline, mounted
 *    after idle through LazyBorderBeam, so `motion` is not in the first load. Absolutely
 *    positioned and clipped in its own layer, so the panel neither moves nor widens the page.
 *
 * A frame only: the heading, intro and cards are passed in as children from the server page,
 * unchanged. Same recipe as the focal FeaturedEditorCard (MM148/MM155, teal) and the /voices
 * VoiceShowcaseFrame (MM156, coral).
 */
export function TutorialsNewestFrame({ children, className }: { children: React.ReactNode; className?: string }) {
  const idle = useAfterIdle();
  return (
    <div className={cn('group/tn relative isolate', className)}>
      <Backlight
        blur={24}
        saturate={1.4}
        className="pointer-events-none absolute inset-x-8 inset-y-4 -z-10 opacity-50 transition-opacity duration-300 ease-[var(--ease-instrument)] group-hover/tn:opacity-90 group-focus-within/tn:opacity-90 light:opacity-75"
        contentClassName="size-full"
      >
        {/* Light mode: a stronger plate, since a teal halo on a near-white page reads much
            fainter than on the dark surface (same as the home card, Mitch 2026-11-29). */}
        <div
          aria-hidden="true"
          className="size-full rounded-lg bg-[color-mix(in_oklab,var(--accent-data)_40%,transparent)] light:bg-[color-mix(in_oklab,var(--accent-data)_70%,transparent)]"
        />
      </Backlight>
      <Panel level="2" as="section" className="relative" data-testid="tutorials-newest" data-section="tutorials-newest">
        {/* The beam's square travels the hairline and overhangs it; this layer clips it to the
            panel (the panel itself must not clip, or focus rings at its edge would be cut). */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
          {idle ? (
            <LazyBorderBeam
              size={120}
              duration={10}
              borderWidth={1.5}
              colorFrom="var(--accent-data)"
              colorTo="color-mix(in oklab, var(--accent-data) 50%, transparent)"
            />
          ) : null}
        </div>
        {children}
      </Panel>
    </div>
  );
}

export default TutorialsNewestFrame;
