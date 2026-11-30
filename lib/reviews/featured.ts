// MM153: the server-side read of the public featured reviews (GET /api/reviews/featured),
// for the reviews marquee on Home, /sign-up and /pricing.
//
// Contract (media_manipulator_api/internal/handlers/reviews.go, MM149):
//   200 {"reviews": PublicReview[], "total_featured": N}   Cache-Control: public, s-maxage=300
//   404 while REVIEWS_ENABLED is off (the route is not mounted), 503 when the store is down.
//
// Returns null instead of throwing, exactly like lib/auth/loadTiers.ts: the API being off or
// unreachable during a build or a revalidation must hide one section, never fail the page.
// Every row is validated; a malformed row is dropped rather than rendered half-empty. This
// module only reads what the API serves: no review is ever written, seeded or mocked here.

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || 'https://api.media-manipulator.com/api'
).replace(/\/$/, '');

/** Cards the marquee asks for (the API default; its cap is 48). */
export const REVIEWS_FEATURED_LIMIT = 24;
/** Seconds between revalidations; the API caches the same 5 minutes. */
export const REVIEWS_FEATURED_REVALIDATE = 300;

/** Plan at the time of the review (`tier_at_submit`; operator is stored as the account plan). */
export type ReviewTier = 'free' | 'premium' | 'pro';

/** One marquee card, exactly the API's PublicReview. `display_name: null` = Anonymous. */
export interface PublicReview {
  id: string;
  rating: number;
  body: string;
  locale: string;
  tool: string | null;
  display_name: string | null;
  role: string | null;
  tier: ReviewTier;
  created_at: string;
}

export interface FeaturedReviews {
  reviews: PublicReview[];
  total_featured: number;
}

const TIERS: ReadonlySet<string> = new Set<ReviewTier>(['free', 'premium', 'pro']);

const optionalString = (v: unknown): v is string | null => v === null || typeof v === 'string';

export function isPublicReview(v: unknown): v is PublicReview {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    r.id !== '' &&
    typeof r.rating === 'number' &&
    Number.isInteger(r.rating) &&
    r.rating >= 1 &&
    r.rating <= 5 &&
    typeof r.body === 'string' &&
    r.body.trim() !== '' &&
    typeof r.locale === 'string' &&
    optionalString(r.tool) &&
    optionalString(r.display_name) &&
    optionalString(r.role) &&
    typeof r.tier === 'string' &&
    TIERS.has(r.tier) &&
    typeof r.created_at === 'string' &&
    !Number.isNaN(Date.parse(r.created_at))
  );
}

/** Parses a featured response body; null when the envelope itself is wrong. */
export function parseFeatured(body: unknown): FeaturedReviews | null {
  if (!body || typeof body !== 'object') return null;
  const { reviews, total_featured } = body as Record<string, unknown>;
  if (!Array.isArray(reviews)) return null;
  return {
    reviews: reviews.filter(isPublicReview),
    total_featured: typeof total_featured === 'number' ? total_featured : 0,
  };
}

/** The API's locale form: lower case, hyphenated (`en-US` -> `en-us`). */
export function apiReviewLocale(locale: string): string {
  return locale.trim().replace(/_/g, '-').toLowerCase();
}

/**
 * GET /api/reviews/featured?locale=&limit= with `next: { revalidate }` (ISR, the same
 * interval as the pages that render it). Null on a 404 (feature off), any other non-2xx, a
 * network error or a malformed body.
 */
export async function loadFeaturedReviews(
  locale: string,
  limit: number = REVIEWS_FEATURED_LIMIT,
): Promise<FeaturedReviews | null> {
  const query = new URLSearchParams({ locale: apiReviewLocale(locale), limit: String(limit) });
  try {
    const response = await fetch(`${API_BASE}/reviews/featured?${query}`, {
      next: { revalidate: REVIEWS_FEATURED_REVALIDATE },
    });
    if (!response.ok) return null;
    return parseFeatured(await response.json());
  } catch {
    return null;
  }
}
