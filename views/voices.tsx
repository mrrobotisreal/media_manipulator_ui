import Link from 'next/link';
import { AudioLines, Repeat, Wand2 } from 'lucide-react';

import { Panel } from '@/components/darkroom/panel';
import { AnimatedShinyText } from '@/components/magicui/animated-shiny-text';
import { InteractiveHoverLabel, InteractiveHoverLink } from '@/components/magicui/interactive-hover-button';
import { MagicCard } from '@/components/magicui/magic-card';
import { VoiceShowcase } from '@/components/voices/voice-showcase';
import { VoiceShowcaseFrame } from '@/components/voices/voice-showcase-frame';
import { voiceShowcaseCopy } from '@/components/voices/voice-showcase-section';
import { defaultDemoLanguageFor } from '@/content/voices';
import { localizeHref } from '@/i18n/locales';
import { toolLinkRel } from '@/content/reviewAllowlist';
import { getServerT, ServerTrans } from '@/lib/i18n/server';
import { PageFaq } from '@/components/page-faq';

const SUMRAK_URL = 'https://www.winapps.io/projects/sumrak';

/** MM78: the "Make your own" cards, one per voice tool page. */
const MAKE_YOUR_OWN = [
  { key: 'clone', href: '/tools/voice-cloning', Icon: AudioLines },
  { key: 'design', href: '/tools/voice-designer', Icon: Wand2 },
  { key: 'change', href: '/tools/voice-changer', Icon: Repeat },
] as const;

/**
 * /voices: Mitchell Wintrow's two ElevenLabs voices, playable in eight
 * languages, with links into the ElevenLabs voice library. A server component;
 * the only client island is the player.
 *
 * MM156 (Magic UI, same rules as MM148/MM155): the demo panel is the one focal moment
 * (VoiceShowcaseFrame: coral Backlight + a lazy coral Border Beam), the voice cards inside it
 * and the Make-your-own / Two kinds / tool cards get a quiet coral spotlight, the card CTAs
 * and the Darkroom link are interactive hover labels, and the eyebrow is Animated Shiny Text.
 * The root carries `.mm-motion-always`; `motion` loads only after idle (the beam).
 */
