import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buildToolMetadata } from '@/lib/metadata';
import { ToolJsonLd } from '@/components/seo/tool-json-ld';
import ToolLandingPage from '@/components/tools/tool-landing-page';
import RecorderHostClient from '@/components/recorder/recorder-host-client';
import { getLocalizedToolBySlug } from '@/i18n/toolPageContent';
import { resolveLangParam } from '@/lib/i18n/routeLocale';

type PageParams = { params: Promise<{ lang: string }> };

// MM203: the recorder (screen, camera or microphone, `?mode=`). The copy comes from the
// toolPages entry as usual; the panel is the recorder island instead of the converter.
// The slug is not in the review allowlist, so the page is `noindex, nofollow` and out of
// the sitemap until Mitch has read it. app/tools/[slug]/page.tsx excludes this slug.
export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { lang } = await params;
  return buildToolMetadata('recorder', resolveLangParam(lang));
}

export default async function RecorderRoute({ params }: PageParams) {
  const { lang } = await params;
  const locale = resolveLangParam(lang);
  const tool = getLocalizedToolBySlug('recorder', locale);
  if (!tool) notFound();

  return (
    <>
      <ToolJsonLd tool={tool} locale={locale} />
      <ToolLandingPage tool={tool} panel={<RecorderHostClient />} locale={locale} />
    </>
  );
}
