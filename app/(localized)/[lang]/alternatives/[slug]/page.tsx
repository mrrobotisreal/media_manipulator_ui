import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import AlternativeView from '@/views/alternative';
import { JsonLdBlocks } from '@/components/seo/json-ld';
import { ALTERNATIVE_PAGES, getAlternativePage } from '@/content/alternatives';
import { TOOL_PAGES } from '@/content/toolPages';
import { loadPublicTiers } from '@/lib/auth/loadTiers';
import type { LiveContext } from '@/lib/alternatives/live';
import { alternativeJsonLd, alternativeMetadata } from '@/lib/alternatives/seo';

// MM175: `/alternatives/<slug>`, one comparison page per entry of content/alternatives.ts.
// English only: proxy.ts 308s `/<locale>/alternatives/...` to the English address, and the
// notFound() below covers any non-English segment that still reaches here. An unknown slug is
// a 404 (dynamicParams = false). There is no `/alternatives` index page.
//
// While an entry is `reviewed: false` (Mitch has not read it yet) the page is
// `noindex, follow`, emits no structured data, is absent from the sitemap and no indexable
// page links to it (lib/alternatives/seo.ts, app/sitemap.ts, the tool page).

type PageParams = { params: Promise<{ lang: string; slug: string }> };

/**
 * Every slug under every language segment, like /[lang]/tools/[slug] and /[lang]/sign-up. The page is
 * English-only (the proxy 308s /<locale>/alternatives/<slug> to the unprefixed address), so the
 * non-English renders are 404s. Returning [] for those parents instead would hand Next params with
 * no slug, and then it prerenders nothing at all, English included, which with dynamicParams =
 * false means a 404 on the live English page.
 */
export function generateStaticParams() {
  return ALTERNATIVE_PAGES.map((page) => ({ slug: page.slug }));
}

export const dynamicParams = false;

// Same interval as /pricing: our limits and prices are configuration that changes on deploy,
// and the API serves /api/tiers with a 5-minute cache.
export const revalidate = 300;

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { lang, slug } = await params;
  const page = getAlternativePage(slug);
  if (!page || lang !== 'en') return {};
  return alternativeMetadata(page);
}

export default async function AlternativePageRoute({ params }: PageParams) {
  const { lang, slug } = await params;
  if (lang !== 'en') notFound();
  const page = getAlternativePage(slug);
  if (!page) notFound();
  const tool = TOOL_PAGES.find((t) => t.slug === page.toolSlug);
  const data = await loadPublicTiers(revalidate);
  const ctx: LiveContext = {
    tiers: data && data.tiers?.length ? data : null,
    inputFormats: tool?.supportedFormats?.supportedInputFormats ?? [],
  };
  return (
    <>
      <JsonLdBlocks blocks={alternativeJsonLd(page, ctx)} />
      <AlternativeView page={page} ctx={ctx} />
    </>
  );
}
