import React from 'react';
import Link from 'next/link';
import { FounderAvatar } from '@/components/about/founder-avatar';
import { Panel } from '@/components/darkroom/panel';
import { InteractiveHoverLink } from '@/components/magicui/interactive-hover-button';
import { MagicCard } from '@/components/magicui/magic-card';
import RelatedLinks from '@/components/related-links';
import { getServerT, ServerTrans } from '@/lib/i18n/server';
import { localizeHref } from '@/i18n/locales';
import { AiFinePrint, aiNoteMarkerFor } from '@/components/home/ai-fine-print';
import { Breadcrumbs } from '@/components/seo/breadcrumbs';

const LINK =
  'text-primary underline decoration-primary/40 underline-offset-2 hover:text-[var(--accent-primary-hover)] hover:decoration-primary';

const RELATED_LINK_KEYS = ['converter', 'tutorials', 'howItWorks'] as const;
const RELATED_LINK_HREFS: Record<typeof RELATED_LINK_KEYS[number], string> = {
  converter: '/',
  tutorials: '/tutorials',
  howItWorks: '/how-it-works',
};

/**
 * MM156 (Magic UI, same rules as MM148/MM155): the founder photo is the one focal moment
 * (FounderAvatar: Backlight from the photo's own colours + a slow lazy coral Border Beam),
 * the section cards get a quiet coral spotlight (`SectionCard`), and the "helpful starting
 * points" links are interactive hover links. The root carries `.mm-motion-always`.
 */
function SectionCard({ children }: { children: React.ReactNode }) {
  return (
    <MagicCard asChild tone="primary" strength="quiet" gradientSize={260} className="rounded-md">
      <Panel level="2" className="lg:p-6">
        {children}
      </Panel>
    </MagicCard>
  );
}

