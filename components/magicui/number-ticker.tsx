'use client';

import { useEffect, useRef, type ComponentPropsWithoutRef } from 'react';
import { useInView, useMotionValue, useSpring } from 'motion/react';

import { formatCount } from '@/lib/formatCount';
import { cn } from '@/lib/utils';

/**
 * Magic UI `number-ticker` (https://magicui.design/r/number-ticker.json), extended for
 * MM145's live jobs counter:
 *
 *  - It animates from the PREVIOUS value to the new one on every update. The registry
 *    version animates once from `startValue` when it scrolls into view and then only
 *    springs toward later values if the spring happens to be idle; here the motion value
 *    is set to each new `value`, so a 30 s refetch from 649 to 652 ticks 649 → 652, never
 *    from zero again.
 *  - When the number first scrolls into view it counts up from `startValue` (default 0)
 *    to the value: fast at first, slowing as it lands (Mitch, 2026-11-29). Until then the
 *    text rests on `startValue`, so there is no real-number → 0 flash. Callers give the
 *    real value to assistive tech separately (the counter's sr-only sentence). Pass
 *    `startValue={value}` to skip the entrance.
 *  - Springs regardless of prefers-reduced-motion (Mitch, 2026-11-28).
 *  - Formatting follows the page locale through Intl.NumberFormat.
 *  - Colour comes from the parent (no text-black / dark:text-white literals).
 */
interface NumberTickerProps extends ComponentPropsWithoutRef<'span'> {
  value: number;
  /** Count up from this on first view; defaults to 0. Pass `value` to skip the entrance. */
  startValue?: number;
  locale?: string;
  decimalPlaces?: number;
}

export function NumberTicker({
  value,
  startValue = 0,
  locale = 'en-US',
  className,
  decimalPlaces = 0,
  ...props
}: NumberTickerProps) {
  const ref = useRef<HTMLSpanElement>(null);
  // The spring starts at `startValue` and is first driven when the number is in view.
  const motionValue = useMotionValue(startValue);
  const springValue = useSpring(motionValue, { damping: 60, stiffness: 100 });
  const isInView = useInView(ref, { once: true, margin: '0px' });

  // Every new value (and the first time in view) moves the spring from wherever it is.
  useEffect(() => {
    if (!isInView) return;
    motionValue.set(value);
  }, [motionValue, isInView, value]);

  useEffect(
    () =>
      springValue.on('change', (latest) => {
        if (ref.current) ref.current.textContent = formatCount(latest, locale, decimalPlaces);
      }),
    [springValue, decimalPlaces, locale],
  );

  return (
    <span ref={ref} className={cn('inline-block tabular-nums', className)} {...props}>
      {formatCount(startValue, locale, decimalPlaces)}
    </span>
  );
}

export default NumberTicker;
