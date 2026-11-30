'use client';

import { useEffect, useRef } from 'react';

import { cn } from '@/lib/utils';

/**
 * Magic UI `scroll-progress` (https://magicui.design/r/scroll-progress.json), MM157: a thin
 * coral bar at the very top of each long tutorial that fills as the reader scrolls.
 *
 * Adapted:
 *  - No `motion`. The registry scales the bar with `useScroll()`; here CSS does it with a
 *    scroll-driven animation (`animation-timeline: scroll(root block)`, `.mm-scroll-progress`
 *    in app/globals.css), so the bar costs no animation library and no JS per scroll. Where
 *    the browser has no scroll timelines, the effect below writes `--mm-scroll-progress`
 *    (0..1) once per frame from a passive scroll listener, and the same CSS reads it.
 *  - Darkroom tokens: coral (--accent-primary) instead of the registry's purple→peach
 *    gradient, 2px instead of 1px so it reads on both surfaces.
 *  - RTL pages fill from the right (globals.css).
 *  - Decoration only: aria-hidden, pointer-events-none, fixed and transform-only, so it never
 *    moves the layout. It carries `.mm-motion-always` (it follows the reader's own scroll;
 *    Mitch, 2026-11-28).
 */
export function ScrollProgress({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof CSS !== 'undefined' && CSS.supports?.('animation-timeline: scroll()')) return;
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      el.style.setProperty('--mm-scroll-progress', String(p));
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-scroll-progress=""
      className={cn('mm-motion-always mm-scroll-progress pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 bg-primary', className)}
    />
  );
}

export default ScrollProgress;
