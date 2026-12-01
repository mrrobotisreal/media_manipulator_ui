// MM153: everything a ReviewCard reads from i18n and the tool registry, resolved on the
// server so the card itself stays a plain presentational component (MM151 renders the same
// card inside the client account tab and passes its own labels).
//
// SERVER ONLY in practice: it reads getServerT (every locale's shards) and the tool page
// registry. Import it from server components only.

import type { ReviewCardLabels } from '@/components/reviews/review-card';
import { TOOL_PAGE_MAP } from '@/content/toolPages';
import { getLocalizedToolBySlug } from '@/i18n/toolPageContent';
import { getServerT } from '@/lib/i18n/server';
import { SITE_NAME } from '@/lib/seo';

import { REVIEW_TOOL_SLUGS } from './toolSlugs';

// MM166: the id -> slug table lives in the client-safe ./toolSlugs (tool feedback's reason
// families read it in the browser); re-exported here for the card and its tests.
export { REVIEW_TOOL_SLUGS };

/** The /tools slug for a review's `tool`: a mapped API id, or a value that already is a slug. */
export function reviewToolSlug(tool: string | null | undefined): string | null {
  if (!tool) return null;
  const id = tool.trim().toLowerCase();
  const mapped = REVIEW_TOOL_SLUGS[id];
  if (mapped) return mapped;
  // A client may attach the page slug (`compress-image`) or its underscored form.
  const slug = id.replace(/_/g, '-');
  return TOOL_PAGE_MAP[slug] ? slug : null;
}

/** "Used {name}": the tool page's localized name, or the site name for a site-wide review. */
export function reviewToolName(tool: string | null | undefined, locale: string): string {
  const slug = reviewToolSlug(tool);
  const page = slug ? getLocalizedToolBySlug(slug, locale) : undefined;
  return page?.name || SITE_NAME;
}

/** The card's strings for one page locale. */
export function reviewCardLabels(locale: string): ReviewCardLabels {
  const t = getServerT('interface', locale);
  return {
    stars: t('interface:reviews.card.stars'),
    anonymous: t('interface:reviews.card.anonymous'),
    used: t('interface:reviews.card.used'),
    language: t('interface:reviews.card.language'),
    plan: {
      premium: t('interface:pricing.tier.premium'),
      pro: t('interface:pricing.tier.pro'),
    },
  };
}
