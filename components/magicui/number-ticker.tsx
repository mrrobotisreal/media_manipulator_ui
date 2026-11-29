'use client';

import { useEffect, useRef, type ComponentPropsWithoutRef } from 'react';
import { useInView, useMotionValue, useReducedMotion, useSpring } from 'motion/react';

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
 *  - The first render shows the real value (server HTML and no-JS included), never a 0.
 *    `animateFrom` opts into an entrance count-up from a lower number once in view.
 *  - prefers-reduced-motion: no spring, the text jumps straight to the value.
 *  - Formatting follows the page locale through Intl.NumberFormat.
 *  - Colour comes from the parent (no text-black / dark:text-white literals).
 */
interface NumberTickerProps extends ComponentPropsWithoutRef<'span'> {
  value: number;
  /** Count up from this on first view (omit to show `value` from the first frame). */
  animateFrom?: number;
  locale?: string;
  decimalPlaces?: number;
}

export function NumberTicker({
  value,
  animateFrom,
  locale = 'en-US',
  className,
  decimalPlaces = 0,
  ...props
}: NumberTickerProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const motionValue = useMotionValue(animateFrom ?? value);
  const springValue = useSpring(motionValue, { damping: 60, stiffness: 100 });
  const isInView = useInView(ref, { once: true, margin: '0px' });

  // Every new value (and the first time in view) moves the spring from wherever it is.
  useEffect(() => {
    if (!isInView) return;
    if (reduced) {
      motionValue.jump(value);
      springValue.jump(value);
      return;
    }
    motionValue.set(value);
  }, [motionValue, springValue, isInView, value, reduced]);

  useEffect(
    () =>
      springValue.on('change', (latest) => {
        if (ref.current) ref.current.textContent = formatCount(latest, locale, decimalPlaces);
      }),
    [springValue, decimalPlaces, locale],
  );

  // Reduced motion, or an update while off screen: the DOM text follows the value directly.
  useEffect(() => {
    if ((reduced || !isInView) && ref.current) {
      ref.current.textContent = formatCount(value, locale, decimalPlaces);
    }
  }, [reduced, isInView, value, locale, decimalPlaces]);

  return (
    <span ref={ref} className={cn('inline-block tabular-nums', className)} {...props}>
      {formatCount(animateFrom ?? value, locale, decimalPlaces)}
    </span>
  );
}

export default NumberTicker;
