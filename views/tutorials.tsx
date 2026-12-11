import React from 'react';
import Link from 'next/link';
import { Aperture, Bot, Music, Image as ImageIcon, Spline, Video as VideoIcon } from 'lucide-react';
import { PHOTO_BRAND } from '@/lib/photo/brand';
import { getServerT } from '@/lib/i18n/server';
import { localizeHref } from '@/i18n/locales';
import { Panel } from '@/components/darkroom/panel';
import { PageFaq } from '@/components/page-faq';
import { TUTORIAL_DATES } from '@/content/pageDates';
import { TUTORIAL_GOALS, TUTORIAL_INDEX, tutorialBrandValues, type TutorialGoal, type TutorialIndexEntry } from '@/content/tutorialIndex';
import { formatArticleDate } from '@/components/articles/article-byline';
import { InteractiveHoverLink } from '@/components/magicui/interactive-hover-button';
import { MagicCard } from '@/components/magicui/magic-card';
import { TutorialsNewestFrame } from '@/components/tutorials/newest-frame';
import { Breadcrumbs } from '@/components/seo/breadcrumbs';

const GOAL_ICONS: Record<TutorialGoal, React.ReactNode> = {
  files: <ImageIcon className="w-7 h-7 text-premium" />,
  video: <VideoIcon className="w-7 h-7 text-data" />,
  photo: <Aperture className="w-7 h-7 text-data" />,
  audio: <Music className="w-7 h-7 text-primary" />,
  motion: <Spline className="w-7 h-7 text-data" />,
  assistant: <Bot className="w-7 h-7 text-data" />,
};

const NEWEST_COUNT = 4;
/** The "Read tutorial →" string ends in its own arrow; the hover link draws one, so drop the glyph. */
const stripArrow = (label: string) => label.replace(/\s*[→←]\s*$/u, '');
const brand = { values: { brand: PHOTO_BRAND } };

/**
 * The tutorials index. Both the "newest" strip and the goal groups are built from `TUTORIAL_INDEX` and
 * `TUTORIAL_DATES`, so publishing a tutorial adds it here with no edit to this file.
 *
 * MM157 (Magic UI, same rules as MM148/MM155/MM156): the "Newest" panel is the one focal moment
 * (`TutorialsNewestFrame`: teal Backlight + a lazy teal Border Beam after idle, so `motion` stays out
 * of the first load). Every tutorial card gets a quiet teal Magic Card spotlight on hover and on focus
 * inside, and its "Read" link is an `InteractiveHoverLink tone="quiet"`. The closing CTAs are interactive
 * hover links (1 primary, 1 quiet). No Animated Shiny Text: the goal sections have no kicker or eyebrow,
 * and none is added. The root carries `.mm-motion-always`.
 */
