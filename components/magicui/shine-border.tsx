import * as React from 'react';

import { cn } from '@/lib/utils';

/**
 * Magic UI `shine-border` (https://magicui.design/r/shine-border.json), MM148: the home
 * drop zone's edge while a file is dragged over it, replacing the static coral glow. The
 * caller mounts it only during the drag.
 *
 * (MM145 passed on it for the Premium panel because a permanent shine reads as a glow ring;
 * shown only for the length of a drag, it is the "processing"-class state the Darkroom
 * rules keep glows for.)
 *
 * Adapted: no JS and no `motion` (a CSS keyframe, `mm-shine` in globals.css); colours are
 * tokens (coral into its hover tint by default), never hex; the registry's reduced-motion variant is dropped and
 * the root carries `.mm-motion-always`, so it runs regardless of reduced motion (Mitch,
 * 2026-11-28). aria-hidden and pointer-events-none, so drops still land on the zone.
 */
export interface ShineBorderProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Ring width in px. */
  borderWidth?: number;
  /** Seconds per sweep. */
  duration?: number;
  shineColor?: string | string[];
}

export function ShineBorder({
  borderWidth = 2,
  duration = 6,
  shineColor = ['var(--accent-primary)', 'var(--accent-primary-hover)'],
  className,
  style,
  ...props
}: ShineBorderProps) {
  const colors = Array.isArray(shineColor) ? shineColor.join(',') : shineColor;
  return (
    <div
      aria-hidden="true"
      data-shine-border=""
      style={
        {
          '--shine-duration': `${duration}s`,
          backgroundImage: `radial-gradient(transparent,transparent,${colors},transparent,transparent)`,
          backgroundSize: '300% 300%',
          mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude',
          padding: `${borderWidth}px`,
          ...style,
        } as React.CSSProperties
      }
      className={cn(
        'mm-motion-always mm-shine pointer-events-none absolute inset-0 size-full rounded-[inherit] will-change-[background-position]',
        className,
      )}
      {...props}
    />
  );
}

export default ShineBorder;
