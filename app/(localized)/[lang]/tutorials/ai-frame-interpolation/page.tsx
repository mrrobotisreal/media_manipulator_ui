import type { Metadata } from 'next';
import { buildMetadata } from '@/lib/metadata';
import { JsonLd, JsonLdBlocks } from '@/components/seo/json-ld';
import AIFrameInterpolationTutorial from '@/views/tutorials/ai-frame-interpolation';
import { resolveLangParam } from '@/lib/i18n/routeLocale';
import { getServerT } from '@/lib/i18n/server';
import { faqPageFromEntries } from '@/lib/seo';

const PATH = '/tutorials/ai-frame-interpolation';

type PageParams = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { lang } = await params;
  return buildMetadata(PATH, resolveLangParam(lang));
}

export default async function Page({ params }: PageParams) {
  const { lang } = await params;
  const locale = resolveLangParam(lang);
  // MM186 (spec §4.5): the FAQPage carries the questions the tutorial shows, in its language.
  const t = getServerT('interface', locale);
  const items = t('tutorialAiFrameInterpolation.faq.items', { returnObjects: true }) as { q: string; a: string }[];
  const faq = faqPageFromEntries(items.map((item) => ({ question: item.q, answer: item.a })));
  return (
    <>
      <JsonLd path={PATH} locale={locale} />
      {faq ? <JsonLdBlocks blocks={[faq]} /> : null}
      <AIFrameInterpolationTutorial locale={locale} />
    </>
  );
}
