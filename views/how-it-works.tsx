import React from 'react';
import Link from 'next/link';
import { getServerT, ServerTrans } from '@/lib/i18n/server';
import { Panel } from '@/components/darkroom/panel';
import { localizeHref } from '@/i18n/locales';
import { PageFaq } from '@/components/page-faq';
import { MEDI_BRAND } from '@/lib/assistant/brand';
import { CalendarClock, CloudUpload, Cpu, Eye, ListOrdered, Monitor, Trash2, type LucideIcon } from 'lucide-react';
import { JourneyBeams } from '@/components/how-it-works/journey-beams';
import { InteractiveHoverLink } from '@/components/magicui/interactive-hover-button';
import { MagicCard } from '@/components/magicui/magic-card';
import { cn } from '@/lib/utils';

/**
 * Render a localised list whose source values may contain inline <strong> /
 * <em> markup. `i18n` is the only safe way to express these — using `dangerouslySetInnerHTML`
 * would defeat the point of structured strings.
 */
const RichList: React.FC<{ items: string[] }> = ({ items }) => (
  <>
    {items.map((item, idx) => (
      <li key={idx}>
        <ServerTrans i18nKey="_inline" defaults={item} components={{ strong: <strong />, em: <em /> }} />
      </li>
    ))}
  </>
);

/**
 * MM157 (Magic UI, same rules as MM148/MM155/MM156). The focal moment is the journey: the
 * seven real stages of a job (browser, upload, queue, GPU server, result, retention,
 * deletion) drawn as nodes joined by hairlines, with Magic UI Animated Beams running node to
 * node on a slow loop once the page is idle (JourneyBeams). A row above the stage list on
 * desktop, the stage list itself as a vertical rail on phones. The capability, AI and privacy
 * panels get a quiet coral spotlight; the "Where to next?" links are interactive hover links.
 * The root carries `.mm-motion-always`.
 */
const STAGE_ICONS: LucideIcon[] = [Monitor, CloudUpload, ListOrdered, Cpu, Eye, CalendarClock, Trash2];

/** A stage node: an icon in a ring that lights (CSS lamp) as its beam arrives. */
function StageNode({ index, className }: { index: number; className?: string }) {
  const Icon = STAGE_ICONS[index] ?? Monitor;
  return (
    <span
      aria-hidden="true"
      data-journey-node=""
      style={{ '--i': index } as React.CSSProperties}
      className={cn('mm-journey-node relative z-[2] flex shrink-0 items-center justify-center rounded-full border border-edge-strong bg-surface-1 text-muted-foreground', className)}
    >
      <Icon className="size-[45%]" strokeWidth={1.75} />
    </span>
  );
}

function QuietCard({ children }: { children: React.ReactNode }) {
  return (
    <MagicCard asChild tone="primary" strength="quiet" gradientSize={300} className="rounded-md">
      {children}
    </MagicCard>
  );
}

