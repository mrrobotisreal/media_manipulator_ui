'use client';

import * as React from 'react';

import { Panel } from '@/components/darkroom/panel';
import { Backlight } from '@/components/magicui/backlight';
import { useAfterIdle } from '@/components/magicui/use-after-idle';
import { LazyBorderBeam } from '@/components/promo/lazy-border-beam';
import { cn } from '@/lib/utils';

/**
 * MM156: the /voices page's one focal moment, the try-a-voice demo panel.
 *
 *  - Backlight: a soft coral plate behind the panel, blurred into a halo round its edges
 *    (the panel's surface is opaque, so only the halo shows). It brightens while the
 *    pointer or keyboard focus is inside.
 *  - Border Beam (coral, --accent-primary): one short segment travelling the hairline,
 *    mounted after idle through LazyBorderBeam, so `motion` is not in the first load. It is
 *    absolutely positioned, so the panel does not move when it arrives.
 *
 * A frame only: the player inside (`VoiceShowcase`) is passed in as children, unchanged.
 * Same recipe as the focal FeaturedEditorCard (MM148/MM155), in coral instead of teal.
 */
export function VoiceShowcaseFrame({ children, className }: { children: React.ReactNode; className?: string }) {
  const idle = useAfterIdle();
  return (
    <div className={cn('group/vs relative isolate', className)} data-testid="voices-showcase-frame">
      <Backlight
        blur={24}
        saturate={1.4}
        className="pointer-events-none absolute inset-x-8 inset-y-4 -z-10 opacity-50 transition-opacity duration-300 ease-[var(--ease-instrument)] group-hover/vs:opacity-90 group-focus-within/vs:opacity-90 light:opacity-70"
        contentClassName="size-full"
      >
        <div
          aria-hidden="true"
          className="size-full rounded-lg bg-[color-mix(in_oklab,var(--accent-primary)_35%,transparent)] light:bg-[color-mix(in_oklab,var(--accent-primary)_55%,transparent)]"
        />
      </Backlight>
      <Panel level="1" as="section" className="relative">
        {/* The beam's square travels the hairline and overhangs it; this layer clips it to the
            panel (the panel itself must not clip, or focus rings at its edge would be cut). */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
          {idle ? (
            <LazyBorderBeam
              size={120}
              duration={10}
              borderWidth={1.5}
              colorFrom="var(--accent-primary)"
              colorTo="color-mix(in oklab, var(--accent-primary) 50%, transparent)"
            />
          ) : null}
        </div>
        {children}
      </Panel>
    </div>
  );
}

export default VoiceShowcaseFrame;
