import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buildToolMetadata } from '@/lib/metadata';
import { ToolJsonLd } from '@/components/seo/tool-json-ld';
import ToolLandingPage from '@/components/tools/tool-landing-page';
import MotionLauncher from '@/components/vector/landing/recent-projects';
import { MotionBetaChip, MotionExamples, MotionGuide, MotionPlans } from '@/components/vector/landing/motion-landing';
import { getLocalizedToolBySlug } from '@/i18n/toolPageContent';
import { getLocaleDef } from '@/i18n/locales';
import { loadPublicTiers } from '@/lib/auth/loadTiers';
import { resolveLangParam } from '@/lib/i18n/routeLocale';
import { getServerT } from '@/lib/i18n/server';
import { MOTION_BRAND } from '@/lib/vector/brand';

// MM48: Motion's public landing page. The editor itself is the chromeless
// /motion/[projectId] route (no ads, noindex); this page is a normal localized,
// indexable tool page (`/tools/motion`) with original copy, a guide, the plan
// table and a FAQ. MM188: the H1 carries the "Beta" chip (Motion is in beta and
// open to everyone; there is no feature switch).
// The plan table comes from GET /api/tiers, revalidated like /pricing.
// MM196: six live examples (the templates, exported as animated SVG on the server) sit
// between the launcher and the plan table, below the first screen. The page root carries
// `.mm-motion-always`: everything here animates whatever the reduced-motion setting says.
export const revalidate = 300;

type PageParams = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { lang } = await params;
  return buildToolMetadata('motion', resolveLangParam(lang));
}

export default async function MotionToolRoute({ params }: PageParams) {
  const { lang } = await params;
  const locale = resolveLangParam(lang);
  const tool = getLocalizedToolBySlug('motion', locale);
  if (!tool) notFound();
  const t = getServerT('interface', locale);
  const tiers = await loadPublicTiers(revalidate);
  const k = 'motionPage.launcher';
  const brand = { values: { brand: MOTION_BRAND } };

  return (
    <div dir={getLocaleDef(locale)?.dir ?? 'ltr'} className="mm-motion-always" data-testid="motion-page">
      <ToolJsonLd tool={tool} locale={locale} />
      <ToolLandingPage
        tool={tool}
        locale={locale}
        titleBadge={<MotionBetaChip locale={locale} />}
        beforeIntroExtra={<MotionGuide locale={locale} />}
        panel={
          <MotionLauncher
            locale={locale}
            labels={{
              open: t(`${k}.open`, brand),
              openHint: t(`${k}.openHint`),
              recentTitle: t(`${k}.recentTitle`),
              sourceAccount: t(`${k}.sourceAccount`),
              sourceBrowser: t(`${k}.sourceBrowser`),
              loading: t(`${k}.loading`),
              empty: t(`${k}.empty`),
              error: t(`${k}.error`),
              untitled: t('vector.untitled'),
              edited: t(`${k}.edited`),
            }}
          />
        }
        afterPanelExtra={
          <>
            <MotionExamples data={tiers} locale={locale} />
            <MotionPlans data={tiers} locale={locale} />
          </>
        }
      />
    </div>
  );
}
