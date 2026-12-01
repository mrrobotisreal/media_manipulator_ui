'use client';

import * as React from 'react';
import { Pause, Play } from 'lucide-react';

import { analytics, EVENTS } from '@/lib/analytics';
import type { ReviewsMarqueePageProp } from '@/lib/analytics/events';
import { cn } from '@/lib/utils';

/**
 * The reviews marquee's one client island (MM153): the section element itself, so the
 * server-rendered heading and cards pass through as children and never re-render.
 *
 * - The Pause/Play button (44 px, labelled, `aria-pressed`) sets `data-marquee-paused` on the
 *   section; the CSS in app/globals.css stops every row from there (WCAG 2.2.2). The state
 *   lives in sessionStorage for the visit, shared by Home, /sign-up and /pricing, and is
 *   silent when storage is blocked.
 * - `reviews_marquee_viewed` fires once per page view, the first time the section is at
 *   least half in view. `reviews_marquee_paused` fires when the button pauses (not on play).
 */

export const REVIEWS_MARQUEE_PAUSED_KEY = 'mm.reviewsMarquee.paused';

const listeners = new Set<() => void>();

function readPaused(): boolean {
  try {
    return window.sessionStorage.getItem(REVIEWS_MARQUEE_PAUSED_KEY) === '1';
  } catch {
    return false;
  }
}

/** In-memory fallback so the button still works for the page view when storage throws. */
let memoryPaused: boolean | null = null;

function getSnapshot(): boolean {
  return memoryPaused ?? readPaused();
}

function writePaused(paused: boolean) {
  memoryPaused = paused;
  try {
    if (paused) window.sessionStorage.setItem(REVIEWS_MARQUEE_PAUSED_KEY, '1');
    else window.sessionStorage.removeItem(REVIEWS_MARQUEE_PAUSED_KEY);
  } catch {
    // Blocked storage: the in-memory value carries this page view.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Test hook: forget the in-memory value between cases. */
export function resetReviewsMarqueePauseForTests() {
  memoryPaused = null;
}

export interface ReviewsMarqueeShellProps {
  page: ReviewsMarqueePageProp;
  cardCount: number;
  rows: 1 | 2;
  /** The section's h2, "From people who use it". */
  heading: string;
  labels: { pause: string; play: string };
  className?: string;
  children: React.ReactNode;
}

export function ReviewsMarqueeShell({
  page,
  cardCount,
  rows,
  heading,
  labels,
  className,
  children,
}: ReviewsMarqueeShellProps) {
  const paused = React.useSyncExternalStore(subscribe, getSnapshot, () => false);
  const ref = React.useRef<HTMLElement>(null);
  const headingId = `reviews-marquee-${React.useId().replace(/:/g, '')}`;
  const viewed = React.useRef(false);

  React.useEffect(() => {
    const node = ref.current;
    if (!node || viewed.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (viewed.current) return;
        if (entries.some((e) => e.isIntersecting && e.intersectionRatio >= 0.5)) {
          viewed.current = true;
          observer.disconnect();
          analytics.track(EVENTS.REVIEWS_MARQUEE_VIEWED, { page, card_count: cardCount, rows });
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [page, cardCount, rows]);

  const toggle = () => {
    const next = !paused;
    writePaused(next);
    if (next) analytics.track(EVENTS.REVIEWS_MARQUEE_PAUSED, { page });
  };

  return (
    <section
      ref={ref}
      aria-labelledby={headingId}
      data-reviews-marquee={page}
      data-marquee-paused={paused ? 'true' : 'false'}
      className={cn('mm-motion-always min-w-0', className)}
    >
      <div className="flex items-center justify-between gap-4">
        <h2
          id={headingId}
          className="text-xl font-semibold tracking-[-0.02em] text-balance text-foreground sm:text-2xl"
        >
          {heading}
        </h2>
        {/* A toggle: the name stays "Pause the reviews" and aria-pressed carries the state;
            the tooltip says what a click does next. */}
        <button
          type="button"
          aria-pressed={paused}
          aria-label={labels.pause}
          title={paused ? labels.play : labels.pause}
          onClick={toggle}
          data-testid="reviews-marquee-pause"
          // MM170: the resume click is a `ui_interaction {action: 'play'}`; the pause is
          // already `reviews_marquee_paused`, so it stays silent here.
          data-track="reviews.marquee"
          data-track-action={paused ? 'play' : 'pause'}
          {...(paused ? {} : { 'data-track-via': EVENTS.REVIEWS_MARQUEE_PAUSED })}
          className="grid size-11 shrink-0 place-items-center rounded-md border border-edge bg-surface-1 text-muted-foreground transition-colors duration-[var(--dur-base)] ease-[var(--ease-instrument)] hover:border-edge-strong hover:text-foreground aria-pressed:border-premium/50 aria-pressed:text-premium"
        >
          {paused ? (
            <Play aria-hidden="true" className="size-4" strokeWidth={1.75} />
          ) : (
            <Pause aria-hidden="true" className="size-4" strokeWidth={1.75} />
          )}
        </button>
      </div>
      {children}
    </section>
  );
}

export default ReviewsMarqueeShell;
