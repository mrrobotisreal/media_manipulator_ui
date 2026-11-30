import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import PromoSignupView from '@/views/promo-signup';
import { ReviewsMarquee } from '@/components/reviews/reviews-marquee';
import { loadPublicTiers } from '@/lib/auth/loadTiers';
import { getServerMetadataT } from '@/lib/i18n/server';
import { DEFAULT_OG_IMAGE, SITE_NAME, SITE_ORIGIN } from '@/lib/seo';
import { translatorRobots } from '@/lib/translator/mode';

// MM145: the merch QR / campaign landing page. A conversion page, not content:
// noindex/follow, absent from the sitemap, no ads (decision 1). English only until MM146:
// `proxy.ts` 308s `/<prefix>/sign-up` to `/sign-up` with the query string intact, and the
// notFound() below is the fallback for any non-English segment that still reaches here.
// Metadata is written here rather than through buildMetadata(): getSeoForPath() falls back
// to the 404 entry for paths it does not know.

const CANONICAL = `${SITE_ORIGIN}/sign-up`;

type PageParams = { params: Promise<{ lang: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const t = getServerMetadataT('interface', 'en-US');
  const title = t('interface:promoSignup.metaTitle');
  const description = t('interface:promoSignup.metaDescription');
  return {
    title,
    description,
    alternates: { canonical: CANONICAL },
    robots: translatorRobots({ index: false, follow: true }),
    openGraph: {
      title,
      description,
      url: CANONICAL,
      siteName: SITE_NAME,
      type: 'website',
      images: [{ url: DEFAULT_OG_IMAGE }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [DEFAULT_OG_IMAGE],
    },
  };
}

// Same interval as /pricing: the limits and prices are configuration that changes on
// deploy, and the API serves /api/tiers with a 5-minute cache.
export const revalidate = 300;

export default async function SignUpPage({ params }: PageParams) {
  const { lang } = await params;
  if (lang !== 'en') notFound();
  const data = await loadPublicTiers(revalidate);
  return (
    <PromoSignupView
      data={data && data.tiers?.length ? data : null}
      reviews={<ReviewsMarquee locale="en-US" page="sign_up" className="border-t border-edge py-12 sm:py-16" />}
    />
  );
}