const TutorialsPage: React.FC<{ locale?: string }> = ({ locale }) => {
  const t = getServerT('interface', locale);
  const loc = locale ?? 'en-US';

  // MM170: the heatmap label, from the route (never translated text).
  const trackSlug = (e: TutorialIndexEntry) => e.path.replace(/^\/tutorials\//, '').replace(/\//g, '-');
  const card = (e: TutorialIndexEntry, withDate: boolean) => (
    <MagicCard key={e.path} asChild tone="data" strength="quiet" gradientSize={300} className="rounded-md">
      <Panel level="2" muted as="article" className="lg:p-6 transition-shadow">
      <h3 className="text-xl font-semibold mb-2 text-card-foreground hover:text-data">
        <Link href={localizeHref(e.path, loc)} data-track={`tutorials.card:${trackSlug(e)}`}>{t(`tutorials.tutorials.${e.key}.title`, { values: tutorialBrandValues(e.key) })}</Link>
      </h3>
      <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground mb-3">
        <span>{t(`tutorials.tutorials.${e.key}.readTime`)}</span>
        {withDate ? (
          <time dateTime={TUTORIAL_DATES[e.path].datePublished}>
            {t('tutorials.atLink', { values: { date: formatArticleDate(TUTORIAL_DATES[e.path].datePublished, loc) } })}
          </time>
        ) : null}
      </div>
      <p className="text-muted-foreground mb-4">{t(`tutorials.tutorials.${e.key}.excerpt`, { values: tutorialBrandValues(e.key) })}</p>
      <InteractiveHoverLink tone="quiet" href={localizeHref(e.path, loc)} className="h-9 px-4" data-track={`tutorials.read:${trackSlug(e)}`}>
        {stripArrow(t('tutorials.readTutorial'))}
      </InteractiveHoverLink>
      </Panel>
    </MagicCard>
  );

  const newest = [...TUTORIAL_INDEX]
    .sort((a, b) => TUTORIAL_DATES[b.path].datePublished.localeCompare(TUTORIAL_DATES[a.path].datePublished))
    .slice(0, NEWEST_COUNT);
  const groups = TUTORIAL_GOALS.map((goal) => ({ goal, entries: TUTORIAL_INDEX.filter((e) => e.goal === goal) })).filter(
    (g) => g.entries.length > 0,
  );
  const howItems = t('tutorials.how.items', { returnObjects: true }) as string[];
  const howParagraphs = t('tutorials.how.paragraphs', { returnObjects: true }) as string[];
  const faq = t('tutorials.faq.items', { returnObjects: true }) as Array<{ q: string; a: string }>;

  return (
    <>
      <div className="mm-motion-always px-4 sm:px-6"><Panel level="1" className="max-w-7xl mx-auto my-2">
          <Breadcrumbs path="/tutorials" locale={locale} />
          <h1 className="text-4xl font-bold mb-4 text-card-foreground">{t('tutorials.title')}</h1>
          <p className="text-lg text-muted-foreground mb-4" data-section="tutorials-intro">{t('tutorials.intro')}</p>
          <p className="text-muted-foreground mb-8">{t('tutorials.intro2')}</p>

          <TutorialsNewestFrame className="mb-10">
            <h2 className="text-2xl font-semibold text-card-foreground">{t('tutorials.newest.title')}</h2>
            <p className="text-muted-foreground mt-1 mb-4">{t('tutorials.newest.intro')}</p>
            <div className="grid gap-4 md:grid-cols-2">{newest.map((e) => card(e, true))}</div>
          </TutorialsNewestFrame>

          <h2 className="text-2xl font-semibold mb-2 text-card-foreground">{t('tutorials.goalsTitle')}</h2>
          <p className="text-muted-foreground mb-6">{t('tutorials.goalsIntro')}</p>

          <div className="grid gap-10">
            {groups.map(({ goal, entries }) => (
              <React.Fragment key={goal}>
                <Panel level="2" as="section" data-goal={goal} data-section={`tutorials-goal-${goal}`}>
                  <div className="flex items-start gap-4 mb-4">
                    <div className="shrink-0 mt-1">{GOAL_ICONS[goal]}</div>
                    <div>
                      <h3 className="text-2xl font-semibold text-card-foreground">{t(`tutorials.goals.${goal}.title`)}</h3>
                      <p className="text-muted-foreground mt-1">{t(`tutorials.goals.${goal}.description`, brand)}</p>
                      <p className="text-sm text-muted-foreground mt-2">
                        <strong>{t('tutorials.startHere')}</strong> {t(`tutorials.goals.${goal}.start`)}
                      </p>
                    </div>
                  </div>
                  <div className="grid gap-4 mt-4">{entries.map((e) => card(e, false))}</div>
                </Panel>
              </React.Fragment>
            ))}
          </div>

          <Panel level="2" as="section" className="mt-10" data-testid="tutorials-how" data-section="tutorials-how">
            <h2 className="text-2xl font-semibold mb-3 text-card-foreground">{t('tutorials.how.title')}</h2>
            {howParagraphs.map((p) => (
              <p key={p} className="text-muted-foreground mb-3">{p}</p>
            ))}
            <ul className="list-disc ps-6 space-y-1 text-muted-foreground mb-3">
              {howItems.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="text-muted-foreground">{t('tutorials.how.limitsNote')}</p>
          </Panel>

          <Panel level="2" as="section" className="mt-10" data-section="tutorials-faq">
            <PageFaq title={t('tutorials.faq.title')} items={faq} id="tutorials-faq" />
          </Panel>

          <Panel level="1" accent="data" className="mt-10" data-section="tutorials-new-here">
            <h2 className="text-2xl font-semibold mb-3 text-card-foreground">{t('tutorials.newToHere.title')}</h2>
            <p className="text-muted-foreground mb-4">{t('tutorials.newToHere.body')}</p>
            <div className="flex flex-wrap gap-3">
              <InteractiveHoverLink href={localizeHref('/how-it-works', loc)} data-track="tutorials.next:how-it-works">{t('tutorials.newToHere.ctaHow')}</InteractiveHoverLink>
              <InteractiveHoverLink tone="quiet" href={localizeHref('/', loc)} data-track="tutorials.next:convert">
                {t('tutorials.newToHere.ctaConvert')}
              </InteractiveHoverLink>
            </div>
          </Panel>
        
      </Panel></div>
    </>
  );
};

export default TutorialsPage;
