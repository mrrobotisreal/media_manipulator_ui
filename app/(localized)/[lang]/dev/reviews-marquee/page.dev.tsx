import type { Metadata } from 'next';

import { ReviewsMarqueeSection } from '@/components/reviews/reviews-marquee';
import { fixtureReviews } from '@/components/reviews/reviews.fixtures';
import { resolveLangParam } from '@/lib/i18n/routeLocale';

/**
 * LOCAL PREVIEW ONLY (MM153). `.dev.tsx` is a page extension only under `next dev`
 * (next.config.ts `PAGE_EXTENSIONS`), so this route does not exist in a production build:
 * `next build` never compiles it and the deployed site 404s on /dev/reviews-marquee.
 *
 * It renders the reviews marquee from TEST FIXTURES (components/reviews/reviews.fixtures.ts)
 * so the layout can be checked before 8 real reviews are featured. `?count=` picks how many
 * (default 8; 16 shows two rows).
 */
export const metadata: Metadata = { title: 'Reviews marquee preview (fixtures)', robots: { index: false, follow: false } };

type Props = { params: Promise<{ lang: string }>; searchParams: Promise<{ count?: string }> };

export default async function ReviewsMarqueePreview({ params, searchParams }: Props) {
  const { lang } = await params;
  const { count } = await searchParams;
  const locale = resolveLangParam(lang);
  const n = Math.min(48, Math.max(0, Number.parseInt(count ?? '8', 10) || 0));
  return (
    <div className="container mx-auto max-w-[1100px] px-4 py-12">
      <p className="mb-8 text-sm text-muted-foreground">
        Local preview with {n} test fixtures. Not a production route.
      </p>
      <ReviewsMarqueeSection reviews={fixtureReviews(n)} locale={locale} page="home" />
    </div>
  );
}
