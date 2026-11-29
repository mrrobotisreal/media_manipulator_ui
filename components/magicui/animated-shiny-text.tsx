import { type ComponentPropsWithoutRef, type CSSProperties, type FC } from 'react';

import { cn } from '@/lib/utils';

/**
 * Magic UI `animated-shiny-text` (https://magicui.design/r/animated-shiny-text.json),
 * MM145: the /sign-up kicker line.
 *
 * Adapted to Darkroom Instrument: the base text is the teal data accent (it is the page's
 * one named kicker, like the pricing eyebrow) and the sweep is a lighter foreground band,
 * so the resting colour already clears 4.5:1 and the shine is decoration on top. The
 * registry's `inline-block`-less span is kept; the caller sets size and tracking. The
 * keyframes live in app/globals.css (`mm-shiny-text`); the sweep runs regardless of
 * prefers-reduced-motion (Mitch, 2026-11-28).
 */
export interface AnimatedShinyTextProps extends ComponentPropsWithoutRef<'span'> {
  shimmerWidth?: number;
}

export const AnimatedShinyText: FC<AnimatedShinyTextProps> = ({
  children,
  className,
  shimmerWidth = 100,
  ...props
}) => (
  <span
    style={{ '--shiny-width': `${shimmerWidth}px` } as CSSProperties}
    className={cn(
      // The sweep shows through partly transparent text: teal at 75% on surface-0 is ~7.9:1.
      // Light theme keeps solid teal (4.9:1 there); the band then simply does not show.
      'text-data/75 light:text-data',
      // Shine effect
      'mm-shiny-text bg-size-[var(--shiny-width)_100%] bg-clip-text bg-position-[0_0] bg-no-repeat',
      // Shine gradient
      'bg-linear-to-r from-transparent via-foreground/90 via-50% to-transparent',
      className,
    )}
    {...props}
  >
    {children}
  </span>
);

export default AnimatedShinyText;
