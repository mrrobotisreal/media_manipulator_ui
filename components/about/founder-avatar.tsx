'use client';

import Image from 'next/image';

import { Backlight } from '@/components/magicui/backlight';
import { useAfterIdle } from '@/components/magicui/use-after-idle';
import { LazyBorderBeam } from '@/components/promo/lazy-border-beam';

/**
 * MM156: the founder photo on /about, the page's one focal moment.
 *
 *  - Backlight: the photo's own colours, blurred and saturated, glow behind it (the SVG
 *    filter draws the image itself, so the light comes from the portrait, not a token).
 *  - Border Beam: a slow coral segment travelling the round frame, mounted after idle
 *    through LazyBorderBeam, so `motion` is not in the first load. The path is a rect
 *    rounded by the beam size, which on this square frame is a circle.
 *
 * The image keeps its src, alt, intrinsic 160×160 and classes, so nothing shifts.
 */
export function FounderAvatar({ alt }: { alt: string }) {
  const idle = useAfterIdle();
  return (
    <div className="relative w-fit rounded-full" data-testid="about-founder-avatar">
      <Backlight blur={18} saturate={1.6} className="rounded-full" contentClassName="rounded-full">
        <Image
          src="/ProfilePic.webp"
          alt={alt}
          width={160}
          height={160}
          className="block size-32 rounded-full border border-edge object-cover sm:size-40"
        />
      </Backlight>
      {/* Clips the beam's travelling square to the round frame (the Backlight glow outside it
          must not be clipped, so the wrapper itself does not). */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
        {idle ? (
          <LazyBorderBeam
            size={90}
            duration={14}
            borderWidth={2}
            colorFrom="var(--accent-primary)"
            colorTo="color-mix(in oklab, var(--accent-primary) 40%, transparent)"
          />
        ) : null}
      </div>
    </div>
  );
}

export default FounderAvatar;