const AboutPage: React.FC<{ locale?: string }> = ({ locale }) => {
  const t = getServerT('interface', locale);
  const loc = locale ?? 'en-US';

  const imageItems = t('about.whatItDoes.image.items', { returnObjects: true }) as string[];
  const videoItems = t('about.whatItDoes.video.items', { returnObjects: true }) as string[];
  const audioItems = t('about.whatItDoes.audio.items', { returnObjects: true }) as string[];
  const commonImage = t('about.commonTasks.image.items', { returnObjects: true }) as string[];
  const commonVideoAudio = t('about.commonTasks.videoAudio.items', { returnObjects: true }) as string[];
  const imagesFormats = t('about.supportedFormats.images.items', { returnObjects: true }) as string[];
  const videoFormats = t('about.supportedFormats.videos.items', { returnObjects: true }) as string[];
  const audioFormats = t('about.supportedFormats.audio.items', { returnObjects: true }) as string[];

  return (
    <>
      <div className="mm-motion-always px-4 sm:px-6">
        <Panel level="1" as="section" className="max-w-7xl mx-auto my-2">
          <Breadcrumbs path="/about" locale={locale} />
          <h1 className="text-4xl font-bold mb-4 text-card-foreground">{t('about.title')}</h1>
          <p className="text-lg text-muted-foreground mb-8" data-section="about-intro">
            <ServerTrans locale={locale} i18nKey="interface:about.intro" components={{ strong: <strong /> }} />
          </p>

          <div className="prose max-w-none text-muted-foreground">
            <section className="mb-10" data-section="about-mission">
              <h2 className="text-2xl font-semibold mb-4 text-card-foreground">{t('about.mission.title')}</h2>
              <p className="mb-4">{t('about.mission.p1')}</p>
              <p className="mb-4">{t('about.mission.p2')}</p>
            </section>

            <section className="mb-10" data-section="about-what-it-does">
              <h2 className="text-2xl font-semibold mb-4 text-card-foreground">{t('about.whatItDoes.title')}</h2>
              <p className="mb-4">{t('about.whatItDoes.intro')}</p>

              <div className="grid md:grid-cols-3 gap-6 mt-6">
                <SectionCard>
                  <h3 className="font-semibold mb-3 text-primary">{t('about.whatItDoes.image.title')}</h3>
                  <ul className="space-y-1 text-sm">
                    {imageItems.map((item, idx) => (
                      <li key={idx}>
                        <ServerTrans i18nKey="_inline" defaults={item} components={{ strong: <strong /> }} />
                      </li>
                    ))}
                  </ul>
                </SectionCard>
                <SectionCard>
                  <h3 className="font-semibold mb-3 text-data">{t('about.whatItDoes.video.title')}</h3>
                  <ul className="space-y-1 text-sm">
                    {videoItems.map((item, idx) => (
                      <li key={idx}>
                        <ServerTrans i18nKey="_inline" defaults={item} components={{ strong: <strong /> }} />
                      </li>
                    ))}
                  </ul>
                </SectionCard>
                <SectionCard>
                  <h3 className="font-semibold mb-3 text-premium">{t('about.whatItDoes.audio.title')}</h3>
                  <ul className="space-y-1 text-sm">
                    {audioItems.map((item, idx) => (
                      <li key={idx}>
                        <ServerTrans i18nKey="_inline" defaults={item} components={{ strong: <strong /> }} />
                      </li>
                    ))}
                  </ul>
                </SectionCard>
              </div>

              <p className="mt-6">
                <ServerTrans
                  locale={locale}
                  i18nKey="interface:about.whatItDoes.outro"
                  components={{
                    linkTutorials: <Link href={localizeHref('/tutorials', loc)} className="text-primary underline decoration-primary/40 underline-offset-2 hover:text-[var(--accent-primary-hover)] hover:decoration-primary" />,
                    linkHow: <Link href={localizeHref('/how-it-works', loc)} className="text-primary underline decoration-primary/40 underline-offset-2 hover:text-[var(--accent-primary-hover)] hover:decoration-primary" />,
                  }}
                />
              </p>
            </section>

            <section className="mb-10" data-section="about-why-choose">
              <h2 className="text-2xl font-semibold mb-4 text-card-foreground">{t('about.whyChoose.title')}</h2>
              <div className="grid md:grid-cols-2 gap-6">
                <SectionCard>
                  <h3 className="font-semibold mb-2 text-card-foreground">{t('about.whyChoose.noSignup.title')}</h3>
                  <p>{t('about.whyChoose.noSignup.body')}</p>
                </SectionCard>
                <SectionCard>
                  <h3 className="font-semibold mb-2 text-card-foreground">{t('about.whyChoose.privacy.title')}</h3>
                  <p>
                    <ServerTrans
                      locale={locale}
                      i18nKey="interface:about.whyChoose.privacy.body"
                      components={{
                        strong: <strong />,
                        linkPrivacy: <Link href={localizeHref('/privacy-policy', loc)} className="text-primary underline decoration-primary/40 underline-offset-2 hover:text-[var(--accent-primary-hover)] hover:decoration-primary" />,
                      }}
                    />
                  </p>
                </SectionCard>
                <SectionCard>
                  <h3 className="font-semibold mb-2 text-card-foreground">{t('about.whyChoose.localAi.title')}</h3>
                  <p>
                    <ServerTrans locale={locale} i18nKey="interface:about.whyChoose.localAi.body" components={{ strong: <strong />, fn: aiNoteMarkerFor(locale) }} />
                  </p>
                  {/* MM228: the same fine print as the home page, under the same promise. */}
                  <AiFinePrint locale={locale} />
                </SectionCard>
                <SectionCard>
                  <h3 className="font-semibold mb-2 text-card-foreground">{t('about.whyChoose.realTools.title')}</h3>
                  <p>{t('about.whyChoose.realTools.body')}</p>
                </SectionCard>
                <SectionCard>
                  <h3 className="font-semibold mb-2 text-card-foreground">{t('about.whyChoose.web.title')}</h3>
                  <p>{t('about.whyChoose.web.body')}</p>
                </SectionCard>
                <SectionCard>
                  <h3 className="font-semibold mb-2 text-card-foreground">{t('about.whyChoose.open.title')}</h3>
                  <p>
                    <ServerTrans
                      locale={locale}
                      i18nKey="interface:about.whyChoose.open.body"
                      components={{
                        emailLink: (
                          <a
                            href="mailto:support@media-manipulator.com"
                            className="text-primary underline decoration-primary/40 underline-offset-2 hover:text-[var(--accent-primary-hover)] hover:decoration-primary"
                          />
                        ),
                      }}
                    />
                  </p>
                </SectionCard>
              </div>
            </section>

            <section className="mb-10" data-section="about-common-tasks">
              <h2 className="text-2xl font-semibold mb-4 text-card-foreground">{t('about.commonTasks.title')}</h2>
              <p className="mb-4">
                <ServerTrans
                  locale={locale}
                  i18nKey="interface:about.commonTasks.intro"
                  components={{ linkHome: <Link href={localizeHref('/', loc)} className="text-primary underline decoration-primary/40 underline-offset-2 hover:text-[var(--accent-primary-hover)] hover:decoration-primary" /> }}
                />
              </p>
              <div className="grid md:grid-cols-2 gap-6">
                <div>
                  <h3 className="font-semibold mb-2 text-card-foreground">{t('about.commonTasks.image.title')}</h3>
                  <ul className="space-y-1 text-sm">
                    {commonImage.map((item, idx) => <li key={idx}>{item}</li>)}
                  </ul>
                </div>
                <div>
                  <h3 className="font-semibold mb-2 text-card-foreground">{t('about.commonTasks.videoAudio.title')}</h3>
                  <ul className="space-y-1 text-sm">
                    {commonVideoAudio.map((item, idx) => <li key={idx}>{item}</li>)}
                  </ul>
                </div>
              </div>
            </section>

            {/* MM85: a named founder with a photo, the company facts and both addresses. */}
            <section className="mb-10" id="who" data-testid="about-founder" data-section="about-founder">
              <h2 className="text-2xl font-semibold mb-4 text-card-foreground">{t('about.whoBuilds.title')}</h2>
              <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
                <figure className="m-0 shrink-0">
                  <FounderAvatar alt={t('about.whoBuilds.photoAlt')} />
                  <figcaption className="mt-2 text-sm">
                    <span className="block font-medium text-card-foreground">{t('about.whoBuilds.name')}</span>
                    <span className="block">{t('about.whoBuilds.role')}</span>
                  </figcaption>
                </figure>
                <div className="min-w-0">
                  <p className="mb-4">
                    <ServerTrans locale={locale} i18nKey="interface:about.whoBuilds.p1" components={{ strong: <strong /> }} />
                  </p>
                  <p className="mb-4">
                    <ServerTrans locale={locale} i18nKey="interface:about.whoBuilds.p2" components={{ strong: <strong /> }} />
                  </p>
                  <p className="mb-4">
                    <ServerTrans
                      locale={locale}
                      i18nKey="interface:about.whoBuilds.contact"
                      components={{
                        supportLink: <a href="mailto:support@media-manipulator.com" dir="ltr" className={LINK} />,
                        privacyLink: <a href="mailto:privacy@media-manipulator.com" dir="ltr" className={LINK} />,
                        linkContact: <Link href={localizeHref('/contact', loc)} className={LINK} />,
                      }}
                    />
                  </p>
                </div>
              </div>
            </section>

            <section className="mb-10" data-section="about-formats">
              <h2 className="text-2xl font-semibold mb-4 text-card-foreground">{t('about.supportedFormats.title')}</h2>
              <div className="grid md:grid-cols-3 gap-6">
                <SectionCard>
                  <h3 className="font-semibold mb-2 text-primary">{t('about.supportedFormats.images.title')}</h3>
                  <ul className="space-y-1 text-sm">
                    {imagesFormats.map((item, idx) => <li key={idx}>{item}</li>)}
                  </ul>
                </SectionCard>
                <SectionCard>
                  <h3 className="font-semibold mb-2 text-data">{t('about.supportedFormats.videos.title')}</h3>
                  <ul className="space-y-1 text-sm">
                    {videoFormats.map((item, idx) => <li key={idx}>{item}</li>)}
                  </ul>
                </SectionCard>
                <SectionCard>
                  <h3 className="font-semibold mb-2 text-premium">{t('about.supportedFormats.audio.title')}</h3>
                  <ul className="space-y-1 text-sm">
                    {audioFormats.map((item, idx) => <li key={idx}>{item}</li>)}
                  </ul>
                </SectionCard>
              </div>
              <p className="mt-4 text-sm">{t('about.supportedFormats.footnote')}</p>
            </section>

            <section className="mb-10" data-section="about-contact">
              <h2 className="text-2xl font-semibold mb-4 text-card-foreground">{t('about.contact.title')}</h2>
              <p className="mb-2">
                <ServerTrans locale={locale} i18nKey="interface:about.contact.operator" components={{ strong: <strong /> }} />
              </p>
              <p className="mb-1">{t('about.contact.location')}</p>
              <p className="mb-1">
                {t('about.contact.generalSupport')}{' '}
                <a href="mailto:support@media-manipulator.com" className="text-primary underline decoration-primary/40 underline-offset-2 hover:text-[var(--accent-primary-hover)] hover:decoration-primary">
                  support@media-manipulator.com
                </a>
              </p>
              <p className="mb-1">
                {t('about.contact.privacyRequests')}{' '}
                <a href="mailto:privacy@media-manipulator.com" className="text-primary underline decoration-primary/40 underline-offset-2 hover:text-[var(--accent-primary-hover)] hover:decoration-primary">
                  privacy@media-manipulator.com
                </a>
              </p>
              <p className="mb-3 mt-4">{t('about.contact.helpfulStartingPoints')}</p>
              <div className="mb-4 flex flex-wrap gap-3" data-testid="about-starting-points">
                <InteractiveHoverLink tone="primary" href={localizeHref('/how-it-works', loc)} data-track="about.start:how-it-works">{t('topNav.howItWorks')}</InteractiveHoverLink>
                <InteractiveHoverLink tone="quiet" href={localizeHref('/tutorials', loc)} data-track="about.start:tutorials">{t('topNav.tutorials')}</InteractiveHoverLink>
                <InteractiveHoverLink tone="quiet" href={localizeHref('/privacy-policy', loc)} data-track="about.start:privacy">{t('topNav.privacyPolicy')}</InteractiveHoverLink>
                <InteractiveHoverLink tone="quiet" href={localizeHref('/terms-of-service', loc)} data-track="about.start:terms">{t('topNav.termsOfService')}</InteractiveHoverLink>
              </div>
            </section>

            <RelatedLinks
              title={t('about.relatedLinks.title')}
              intro={t('about.relatedLinks.intro')}
              links={RELATED_LINK_KEYS.map((key) => ({
                label: t(`about.relatedLinks.${key}.label`),
                to: RELATED_LINK_HREFS[key],
                description: t(`about.relatedLinks.${key}.description`),
              }))}
            />
          </div>
        </Panel>
      </div>
    </>
  );
};

export default AboutPage;
