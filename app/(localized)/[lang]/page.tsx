import type { Metadata } from 'next';
import { buildMetadata } from '@/lib/metadata';
import { JsonLd } from '@/components/seo/json-ld';
import { AppWaitlistNote } from '@/components/app-waitlist/app-waitlist-note';
import HomeContent from '@/components/home/home-content';
import { ReviewsMarquee } from '@/components/reviews/reviews-marquee';
import VoiceShowcaseSection from '@/components/voices/voice-showcase-section';
import FileConverterApp from '@/views/file-converter-app';
import { resolveLangParam } from '@/lib/i18n/routeLocale';

type PageParams = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { lang } = await params;
  return buildMetadata('/', resolveLangParam(lang));
}

export default async function HomePage({ params }: PageParams) {
  const { lang } = await params;
  const locale = resolveLangParam(lang);
  return (
    <>
      <JsonLd path="/" locale={locale} />
      <FileConverterApp />
      {/* MM180: the app is coming; server-rendered sentence, client form. */}
      <AppWaitlistNote locale={locale} />
      {/* Server-rendered, so this prose is in the crawlable HTML rather than
          behind the client island above. */}
      <HomeContent locale={locale} reviews={<ReviewsMarquee locale={locale} page="home" />} />
      <div className="mm-motion-always mx-auto max-w-[1600px] px-4 pb-12">
        <VoiceShowcaseSection locale={locale} variant="home" />
      </div>
    </>
  );
}
