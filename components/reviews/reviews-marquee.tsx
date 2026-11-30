import { Marquee } from '@/components/magicui/marquee';
import { ReviewCard } from '@/components/reviews/review-card';
import { ReviewsMarqueeShell } from '@/components/reviews/reviews-marquee-shell';
import type { ReviewsMarqueePageProp } from '@/lib/analytics/events';
import { getServerT } from '@/lib/i18n/server';
import { reviewCardLabels, reviewToolName } from '@/lib/reviews/card-copy';
import { loadFeaturedReviews, type PublicReview } from '@/lib/reviews/featured';
import { cn } from '@/lib/utils';

/**
 * The public reviews marquee (MM153; design docs/design/REVIEWS.md §4.6, ADR-0022) on Home,
 * /sign-up and /pricing. A server component: the cards are in the prerendered HTML (no client
 * fetch, no layout shift), refreshed with the page every 5 minutes.
 *
 * It renders NOTHING (no heading, no gap) below REVIEWS_MARQUEE_MIN featured reviews, on a 404
 * (REVIEWS_ENABLED off, as in production today), on any other error and on a malformed body.
 * It shows only what the API serves: no review is invented, seeded or mocked here. There is
 * no average, no aggregate score and no review JSON-LD (design D2, §2.4).
 *
 * 8-15 cards: one row. 16 or more: two rows, split by alternating index, the second reversed
 * and offset by half a card. Each row loops in about 40 s per 8 cards, so reading speed stays
 * the same as the list grows.
 */

export const REVIEWS_MARQUEE_MIN = 8;
/** From this many cards the marquee runs two rows. */
export const REVIEWS_MARQUEE_TWO_ROWS = 16;
/** Seconds per loop for every 8 cards in a row. */
const SECONDS_PER_8 = 40;

/** The rows to render: [] below the threshold, one row for 8-15, two (alternating) from 16. */
export function marqueeRows<T>(reviews: readonly T[]): T[][] {
  if (reviews.length < REVIEWS_MARQUEE_MIN) return [];
  if (reviews.length < REVIEWS_MARQUEE_TWO_ROWS) return [[...reviews]];
  return [reviews.filter((_, i) => i % 2 === 0), reviews.filter((_, i) => i % 2 === 1)];
}

/** One loop's length for a row of `count` cards. */
export function marqueeDuration(count: number): string {
  return `${Math.round((count / 8) * SECONDS_PER_8)}s`;
}

export interface ReviewsMarqueeSectionProps {
  reviews: readonly PublicReview[];
  /** Page locale (`en-US`, `ar-SA` ...). */
  locale: string;
  page: ReviewsMarqueePageProp;
  /** Outer spacing from the host page. */
  className?: string;
}

/** The section for an already-loaded list (the fetcher below, tests, the local preview). */
export function ReviewsMarqueeSection({ reviews, locale, page, className }: ReviewsMarqueeSectionProps) {
  const rows = marqueeRows(reviews);
  if (rows.length === 0) return null;
  const t = getServerT('interface', locale);
  const labels = reviewCardLabels(locale);

  return (
    <ReviewsMarqueeShell
      page={page}
      cardCount={reviews.length}
      rows={rows.length as 1 | 2}
      heading={t('interface:reviews.marquee.heading')}
      labels={{ pause: t('interface:reviews.marquee.pause'), play: t('interface:reviews.marquee.play') }}
      className={className}
    >
      {/* Edge fades are a mask to transparent (8% / 92%), never a coloured overlay. */}
      <div className="-mx-4 mt-5 flex flex-col gap-4 [mask-image:linear-gradient(to_right,transparent,#000_8%,#000_92%,transparent)] sm:mx-0">
        {rows.map((row, r) => (
          <Marquee
            key={r}
            as="ul"
            repeat={2}
            pauseOnHover
            reverse={r === 1}
            duration={marqueeDuration(row.length)}
            data-marquee-row={r}
            className={cn(
              'py-1',
              // The second row starts half a card along, so the two rows never line up.
              r === 1 && '[&>:first-child]:-ms-[148px] sm:[&>:first-child]:-ms-[168px]',
            )}
          >
            {row.map((review) => (
              <li key={review.id} className="flex">
                <ReviewCard
                  review={review}
                  labels={labels}
                  toolName={reviewToolName(review.tool, locale)}
                  pageLocale={locale}
                />
              </li>
            ))}
          </Marquee>
        ))}
      </div>
    </ReviewsMarqueeShell>
  );
}

export interface ReviewsMarqueeProps {
  locale: string;
  page: ReviewsMarqueePageProp;
  className?: string;
}

/** Fetches the featured reviews for the page's locale and renders the section, or null. */
export async function ReviewsMarquee({ locale, page, className }: ReviewsMarqueeProps) {
  const data = await loadFeaturedReviews(locale);
  if (!data) return null;
  return <ReviewsMarqueeSection reviews={data.reviews} locale={locale} page={page} className={className} />;
}

export default ReviewsMarquee;
