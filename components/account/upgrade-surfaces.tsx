'use client';

import * as React from 'react';
import { toast } from 'sonner';

import { analytics, EVENTS } from '@/lib/analytics';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useUpgradeAction } from '@/lib/billing/useUpgradeAction';
import { isPaidTier } from '@/lib/auth/accountApi';
import { useLocalization } from '@/i18n/useLocalization';
import { spendPostResultSlot } from '@/lib/prompts/postResultSlot';

/**
 * §4.9's quiet upgrade surfaces. Tone target is Linear, not a mobile game.
 *
 * The rules these follow, and the reason each exists:
 *   - Nothing blocks a task in progress.
 *   - Nothing counts down, delays, or pretends to be urgent.
 *   - Every prompt states the caller's ACTUAL current limit, read from the
 *     server, rather than a number written into copy.
 *   - The post-conversion nudge fires at most once per browser session, and
 *     only after a download that actually succeeded.
 */

/*
 * One nudge per browser session, so every tool shares the budget. MM151: the budget is the
 * post-result slot (lib/prompts/postResultSlot.ts) the review ask shares. When the server says
 * this account may be asked for a review, the review strip reserves the slot first and the
 * nudge stays silent that session (design REVIEWS.md §3.4). Blocked storage still means
 * silence: erring toward silence is the right failure for a prompt.
 */

/**
 * Returns a callback to run after a successful download.
 *
 * A toast, not a modal: the visitor has just finished a task and is probably
 * leaving, so interrupting them would be pure friction. Paid users are
 * never nudged: the nudge sells Premium, and Pro is not a download upsell.
 */
export function useUpgradeNudge(): () => void {
  const auth = useAuth();
  const { t } = useLocalization(['interface']);
  const upgrade = useUpgradeAction('post_download');

  return React.useCallback(() => {
    if (!auth || isPaidTier(auth.tier) || !upgrade.visible) return;
    if (!spendPostResultSlot('upgrade')) return;

    const body =
      auth.tier === 'anonymous'
        ? t('interface:upgradeSurfaces.nudgeBodyFree')
        : t('interface:upgradeSurfaces.nudgeBodyPremium');

    // The nudge SHOWN is tracked separately from the nudge clicked, and both matter: the
    // pair is the click-through rate of the one upsell prompt this product shows
    // unprompted. Without the `shown` event the click count has no denominator, and a
    // once-per-session prompt cannot be inferred from page views.
    analytics.track(EVENTS.FEATURE_USED, { feature: 'upgrade_nudge', action: 'shown' });

    toast(t('interface:upgradeSurfaces.nudgeTitle'), {
      description: body,
      action: {
        label: t('interface:upgradeSurfaces.nudgeAction'),
        onClick: upgrade.run,
      },
    });
  }, [auth, t, upgrade.run, upgrade.visible]);
}
