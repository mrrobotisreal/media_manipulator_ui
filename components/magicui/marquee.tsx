import { type ComponentPropsWithoutRef, type CSSProperties, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * Magic UI `marquee` (https://magicui.design/r/marquee.json), MM153: the reviews marquee on
 * Home, /sign-up and /pricing.
 *
 * Adapted to Darkroom Instrument and to WCAG:
 * - No JS and no `motion`: a CSS keyframe (`mm-marquee` in app/globals.css, next to the
 *   shiny-text and shine keyframes) moving each copy by its own width plus the gap. RTL pages
 *   run the mirrored keyframe, so the loop stays seamless whichever side the row starts on.
 *   Server-safe (no 'use client'), so the cards are in the prerendered HTML.
 * - The first copy is the real content; every repeat is `aria-hidden` and `inert`, so a
 *   screen reader reads each item once and Tab never lands in a duplicate.
 * - `as="ul"` renders each copy as a list (children are then `<li>`s).
 * - `paused` stops it from the server; an ancestor with `data-marquee-paused="true"` stops it
 *   from a client island (the reviews pause button) without re-rendering the cards.
 *   `pauseOnHover` also pauses on `:focus-within` (WCAG 2.2.2).
 * - `vertical` is dropped (unused). The registry's reduced-motion behaviour is kept off on
 *   purpose: callers wrap it in `.mm-motion-always` (Mitch, 2026-11-28).
 */
export interface MarqueeProps extends ComponentPropsWithoutRef<'div'> {
  /** Run the other way. */
  reverse?: boolean;
  /** Pause while hovered or while anything inside has focus. */
  pauseOnHover?: boolean;
  /** Copies of the content laid end to end (one real, the rest aria-hidden). */
  repeat?: number;
  /** Paused from the start (the reviews pause button uses an ancestor attribute instead). */
  paused?: boolean;
  /** Element for each copy. */
  as?: 'div' | 'ul';
  /** CSS time for one copy to pass, e.g. "40s". */
  duration?: string;
  /** CSS length between items and copies. */
  gap?: string;
  /** Classes for each copy (the moving track). */
  trackClassName?: string;
  children: ReactNode;
}

export function Marquee({
  className,
  reverse = false,
  pauseOnHover = false,
  repeat = 4,
  paused = false,
  as: Copy = 'div',
  duration = '40s',
  gap = '1rem',
  trackClassName,
  style,
  children,
  ...props
}: MarqueeProps) {
  const copies = Math.max(1, Math.floor(repeat));
  return (
    <div
      {...props}
      data-marquee=""
      data-pause-on-hover={pauseOnHover ? '' : undefined}
      data-paused={paused ? 'true' : undefined}
      style={{ '--duration': duration, '--gap': gap, ...style } as CSSProperties}
      className={cn('mm-marquee flex flex-row gap-(--gap) overflow-hidden', className)}
    >
      {Array.from({ length: copies }, (_, i) => (
        <Copy
          key={i}
          // The first copy is the real list; repeats exist only to close the loop.
          aria-hidden={i > 0 ? true : undefined}
          inert={i > 0 ? true : undefined}
          // Safari drops list semantics from a ul styled without bullets; say it explicitly.
          role={Copy === 'ul' ? 'list' : undefined}
          data-marquee-copy={i}
          data-reverse={reverse ? '' : undefined}
          className={cn('mm-marquee-track flex shrink-0 flex-row justify-around gap-(--gap)', trackClassName)}
        >
          {children}
        </Copy>
      ))}
    </div>
  );
}

export default Marquee;
