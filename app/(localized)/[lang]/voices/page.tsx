import type { Metadata } from 'next';

import { JsonLdBlocks } from '@/components/seo/json-ld';
import VoicesPage from '@/views/voices';
import { VOICES } from '@/content/voices';
import { localizeHref } from '@/i18n/locales';
import { resolveLangParam } from '@/lib/i18n/routeLocale';
import { getServerMetadataT } from '@/lib/i18n/server';
import { loadPublicFeatures } from '@/lib/auth/loadTiers';
import { localeIndexing } from '@/lib/metadata';
import { DEFAULT_OG_IMAGE, SITE_NAME, SITE_ORIGIN, type JsonLd } from '@/lib/seo';

// Metadata is written here, like /pricing's: lib/seo.ts's map falls back to the
// noindex 404 entry for any path it does not know. The <title> reuses the page's
// own localized heading; the description has its own key (MM186: the visible
// intro is longer than a search result shows).
//
// MM207: while the voice tools are switched on (GET /api/features `voices`), the page leads
// with them, and its title, description and H1 say so (`voices.toolsFirst.*`). Off, or with
// the API unreachable or older than the switch, it keeps the showcase-first page and its
// title. Read with ISR: VOICES_ENABLED changes with an API restart, not per request.
type PageParams = { params: Promise<{ lang: string }> };

/** Seconds between re-reads of the voices switch. */
const FEATURES_REVALIDATE = 3600;

const voiceToolsOn = async () => (await loadPublicFeatures(FEATURES_REVALIDATE))?.voices === true;

const canonicalFor = (locale: string) => {
  const path = localizeHref('/voices', locale);
  return `${SITE_ORIGIN}${path}`;
};

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { lang } = await params;
  const locale = resolveLangParam(lang);
  const t = getServerMetadataT('interface', locale);
  const key = (await voiceToolsOn()) ? 'voices.toolsFirst' : 'voices';
  const title = `${t(`interface:${key}.title`)} — ${SITE_NAME}`;
  const description = t(`interface:${key}.metaDesc`);
  const canonical = canonicalFor(locale);
  // MM86: public (translated + reviewed) locales only; others are noindex with no hreflang.
  const indexing = localeIndexing('/voices', locale);

  return {
    title,
    description,
    alternates: { canonical, languages: indexing.languages },
    robots: indexing.robots,
    openGraph: { title, description, url: canonical, siteName: SITE_NAME, type: 'website', images: [{ url: DEFAULT_OG_IMAGE }] },
    twitter: { card: 'summary_large_image', title, description, images: [DEFAULT_OG_IMAGE] },
  };
}

/** Ties both voices to their creator for search engines and LLMs. */
function voicesJsonLd(locale: string): JsonLd[] {
  const person = {
    '@type': 'Person',
    name: 'Mitchell Wintrow',
    url: 'https://www.winapps.io',
    sameAs: ['https://www.winapps.io/about', 'https://www.linkedin.com/in/mitchell-wintrow/', 'https://github.com/mrrobotisreal'],
  };
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'Mitchell Wintrow’s ElevenLabs voices',
      url: canonicalFor(locale),
      author: person,
      hasPart: VOICES.map((voice) => ({
        '@type': 'CreativeWork',
        name: `${voice.name} (ElevenLabs voice)`,
        url: voice.elevenLabsUrl,
        creator: person,
        audio: voice.renditions.map((r) => ({
          '@type': 'AudioObject',
          contentUrl: `${SITE_ORIGIN}${r.sources[0].src}`,
          encodingFormat: 'audio/webm',
          inLanguage: r.lang,
          duration: `PT${Math.floor(r.durationSeconds / 60)}M${r.durationSeconds % 60}S`,
        })),
      })),
    },
  ];
}

export default async function Voices({ params }: PageParams) {
  const { lang } = await params;
  const locale = resolveLangParam(lang);
  const toolsFirst = await voiceToolsOn();
  return (
    <>
      <JsonLdBlocks blocks={voicesJsonLd(locale)} />
      <VoicesPage locale={locale} toolsFirst={toolsFirst} />
    </>
  );
}