const VoicesPage: React.FC<{ locale?: string; toolsFirst?: boolean }> = ({ locale, toolsFirst = false }) => {
  const loc = locale ?? 'en-US';
  const t = getServerT('interface', loc);
  const steps = t('interface:voices.howTo.steps', { returnObjects: true }) as string[];
  const list = (key: string) => t(`interface:voices.${key}`, { returnObjects: true }) as string[];
  const chooseItems = t('interface:voices.choose.items', { returnObjects: true }) as Array<{ title: string; body: string }>;
  const exampleItems = t('interface:voices.examples.items', { returnObjects: true }) as Array<{ title: string; body: string }>;
  const faq = t('interface:voices.faq.items', { returnObjects: true }) as Array<{ q: string; a: string }>;
  const link = 'text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary';

  // The one focal frame (MM156), built once and placed by the order below.
  const showcase = (
    <div data-section="voice-showcase" className={toolsFirst ? 'mt-6' : undefined}>
      <VoiceShowcaseFrame>
        <VoiceShowcase copy={voiceShowcaseCopy(t)} placement="voices_page" defaultLang={defaultDemoLanguageFor(loc)} spotlight />
      </VoiceShowcaseFrame>
    </div>
  );

  const hero = toolsFirst ? (
    <header className="mb-10 max-w-3xl" data-section="voices-hero">
      <p className="text-xs font-medium uppercase tracking-[0.12em]">
        <AnimatedShinyText>{t('interface:voices.eyebrow')}</AnimatedShinyText>
      </p>
      <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-foreground md:text-4xl">
        {t('interface:voices.toolsFirst.title')}
      </h1>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">{t('interface:voices.toolsFirst.intro')}</p>
    </header>
  ) : (
    <header className="mb-10 max-w-3xl" data-section="voices-hero">
      <p className="text-xs font-medium uppercase tracking-[0.12em]">
        <AnimatedShinyText>{t('interface:voices.eyebrow')}</AnimatedShinyText>
      </p>
      <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-foreground md:text-4xl">
        {t('interface:voices.title')}
      </h1>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">{t('interface:voices.intro')}</p>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{t('interface:voices.made')}</p>
    </header>
  );

  // Tools first, the hero already says what the three tools are, so the cards stand on their own.
  const makeYourOwn = (
    <Panel
      level="1"
      as="section"
      className={toolsFirst ? undefined : 'mt-6'}
      title={toolsFirst ? undefined : t('interface:voices.makeYourOwn.title')}
      titleAs="h2"
      data-section="voices-make-your-own"
    >
      {toolsFirst ? null : <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">{t('interface:voices.makeYourOwn.intro')}</p>}
      <ul className={toolsFirst ? 'grid gap-4 md:grid-cols-3' : 'mt-4 grid gap-4 md:grid-cols-3'}>
        {MAKE_YOUR_OWN.map(({ key, href, Icon }) => (
          <li key={key}>
            {/* The whole card is the link (one interactive element); its hover and focus
                light the quiet spotlight and flood the "Open" label. */}
            <MagicCard asChild tone="primary" strength="quiet" gradientSize={240} className="rounded-lg">
              <Link
                href={localizeHref(href, loc)}
                rel={toolLinkRel(href)}
                data-track={`voices.make:${key}`}
                className="group flex h-full flex-col rounded-lg border border-edge p-4 transition-colors hover:border-primary/50 focus-visible:border-primary/50"
              >
                <Icon aria-hidden="true" className="size-5 text-primary" />
                <span className="mt-3 font-medium text-foreground">{t(`interface:voices.makeYourOwn.cards.${key}.title`)}</span>
                <span className="mt-1 flex-1 text-sm text-muted-foreground">{t(`interface:voices.makeYourOwn.cards.${key}.body`)}</span>
                <InteractiveHoverLabel tone="quiet" className="mt-3 h-9 self-start px-4">
                  {t('interface:voices.makeYourOwn.open')}
                </InteractiveHoverLabel>
              </Link>
            </MagicCard>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-muted-foreground">{t('interface:voices.makeYourOwn.note')}</p>
    </Panel>
  );

  // "The two voices above … everything below is the tools": only true in the showcase-first order.
  // Tools first, the maker section's intro says the same from its own place.
  const twoKinds = toolsFirst ? null : (
    <MagicCard asChild tone="primary" strength="quiet" gradientSize={360} className="rounded-lg">
      <Panel level="1" as="section" className="mt-6" title={t('interface:voices.twoKinds.title')} titleAs="h2" data-testid="voices-two-kinds" data-section="voices-two-kinds">
        <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">{t('interface:voices.twoKinds.body')}</p>
      </Panel>
    </MagicCard>
  );

  const tools = (
    <section className="mt-10" data-testid="voices-tools" data-section="voices-tools">
      <h2 className="text-2xl font-semibold tracking-[-0.02em] text-foreground">{t('interface:voices.tools.title')}</h2>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">{t('interface:voices.tools.intro')}</p>
      <div className="mt-4 grid gap-6">
        {(['clone', 'design', 'change'] as const).map((key) => (
          <MagicCard key={key} asChild tone="primary" strength="quiet" gradientSize={360} className="rounded-lg">
            <Panel level="1" as="section" title={t(`interface:voices.tools.${key}.title`)} titleAs="h3">
              <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">{t(`interface:voices.tools.${key}.intro`)}</p>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
                {list(`tools.${key}.steps`).map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <p className="mt-3 text-sm text-muted-foreground">{t(`interface:voices.tools.${key}.tip`)}</p>
            </Panel>
          </MagicCard>
        ))}
      </div>
    </section>
  );

  // Under the maker section's h2 when it is last; their own h2s in the showcase-first order.
  const makerHeading = toolsFirst ? 'h3' : 'h2';
  const howToAndDarkroom = (
    <div className="mt-6 grid gap-6 md:grid-cols-2">
      <Panel level="1" as="section" title={t('interface:voices.howTo.title')} titleAs={makerHeading} data-section="voices-how-to">
        <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </Panel>
      <Panel level="1" as="section" title={t('interface:voices.darkroom.title')} titleAs={makerHeading} data-section="voices-darkroom">
        <p className="text-sm text-muted-foreground">{t('interface:voices.darkroomTip')}</p>
        <InteractiveHoverLink tone="quiet" href={localizeHref('/tools/content-studio', loc)} rel={toolLinkRel('/tools/content-studio')} className="mt-4" data-track="voices.darkroom:open">
          Darkroom
        </InteractiveHoverLink>
        <div className="mt-6 border-t border-edge pt-4">
          {/* MM156: the Сумрак cover (app icon, wordmark, tagline), linking where the
              paragraph's link goes. Full card width on phones, at most 280 px from sm up.
              A plain <img>, not next/image: the file is already a 15 KB WebP, and
              next/image's client runtime would add ~4.5 KB gzip to the page's first load
              (this server page shipped none before). width/height reserve the box. */}
          <a href={SUMRAK_URL} className="block w-full rounded-lg sm:max-w-[280px]" data-testid="voices-sumrak-image" data-track="voices.sumrak:image">
            <img
              src="/voices/sumrak-cover.webp"
              alt={t('interface:voices.sumrakImageAlt')}
              width={720}
              height={344}
              loading="lazy"
              decoding="async"
              className="block h-auto w-full rounded-lg border border-edge"
            />
          </a>
          <p className="mt-4 text-sm text-muted-foreground">
            <ServerTrans
              locale={loc}
              i18nKey="interface:voices.sumrak"
              components={{
                linkSumrak: (
                  <a
                    href={SUMRAK_URL}
                    className="text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
                  />
                ),
              }}
            />
          </p>
        </div>
      </Panel>
    </div>
  );

  const fineDetail = (
    <>
      <Panel level="1" as="section" className="mt-10" title={t('interface:voices.choose.title')} titleAs="h2" data-section="voices-choose">
        <ul className="grid gap-4 md:grid-cols-2">
          {chooseItems.map((item) => (
            <li key={item.title}>
              <p className="font-medium text-foreground">{item.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{item.body}</p>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel level="1" as="section" className="mt-6" title={t('interface:voices.examples.title')} titleAs="h2" data-section="voices-examples">
        <div className="grid gap-4">
          {exampleItems.map((item) => (
            <div key={item.title}>
              <h3 className="font-medium text-foreground">{item.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{item.body}</p>
            </div>
          ))}
        </div>
      </Panel>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Panel level="1" as="section" title={t('interface:voices.consent.title')} titleAs="h2" data-testid="voices-consent" data-section="voices-consent">
          <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
            {list('consent.paragraphs').map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        </Panel>
        <Panel level="1" as="section" title={t('interface:voices.watermark.title')} titleAs="h2" data-testid="voices-watermark" data-section="voices-watermark">
          <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
            {list('watermark.paragraphs').map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        </Panel>
      </div>

      <Panel level="1" as="section" className="mt-6" title={t('interface:voices.privacy.title')} titleAs="h2" data-testid="voices-privacy" data-section="voices-privacy">
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          {list('privacy.items').map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted-foreground">{t('interface:voices.privacy.note')}</p>
      </Panel>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Panel level="1" as="section" title={t('interface:voices.limits.title')} titleAs="h2" data-section="voices-limits">
          <p className="text-sm leading-relaxed text-muted-foreground">{t('interface:voices.limits.body')}</p>
        </Panel>
        <Panel level="1" as="section" title={t('interface:voices.notFor.title')} titleAs="h2" data-section="voices-not-for">
          <p className="text-sm leading-relaxed text-muted-foreground">{t('interface:voices.notFor.body')}</p>
        </Panel>
      </div>

      <Panel level="1" as="section" className="mt-6" data-section="voices-faq">
        <PageFaq title={t('interface:voices.faq.title')} items={faq} id="voices-faq" headingClassName="text-xl font-semibold mb-4 text-foreground" />
      </Panel>

      <Panel level="1" as="section" className="mt-6" title={t('interface:voices.links.title')} titleAs="h2" data-section="voices-links">
        <ul className="space-y-2 text-sm">
          <li><Link href={localizeHref('/privacy-policy', loc)} className={link}>{t('interface:voices.links.privacy')}</Link></li>
          <li><Link href={localizeHref('/terms-of-service', loc)} className={link}>{t('interface:voices.links.terms')}</Link></li>
          <li><Link href={localizeHref('/pricing', loc)} className={link}>{t('interface:voices.links.pricing')}</Link></li>
        </ul>
      </Panel>
    </>
  );

  if (toolsFirst) {
    return (
      <div className="mm-motion-always container mx-auto max-w-[1100px] px-4 py-12 md:py-16" data-order="tools-first">
        {hero}
        {makeYourOwn}
        {tools}
        {fineDetail}
        {/* MM207: Mitch's own voices, last. His name lives here now, not in the hero. */}
        <section className="mt-16 border-t border-edge pt-10" data-section="voices-maker" aria-labelledby="voices-maker-title">
          <div className="max-w-3xl">
            <h2 id="voices-maker-title" className="text-2xl font-semibold tracking-[-0.02em] text-foreground">
              {t('interface:voices.toolsFirst.maker.title')}
            </h2>
            <p className="mt-3 text-base leading-relaxed text-muted-foreground">{t('interface:voices.toolsFirst.maker.intro')}</p>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{t('interface:voices.made')}</p>
          </div>
          {showcase}
          {howToAndDarkroom}
        </section>
      </div>
    );
  }

  return (
    <div className="mm-motion-always container mx-auto max-w-[1100px] px-4 py-12 md:py-16" data-order="showcase-first">
      {hero}
      {showcase}
      {makeYourOwn}
      {twoKinds}
      {tools}
      {fineDetail}
      {howToAndDarkroom}
    </div>
  );
};

export default VoicesPage;
