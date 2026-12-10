import { Suspense } from 'react';
import type { Metadata } from 'next';

import { ConsentScreen, type ConsentCopy } from '@/components/connector/consent-screen';
import { localizeHref } from '@/i18n/locales';
import { getServerMetadataT, getServerT } from '@/lib/i18n/server';
import { resolveLangParam } from '@/lib/i18n/routeLocale';
import { SITE_NAME } from '@/lib/seo';

type PageParams = { params: Promise<{ lang: string }> };

// MM208: the AI app connector's consent page (ticket decision 3). The API's OAuth server sends
// the browser here with ?session=; nothing links to it. noindex, no canonical, not in the
// sitemap, robots.txt or Medi's knowledge, and no ad loads (ads only load on review-allowlisted
// /tools/<slug> pages, lib/adsenseConfig.ts). The shell is prerendered per locale; the island
// reads ?session= under Suspense.
export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { lang } = await params;
  const t = getServerMetadataT('interface', resolveLangParam(lang));
  return {
    title: `${t('interface:connect.metaTitle')} — ${SITE_NAME}`,
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

export default async function ConnectAuthorize({ params }: PageParams) {
  const { lang } = await params;
  const locale = resolveLangParam(lang);
  const t = getServerT('interface', locale);
  const copy = t('interface:connect', { returnObjects: true }) as unknown as ConsentCopy;
  return (
    <div className="container mx-auto flex min-h-[60vh] max-w-[1100px] items-start justify-center px-4 py-12 md:py-20">
      <Suspense fallback={null}>
        <ConsentScreen copy={copy} privacyHref={localizeHref('/privacy-policy', locale)} />
      </Suspense>
    </div>
  );
}
