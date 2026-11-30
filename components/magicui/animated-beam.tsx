'use client';

import { useEffect, useId, useState, type RefObject } from 'react';
import { motion } from 'motion/react';

import { cn } from '@/lib/utils';

/**
 * Magic UI `animated-beam` (https://magicui.design/r/animated-beam.json), MM157: the light
 * that runs along the /how-it-works journey diagram, from one stage of a job to the next.
 *
 * It brings `motion`, so it is only ever reached through next/dynamic behind the idle gate
 * (components/how-it-works/journey-beam.tsx), never in a first load.
 *
 * Adapted:
 *  - Any direction. The registry slides its gradient along x in percentages of the SVG box,
 *    so a beam only travels left to right (or right to left with `reverse`). Here the
 *    gradient window moves along the beam's own start→end vector, in user-space pixels, so
 *    the same beam runs across a row on desktop, down a column on phones, and from right to
 *    left on RTL pages, with no `reverse` flag to keep in sync with the layout.
 *  - Darkroom tokens: `colorFrom`/`colorTo` are CSS colours applied through `style`, so
 *    `var(--accent-data)` works and follows the theme. No hex defaults.
 *  - No resting path. The diagram draws its own hairline connectors in CSS, so they are
 *    there before this chunk arrives; the beam only adds the travelling light.
 *  - A symmetric in-out ease (0.45, 0, 0.55, 1) instead of easeOutExpo: an ease-out (the
 *    registry's, or --ease-instrument) spends the whole trip in the first quarter of the run
 *    and then idles, which on a slow loop reads as a flicker rather than light travelling.
 *  - A hidden end (zero-size rect, e.g. display:none) draws nothing instead of a stray line
 *    from the container's corner.
 *  - Runs regardless of reduced motion (Mitch, 2026-11-28): the page root carries
 *    `.mm-motion-always`, and nothing here reads the preference.
 */
export interface AnimatedBeamProps {
  className?: string;
  containerRef: RefObject<HTMLElement | null>;
  fromRef: RefObject<HTMLElement | null>;
  toRef: RefObject<HTMLElement | null>;
  curvature?: number;
  pathWidth?: number;
  /** Head colour (any CSS colour, tokens welcome). */
  colorFrom?: string;
  /** Tail colour, fading to transparent. */
  colorTo?: string;
  /** Length of the lit window as a fraction of the beam. */
  trail?: number;
  delay?: number;
  duration?: number;
  repeat?: number;
  repeatDelay?: number;
}

type Geometry = { w: number; h: number; sx: number; sy: number; ex: number; ey: number };

const EASE_IN_OUT = [0.45, 0, 0.55, 1] as const;

export const AnimatedBeam: React.FC<AnimatedBeamProps> = ({
  className,
  containerRef,
  fromRef,
  toRef,
  curvature = 0,
  pathWidth = 2,
  colorFrom = 'var(--accent-data)',
  colorTo = 'var(--accent-data)',
  trail = 0.6,
  delay = 0,
  duration = 2,
  repeat = Infinity,
  repeatDelay = 0,
}) => {
  const id = useId();
  const [geo, setGeo] = useState<Geometry | null>(null);

  useEffect(() => {
    const update = () => {
      const container = containerRef.current;
      const a = fromRef.current;
      const b = toRef.current;
      if (!container || !a || !b) return;
      const c = container.getBoundingClientRect();
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      if (!ra.width || !rb.width) {
        setGeo(null);
        return;
      }
      setGeo({
        w: c.width,
        h: c.height,
        sx: ra.left - c.left + ra.width / 2,
        sy: ra.top - c.top + ra.height / 2,
        ex: rb.left - c.left + rb.width / 2,
        ey: rb.top - c.top + rb.height / 2,
      });
    };
    const ro = new ResizeObserver(update);
    if (containerRef.current) ro.observe(containerRef.current);
    update();
    return () => ro.disconnect();
  }, [containerRef, fromRef, toRef]);

  if (!geo) return null;

  const { w, h, sx, sy, ex, ey } = geo;
  const dx = ex - sx;
  const dy = ey - sy;
  const d = `M ${sx},${sy} Q ${(sx + ex) / 2},${(sy + ey) / 2 - curvature} ${ex},${ey}`;
  // The gradient runs from the head (x1,y1) back to the tail (x2,y2); both slide from the
  // start node until the tail has passed the end node. Outside that window the pad colour
  // is the transparent end stop, so only the window is lit.
  const head = { x: [sx, ex + dx * trail], y: [sy, ey + dy * trail] };
  const tail = { x: [sx - dx * trail, ex], y: [sy - dy * trail, ey] };

  return (
    <svg
      fill="none"
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn('pointer-events-none absolute top-0 left-0 transform-gpu', className)}
    >
      <path d={d} strokeWidth={pathWidth} stroke={`url(#${id})`} strokeLinecap="round" />
      <defs>
        <motion.linearGradient
          id={id}
          gradientUnits="userSpaceOnUse"
          initial={{ x1: sx, y1: sy, x2: sx, y2: sy }}
          animate={{ x1: head.x, y1: head.y, x2: tail.x, y2: tail.y }}
          transition={{ delay, duration, ease: EASE_IN_OUT, repeat, repeatDelay }}
        >
          <stop offset="0" style={{ stopColor: colorFrom, stopOpacity: 0 }} />
          <stop offset="0.04" style={{ stopColor: colorFrom }} />
          <stop offset="0.35" style={{ stopColor: colorTo, stopOpacity: 0.7 }} />
          <stop offset="1" style={{ stopColor: colorTo, stopOpacity: 0 }} />
        </motion.linearGradient>
      </defs>
    </svg>
  );
};

export default AnimatedBeam;
