// MM175: head tags and structured data of a comparison page (`/alternatives/<slug>`).
//
// A page is indexable only once Mitch has reviewed it (`reviewed: true` in
// content/alternatives.ts). Until then it is `noindex, follow` and carries no structured data.
// Written here rather than through buildMetadata(): getSeoForPath() falls back to the 404 entry
// for paths it does not know.

import type { Metadata } from 'next';

import { alternativePath, paraCopy, type AlternativePage } from '@/content/alternatives';
import { resolveCopy, type LiveContext } from '@/lib/alternatives/live';
import { DEFAULT_OG_IMAGE, SITE_NAME, SITE_ORIGIN, type JsonLd } from '@/lib/seo';
import { translatorRobots } from '@/lib/translator/mode';

export function alternativeCanonical(page: AlternativePage): string {
  return `${SITE_ORIGIN}${alternativePath(page.slug)}`;
}

/** `index, follow` once reviewed, else `noindex, follow` (translator deployments: their own rule). */
export function alternativeRobots(page: AlternativePage) {
  return translatorRobots(page.reviewed ? { index: true, follow: true } : { index: false, follow: true });
}

/** English only, so no hreflang alternates in either state. */
export function alternativeMetadata(page: AlternativePage): Metadata {
  const canonical = alternativeCanonical(page);
  return {
    title: page.metaTitle,
    description: page.metaDescription,
    alternates: { canonical },
    robots: alternativeRobots(page),
    openGraph: {
      title: page.metaTitle,
      description: page.metaDescription,
      url: canonical,
      siteName: SITE_NAME,
      type: 'article',
      images: [{ url: DEFAULT_OG_IMAGE }],
    },
    twitter: {
      card: 'summary_large_image',
      title: page.metaTitle,
      description: page.metaDescription,
      images: [DEFAULT_OG_IMAGE],
    },
  };
}

/** FAQPage structured data for a reviewed page, with the live numbers filled in; none before. */
export function alternativeJsonLd(page: AlternativePage, ctx: LiveContext): JsonLd[] {
  if (!page.reviewed) return [];
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: page.faq.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: resolveCopy(paraCopy(item.answer), ctx) },
      })),
    },
  ];
}