const HowItWorksPage: React.FC<{ locale?: string }> = ({ locale }) => {
  const t = getServerT('interface', locale);
  const loc = locale ?? 'en-US';

  const imageItems = t('howItWorks.capabilities.image.items', { returnObjects: true }) as string[];
  const videoItems = t('howItWorks.capabilities.video.items', { returnObjects: true }) as string[];
  const audioItems = t('howItWorks.capabilities.audio.items', { returnObjects: true }) as string[];
  const aiImageItems = t('howItWorks.ai.image.items', { returnObjects: true }) as string[];
  const aiAudioItems = t('howItWorks.ai.audio.items', { returnObjects: true }) as string[];
  const transcriptionItems = t('howItWorks.transcription.items', { returnObjects: true }) as string[];
  const securityItems = t('howItWorks.privacy.security.items', { returnObjects: true }) as string[];
  const qualityItems = t('howItWorks.privacy.quality.items', { returnObjects: true }) as string[];
  const stages = t('howItWorks.journey.stages', { returnObjects: true }) as Array<{ title: string; body: string }>;
  const whereItems = t('howItWorks.where.items', { returnObjects: true }) as string[];
  const failureItems = t('howItWorks.failures.items', { returnObjects: true }) as string[];
  const faqItems = t('howItWorks.faq.items', { returnObjects: true }) as Array<{ q: string; a: string }>;
  const medi = { values: { brand: MEDI_BRAND } };
  const link = 'text-primary underline decoration-primary/40 underline-offset-2 hover:text-[var(--accent-primary-hover)] hover:decoration-primary';

  return (
    <>
      <div className="mm-motion-always px-4 sm:px-6"><Panel level="1" className="max-w-7xl mx-auto my-2">
          <h1 className="text-4xl font-bold mb-4 text-card-foreground">
            {t('howItWorks.title')}
          </h1>
          <p className="text-lg text-muted-foreground mb-8" data-section="how-intro">{t('howItWorks.intro')}</p>

          <div className="grid gap-8">
            <Panel level="2" as="section" data-testid="how-journey" data-section="how-journey">
              <h2 className="text-2xl font-semibold mb-2 text-card-foreground">{t('howItWorks.journey.title')}</h2>
              <p className="text-muted-foreground mb-4">{t('howItWorks.journey.intro')}</p>
              {/* Wide screens (lg+): the stages as one row, a summary of the list below (aria-hidden: the
                  list carries the same titles). The hairline runs centre to centre of the end
                  columns, under the nodes. */}
              <div
                aria-hidden="true"
                data-testid="how-journey-diagram"
                className="relative mb-8 hidden lg:grid"
                style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}
              >
                <span
                  className="absolute top-6 h-px bg-edge-strong"
                  style={{ insetInline: `calc(100% / ${stages.length * 2})` }}
                />
                {stages.map((stage, idx) => (
                  <div key={stage.title} className="flex flex-col items-center px-1 text-center">
                    <StageNode index={idx} className="size-12" />
                    <span className="mt-3 max-w-full text-sm font-medium leading-snug text-card-foreground hyphens-auto [overflow-wrap:anywhere]">{stage.title}</span>
                  </div>
                ))}
                <JourneyBeams />
              </div>
              {/* Phones and tablets: the list itself is the diagram, a vertical rail of the same nodes. */}
              <div className="relative">
                <ol className="space-y-5">
                  {stages.map((stage, idx) => (
                    <li
                      key={stage.title}
                      className="relative ps-14 lg:ps-0 [&:not(:last-child)]:before:absolute [&:not(:last-child)]:before:start-5 [&:not(:last-child)]:before:top-10 [&:not(:last-child)]:before:-bottom-5 [&:not(:last-child)]:before:w-px [&:not(:last-child)]:before:bg-edge-strong lg:before:hidden"
                    >
                      <StageNode index={idx} className="absolute start-0 top-0 size-10 lg:hidden" />
                      <h3 className="font-semibold mb-1 pt-2 text-card-foreground lg:pt-0">{stage.title}</h3>
                      <p className="text-muted-foreground">{stage.body}</p>
                    </li>
                  ))}
                </ol>
                <JourneyBeams />
              </div>
            </Panel>

            <Panel level="2" as="section" data-section="how-process">
              <h2 className="text-2xl font-semibold mb-4 text-card-foreground">{t('howItWorks.process.title')}</h2>
              <div className="grid md:grid-cols-4 gap-6">
                {(['step1', 'step2', 'step3', 'step4'] as const).map((step, idx) => {
                  const ringColor = ['bg-primary/10', 'bg-data/10', 'bg-premium/10', 'bg-premium/10'][idx];
                  const textColor = ['text-primary', 'text-data', 'text-premium', 'text-premium'][idx];
                  return (
                    <div key={step} className="text-center">
                      <div className={`w-16 h-16 ${ringColor} rounded-full flex items-center justify-center mx-auto mb-4`}>
                        <span className={`text-2xl font-bold ${textColor}`}>{idx + 1}</span>
                      </div>
                      <h3 className="font-semibold mb-2 text-card-foreground">{t(`howItWorks.process.${step}.title`)}</h3>
                      <p className="text-muted-foreground">{t(`howItWorks.process.${step}.body`)}</p>
                    </div>
                  );
                })}
              </div>
            </Panel>

            <QuietCard>
              <Panel level="2" as="section" data-section="how-capabilities">
                <h2 className="text-2xl font-semibold mb-4 text-card-foreground">{t('howItWorks.capabilities.title')}</h2>
                <div className="grid md:grid-cols-3 gap-6">
                  <div>
                    <h3 className="font-semibold mb-2 text-card-foreground">{t('howItWorks.capabilities.image.title')}</h3>
                    <ul className="text-muted-foreground space-y-1">
                      {imageItems.map((item, idx) => <li key={idx}>• {item}</li>)}
                    </ul>
                  </div>
                  <div>
                    <h3 className="font-semibold mb-2 text-card-foreground">{t('howItWorks.capabilities.video.title')}</h3>
                    <ul className="text-muted-foreground space-y-1">
                      {videoItems.map((item, idx) => <li key={idx}>• {item}</li>)}
                    </ul>
                  </div>
                  <div>
                    <h3 className="font-semibold mb-2 text-card-foreground">{t('howItWorks.capabilities.audio.title')}</h3>
                    <ul className="text-muted-foreground space-y-1">
                      {audioItems.map((item, idx) => <li key={idx}>• {item}</li>)}
                    </ul>
                  </div>
                </div>
              </Panel>
            </QuietCard>

            <QuietCard>
              <Panel level="2" as="section" data-section="how-ai">
                <h2 className="text-2xl font-semibold mb-4 text-card-foreground">{t('howItWorks.ai.title')}</h2>
                <p className="text-muted-foreground mb-4">{t('howItWorks.ai.intro')}</p>
                <div className="grid md:grid-cols-2 gap-6">
                  <div>
                    <h3 className="font-semibold mb-2 text-card-foreground">{t('howItWorks.ai.image.title')}</h3>
                    <ul className="text-muted-foreground space-y-1">
                      {aiImageItems.map((item, idx) => (
                        <li key={idx}>• <ServerTrans i18nKey="_inline" defaults={item} components={{ strong: <strong /> }} /></li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="font-semibold mb-2 text-card-foreground">{t('howItWorks.ai.audio.title')}</h3>
                    <ul className="text-muted-foreground space-y-1">
                      {aiAudioItems.map((item, idx) => (
                        <li key={idx}>• <ServerTrans i18nKey="_inline" defaults={item} components={{ strong: <strong /> }} /></li>
                      ))}
                    </ul>
                  </div>
                </div>
              </Panel>
            </QuietCard>

            <Panel level="2" as="section" data-section="how-transcription">
              <h2 className="text-2xl font-semibold mb-4 text-card-foreground">{t('howItWorks.transcription.title')}</h2>
              <p className="text-muted-foreground mb-4">
                <ServerTrans locale={locale} i18nKey="interface:howItWorks.transcription.intro" components={{ em: <em /> }} />
              </p>
              <ul className="text-muted-foreground space-y-1">
                {transcriptionItems.map((item, idx) => (
                  <li key={idx}>• <ServerTrans i18nKey="_inline" defaults={item} components={{ strong: <strong /> }} /></li>
                ))}
              </ul>
              <p className="text-muted-foreground mt-4">{t('howItWorks.transcription.outro')}</p>
            </Panel>

            <QuietCard>
              <Panel level="2" as="section" data-section="how-privacy">
                <h2 className="text-2xl font-semibold mb-4 text-card-foreground">{t('howItWorks.privacy.title')}</h2>
                <div className="grid md:grid-cols-2 gap-6">
                  <div>
                    <h3 className="font-semibold mb-2 text-card-foreground">{t('howItWorks.privacy.security.title')}</h3>
                    <ul className="text-muted-foreground space-y-1">
                      <RichList items={securityItems} />
                      <li>• {t('howItWorks.privacy.security.linkPrefix')}{' '}
                        <Link href={localizeHref('/privacy-policy', loc)} className="text-primary underline decoration-primary/40 underline-offset-2 hover:text-[var(--accent-primary-hover)] hover:decoration-primary">
                          {t('howItWorks.privacy.security.linkText')}
                        </Link>
                        {' '}{t('howItWorks.privacy.security.linkSuffix')}
                      </li>
                    </ul>
                  </div>
                  <div>
                    <h3 className="font-semibold mb-2 text-card-foreground">{t('howItWorks.privacy.quality.title')}</h3>
                    <ul className="text-muted-foreground space-y-1">
                      {qualityItems.map((item, idx) => <li key={idx}>• {item}</li>)}
                    </ul>
                  </div>
                </div>
              </Panel>
            </QuietCard>

            <Panel level="2" as="section" data-section="how-where">
              <h2 className="text-2xl font-semibold mb-2 text-card-foreground">{t('howItWorks.where.title')}</h2>
              <p className="text-muted-foreground mb-3">{t('howItWorks.where.intro')}</p>
              <ul className="text-muted-foreground space-y-2">
                {whereItems.map((item) => <li key={item}>• {item}</li>)}
              </ul>
            </Panel>

            <Panel level="2" as="section" data-section="how-failures">
              <h2 className="text-2xl font-semibold mb-2 text-card-foreground">{t('howItWorks.failures.title')}</h2>
              <p className="text-muted-foreground mb-3">{t('howItWorks.failures.intro')}</p>
              <ul className="text-muted-foreground space-y-2">
                {failureItems.map((item) => <li key={item}>• {item}</li>)}
              </ul>
              <p className="text-muted-foreground mt-3">
                <Link href={localizeHref('/status', loc)} className={link}>{t('howItWorks.next.ctaStatus')}</Link>
              </p>
            </Panel>

            <Panel level="2" as="section" data-section="how-medi">
              <h2 className="text-2xl font-semibold mb-2 text-card-foreground">{t('howItWorks.medi.title', medi)}</h2>
              <p className="text-muted-foreground">{t('howItWorks.medi.body', medi)}</p>
              <p className="text-muted-foreground mt-3">
                <Link href={localizeHref('/tools/medi', loc)} className={link}>{MEDI_BRAND}</Link>
              </p>
            </Panel>

            <Panel level="2" as="section" data-section="how-faq">
              <PageFaq title={t('howItWorks.faq.title')} items={faqItems} id="how-faq" />
            </Panel>

            <Panel level="1" as="section" accent="data" data-section="how-next">
              <h2 className="text-2xl font-semibold mb-4 text-card-foreground">{t('howItWorks.next.title')}</h2>
              <p className="text-muted-foreground mb-4">{t('howItWorks.next.body')}</p>
              <div className="flex flex-wrap gap-3">
                <InteractiveHoverLink href={localizeHref('/tutorials', loc)} className="max-w-full" data-track="how.next:tutorials">
                  {t('howItWorks.next.ctaTutorials')}
                </InteractiveHoverLink>
                <InteractiveHoverLink href={localizeHref('/', loc)} tone="quiet" className="max-w-full" data-track="how.next:convert">
                  {t('howItWorks.next.ctaConvert')}
                </InteractiveHoverLink>
                <InteractiveHoverLink href={localizeHref('/pricing', loc)} tone="quiet" className="max-w-full" data-track="how.next:pricing">
                  {t('howItWorks.next.ctaPricing')}
                </InteractiveHoverLink>
                <InteractiveHoverLink href={localizeHref('/privacy-policy', loc)} tone="quiet" className="max-w-full" data-track="how.next:privacy">
                  {t('howItWorks.next.ctaPrivacy')}
                </InteractiveHoverLink>
              </div>
            </Panel>
          </div>
        
      </Panel></div>
    </>
  );
};

export default HowItWorksPage;
