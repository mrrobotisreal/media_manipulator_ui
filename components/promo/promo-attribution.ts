'use client';

import { readLandingTouch, resolveUTM } from '@/lib/analytics/attribution';

/**
 * The campaign and item a /sign-up event reports (MM145 decision 5), from the resolved
 * landing touch: the URL's own UTM or `?m=`, else the stored touch within 30 days.
 * `item` is utm_content (the merch item for QR scans).
 */
export interface PromoAttribution {
  campaign?: string;
  item?: string;
  has_attribution: boolean;
}

export function promoAttribution(): PromoAttribution {
  try {
    const utm = resolveUTM() ?? readLandingTouch()?.utm;
    if (!utm) return { has_attribution: false };
    const out: PromoAttribution = { has_attribution: true };
    if (utm.campaign) out.campaign = utm.campaign;
    if (utm.content) out.item = utm.content;
    return out;
  } catch {
    return { has_attribution: false };
  }
}

/** campaign/item only, for the events that carry them optionally. */
export function promoCampaignProps(): { campaign?: string; item?: string } {
  const { campaign, item } = promoAttribution();
  return { ...(campaign ? { campaign } : {}), ...(item ? { item } : {}) };
}
