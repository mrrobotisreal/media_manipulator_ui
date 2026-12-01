import { analytics } from '@/lib/analytics';
import type { PropsFor } from '@/lib/analytics/events';
import { getConsentDetails } from '@/lib/consent/state';

type FeedbackEvent = 'result_feedback_given' | 'result_feedback_detailed' | 'general_feedback_opened' | 'general_feedback_sent';

/** The chromeless editors that never show a consent bar (their own trackers gate the same way). */
const isChromelessEditor = () => {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname;
  return p === '/photo' || p.startsWith('/photo/') || p === '/motion' || p.startsWith('/motion/');
};

/**
 * Emits one of the MM166 feedback events (design TOOL_FEEDBACK.md §6), like `trackReview`: on
 * the site the SDK applies the consent gate itself; inside Aperture and Motion, which mount no
 * consent bar, an event is sent only with a granted analytics decision. `toolSlug` is the
 * event's `tool_slug` context (the catalog requires it on `result_feedback_given`).
 */
export function trackFeedback<E extends FeedbackEvent>(name: E, props: PropsFor<E>, toolSlug?: string | null): void {
  if (isChromelessEditor()) {
    try {
      if (getConsentDetails().analytics !== 'granted') return;
    } catch {
      return;
    }
  }
  analytics.track(name, props, { feature: 'feedback', ...(toolSlug !== undefined ? { tool_slug: toolSlug } : {}) });
}
