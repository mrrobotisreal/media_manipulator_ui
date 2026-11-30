import { analytics } from '@/lib/analytics';
import type { EventName, PropsFor } from '@/lib/analytics/events';
import { getConsentDetails } from '@/lib/consent/state';

type ReviewEvent =
  | 'review_prompt_shown'
  | 'review_prompt_dismissed'
  | 'review_star_selected'
  | 'review_submitted'
  | 'review_abandoned'
  | 'review_deleted'
  | 'review_help_clicked';

/** The chromeless editors that never show a consent bar (their own trackers gate the same way). */
const isChromelessEditor = () => {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname;
  return p === '/photo' || p.startsWith('/photo/') || p === '/motion' || p.startsWith('/motion/');
};

/**
 * Emits one of the MM151 review events (design REVIEWS.md §7). On the site the SDK applies the
 * consent gate itself; inside Aperture and Motion, which mount no consent bar, an event is sent
 * only with a granted analytics decision, exactly like `photoTracker` / `vectorTracker`.
 * Payloads carry buckets and choices only: never the review text, never a name.
 */
export function trackReview<E extends ReviewEvent & EventName>(name: E, props: PropsFor<E>): void {
  if (isChromelessEditor()) {
    try {
      if (getConsentDetails().analytics !== 'granted') return;
    } catch {
      return;
    }
  }
  analytics.track(name, props, { feature: 'reviews' });
}
