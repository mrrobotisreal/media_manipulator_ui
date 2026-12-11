import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buildToolMetadata } from '@/lib/metadata';
import { ToolJsonLd } from '@/components/seo/tool-json-ld';
import ToolLandingPage from '@/components/tools/tool-landing-page';
import VideoRestoreHostClient from '@/components/video-restore/video-restore-host-client';
import { RestorationLimitsLine } from '@/components/restoration/restoration-limits-line';
import { getLocalizedToolBySlug } from '@/i18n/toolPageContent';
import { resolveLangParam } from '@/lib/i18n/routeLocale';
import { getServerT } from '@/lib/i18n/server';
import { loadRestoreCapabilities } from '@/lib/loadRestoreCapabilities';
import { restorationLimitsFacts } from '@/lib/restoreFeatureCopy';

type PageParams = { params: Promise<{ lang: string }> };

// Dedicated static route for AI Video Restoration: the SEO copy from the
// toolPages entry server-renders as usual, but the interactive panel is the
// custom restoration island instead of the generic embedded converter —
// exactly the content-studio pattern. app/tools/[slug]/page.tsx excludes this
// slug so this route owns the URL.
export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { lang } = await params;
  return buildToolMetadata('ai-video-restoration', resolveLangParam(lang));
}

export default async function AiVideoRestorationRoute({ params }: PageParams) {
  const { lang } = await params;
  const locale = resolveLangParam(lang);
  // MM86: the localized entry (English where the locale has no override).
  const tool = getLocalizedToolBySlug('ai-video-restoration', locale);
  if (!tool) notFound();
  // MM194 decision 4: the limits in one line at the top, from the capabilities response (ISR).
  // Switched off on the server: no line (the panel says the tool is unavailable).
  const t = getServerT('interface', locale);
  const facts = restorationLimitsFacts(await loadRestoreCapabilities(), t, locale);

  return (
    <>
      <ToolJsonLd tool={tool} locale={locale} />
      <ToolLandingPage
        tool={tool}
        panel={<VideoRestoreHostClient />}
        locale={locale}
        headerExtra={facts ? <RestorationLimitsLine facts={facts} label={t('interface:restorationFeature.limits.label')} /> : null}
      />
    </>
  );
}
