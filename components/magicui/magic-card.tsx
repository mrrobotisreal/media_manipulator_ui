'use client';

import * as React from 'react';
import { Slot, Slottable } from '@radix-ui/react-slot';

import { cn } from '@/lib/utils';

/**
 * Magic UI `magic-card` (https://magicui.design/r/magic-card.json), MM148: the cursor
 * spotlight on the home page's "Try Darkroom" card, and nowhere else.
 *
 * Adapted:
 *  - No `motion`. The registry drives two radial gradients from motion values; here the
 *    pointer writes `--mc-x`/`--mc-y` straight onto the element (no React render per move)
 *    and CSS paints the gradients, so the card costs no animation library at all and there
 *    is nothing to lazy-load.
 *  - Darkroom tokens: a faint --accent-data wash inside and a teal hairline that lights up
 *    near the pointer, instead of the registry's #9E7AFF→#FE8BBB border and #262626 fill.
 *    The wash is a 10% mix, so text on it keeps its contrast (≥ 4.5:1 in both themes).
 *  - Keyboard: when the card (or the link it renders as) has :focus-visible, the same
 *    spotlight shows, centred, so focus mirrors hover.
 *  - `asChild` (Radix Slot): the card renders as its child (the home card is a next/link),
 *    so there is one interactive element, not a link inside a div.
 *  - The gradient layers are aria-hidden and pointer-events-none. Runs regardless of
 *    reduced motion (it follows the pointer; nothing animates on its own).
 */
export interface MagicCardProps extends React.HTMLAttributes<HTMLDivElement> {
  asChild?: boolean;
  /** Spotlight diameter in px. */
  gradientSize?: number;
}

const CENTER = '50%';

export const MagicCard = React.forwardRef<HTMLDivElement, MagicCardProps>(
  ({ asChild, gradientSize = 260, className, style, children, onPointerMove, onPointerLeave, ...props }, ref) => {
    const Comp = asChild ? Slot : 'div';
    const move = React.useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        onPointerMove?.(e);
        const el = e.currentTarget;
        const rect = el.getBoundingClientRect();
        el.style.setProperty('--mc-x', `${e.clientX - rect.left}px`);
        el.style.setProperty('--mc-y', `${e.clientY - rect.top}px`);
      },
      [onPointerMove],
    );
    const leave = React.useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        onPointerLeave?.(e);
        e.currentTarget.style.setProperty('--mc-x', CENTER);
        e.currentTarget.style.setProperty('--mc-y', CENTER);
      },
      [onPointerLeave],
    );

    return (
      <Comp
        ref={ref}
        className={cn('group/magic relative isolate overflow-hidden', className)}
        style={{ '--mc-x': CENTER, '--mc-y': CENTER, '--mc-size': `${gradientSize}px`, ...style } as React.CSSProperties}
        onPointerMove={move}
        onPointerLeave={leave}
        {...props}
      >
        <span
          aria-hidden="true"
          data-magic-card-spotlight=""
          className={cn(
            'pointer-events-none absolute inset-0 -z-10 rounded-[inherit] opacity-0',
            'bg-[radial-gradient(var(--mc-size)_circle_at_var(--mc-x)_var(--mc-y),color-mix(in_oklab,var(--accent-data)_10%,transparent),transparent_100%)]',
            'transition-opacity duration-300 ease-[var(--ease-instrument)] group-hover/magic:opacity-100 group-focus-visible/magic:opacity-100',
          )}
        />
        <span
          aria-hidden="true"
          data-magic-card-edge=""
          className={cn(
            'pointer-events-none absolute inset-0 rounded-[inherit] border border-transparent opacity-0',
            'mask-[linear-gradient(transparent,transparent),linear-gradient(#000,#000)] mask-intersect [mask-clip:padding-box,border-box]',
            'bg-[radial-gradient(calc(var(--mc-size)*0.8)_circle_at_var(--mc-x)_var(--mc-y),var(--accent-data),transparent_100%)] [background-clip:border-box] [background-origin:border-box]',
            'transition-opacity duration-300 ease-[var(--ease-instrument)] group-hover/magic:opacity-100 group-focus-visible/magic:opacity-100',
          )}
        />
        <Slottable>{children}</Slottable>
      </Comp>
    );
  },
);
MagicCard.displayName = 'MagicCard';

export default MagicCard;
