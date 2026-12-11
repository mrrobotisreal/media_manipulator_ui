import type { ReactNode } from 'react';
import Link from 'next/link';
import { ChevronDown, Shield } from 'lucide-react';
import EmbeddedToolPanelClient from '@/components/tools/embedded-tool-panel-client';
import ToolAnalyticsBoundary from '@/components/tools/tool-analytics-boundary';
import { ReviewToolProvider } from '@/lib/reviews/toolContext';
import { RecentStrip } from '@/components/history/recent-strip';
import AdBanner from '@/components/ad-banner';
import { AdSlotFrame } from '@/components/ads/ad-slot-frame';
import { getReviewToolInContentAdSlot } from '@/lib/adSlots';
import { isReviewSafeInternalHref } from '@/content/reviewAllowlist';
import type { ToolPageContent } from '@/content/toolPages';
import { Panel } from '@/components/darkroom/panel';
import { localizeHref } from '@/i18n/locales';
import { getServerT } from '@/lib/i18n/server';
import { getToolPanelShellLabels } from '@/components/tools/tool-panel-shell-labels';
import { getLocalizedToolBySlug } from '@/i18n/toolPageContent';
import { alternativePath, alternativesForTool } from '@/content/alternatives';
import { SizePresetLink } from '@/components/tools/size-preset-link';

/**
 * Server-rendered tool landing page. All marketing/SEO copy (intro, formats,
 * how-to, FAQ, related links, etc.) is rendered on the server so it appears in
 * view-source. The only interactive island is the embedded converter panel,
 * which is client-only. A single guarded in-content ad sits after substantial
 * body copy — never near the tool/action buttons, and disabled by default.
 */
/**
 * One heading treatment for all nine content sections: `h2` plus a hairline
 * rule. Section rhythm is `mt-12`, so the rule does the separating rather than
 * a stack of tracked uppercase eyebrows — nine identical eyebrows read as
 * grammar rather than as a system.
 */
function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-4 border-b border-edge pb-2 text-xl font-semibold tracking-tight text-card-foreground">
      {children}
    </h2>
  );
}

export default function ToolLandingPage({
  tool,
  panel,
  beforeIntroExtra,
  afterPanelExtra,
  locale,
  titleBadge,
  headerExtra,
}: {
  tool: ToolPageContent;
  /** Optional custom interactive panel (e.g. the Content Studio editor). When
   *  omitted, the generic embedded converter panel is rendered. */
  panel?: ReactNode;
  /** Optional extra node rendered right after the intro (e.g. a help toggle). */
  beforeIntroExtra?: ReactNode;
  /** Optional extra node rendered right after the tool panel (e.g. the voices panel on Darkroom). */
  afterPanelExtra?: ReactNode;
  /** Active locale, so internal links (breadcrumbs, related tools) stay inside it. */
  locale?: string;
  /** Optional inline node after the H1 text (e.g. Motion's "beta" chip). */
  titleBadge?: ReactNode;
  /** MM194: optional node in the header, under the tagline (AI video restoration's limits line). */
  headerExtra?: ReactNode;
}) {
  const loc = locale ?? 'en-US';
  const t = getServerT('interface', loc);
  const inContentSlot = getReviewToolInContentAdSlot(tool.slug);
  // MM84: an alias page renders its intro and panel, then points at the primary
  // page instead of repeating its body (content/toolAliases.ts).
  const aliasPrimary = tool.aliasOf ? getLocalizedToolBySlug(tool.aliasOf, loc) : undefined;
  // During review, only surface related links that point to review-safe pages
  // (core/blog/tutorials + allowlisted tools) so review pages never link into
  // the noindex / non-allowlisted tool inventory.
  const relatedLinks = tool.related.filter((link) =>
    isReviewSafeInternalHref(link.to),
  );
  // MM175: a comparison page (/alternatives/<slug>) is linked from its tool page only once Mitch
  // has reviewed it (before that it is noindex and nothing indexable links to it), and only on
  // the English page: the comparison pages are English only.
  const alternatives = loc === 'en-US' ? alternativesForTool(tool.slug) : [];
  const sf = tool.supportedFormats;
  const hasFormats =
    !!sf &&
    !!(
      sf.supportedInputFormats?.length ||
      sf.supportedOutputFormats?.length ||
      sf.maxFileNotes?.length ||
      sf.processingNotes?.length
    );

  return (
    <div className="max-w-[1400px] mx-auto my-2 px-4">
      <Panel level="1">
          {/* Breadcrumbs. `data-breadcrumb` is how `npm run audit:seo` check 7 finds the trail (growth G5). */}
          <nav aria-label={t('toolLandingPage.breadcrumbAriaLabel')} data-breadcrumb="" className="text-sm text-muted-foreground mb-4">
            <ol className="flex flex-wrap items-center gap-1">
              <li>
                <Link href={localizeHref('/', loc)} className="hover:text-card-foreground transition-colors">
                  {t('toolLandingPage.home')}
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li>
                <Link href={localizeHref('/tools', loc)} className="hover:text-card-foreground transition-colors">
                  {t('toolLandingPage.tools')}
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li aria-current="page" className="text-card-foreground">
                {tool.name}
              </li>
            </ol>
          </nav>

          {/* H1 + tagline + intro */}
          <header className="md:mb-6" data-section="tool-header">
            <h1 className="text-3xl md:text-4xl font-bold text-card-foreground leading-tight">
              {tool.h1}
              {titleBadge}
            </h1>
            <p className="text-lg text-muted-foreground mt-3 max-w-3xl">{tool.tagline}</p>
            {headerExtra}
          </header>
          {/* MM179: tool first on a phone. Below `md` this wrapper is a flex column and the
              intro (with any guide after it) takes `order-1`, so the panel comes straight
              after the tagline and the intro follows it. One copy of the intro, in the
              server HTML, visible at every width; from `md` up the wrapper is a block and
              the order is the desktop one, unchanged. */}
          <div className="flex flex-col md:block" data-testid="tool-first">
          <p className="order-1 text-base text-card-foreground md:mb-2">{tool.intro}</p>

          {beforeIntroExtra ? <div className="order-1">{beforeIntroExtra}</div> : null}

          {/* Interactive tool panel (client island, ssr:false). A custom panel
              (e.g. the Content Studio editor) overrides the generic converter.

              ToolAnalyticsBoundary wraps BOTH branches, and that is the point: a custom
              panel bypasses EmbeddedToolPanel's own provider entirely, so before this
              boundary existed the four `panel={}` pages emitted no `tool_viewed` and every
              event they did emit arrived with tool_slug NULL. The generic branch is now
              nested inside two providers, which the provider handles explicitly rather
              than double-firing (see ToolAnalyticsContext). */}
          <ToolAnalyticsBoundary slug={tool.slug} mediaKind={tool.embed.defaultMediaKind}>
          {/* MM151: the review composer's "Used: …" chip names this page's tool. */}
          <ReviewToolProvider tool={tool.aliasOf ?? tool.slug} name={aliasPrimary?.name ?? tool.name}>
          {/* MM170: a custom panel (an editor launcher) gets the tool-panel region the generic panel's ToolPanelSection carries. */}
          {/* MM179: below md the panel follows the tagline and the intro follows the panel.
              The generic panel brings its own my-8; a custom one keeps the 8px it had under
              the intro (the intro's mb-2) above it, and gets my-8's gap below (desktop unchanged). */}
          {panel ? <div data-section="tool-panel" className="max-md:mt-2 max-md:mb-8">{panel}</div> : (
          <EmbeddedToolPanelClient
            // THE tool funnel dimension. Passed explicitly from the same toolPages.ts
            // record that renders this page — never derived from the URL, which breaks for
            // the CreaTV /embed iframe and for the homepage converter.
            toolSlug={tool.slug}
            defaultMediaKind={tool.embed.defaultMediaKind}
            defaultTask={tool.embed.defaultTask}
            preset={tool.embed.preset}
            defaultOutputFormat={tool.embed.defaultOutputFormat}
            lockedInputFormat={tool.embed.lockedInputFormat}
            lockedOutputFormat={tool.embed.lockedOutputFormat}
            allowedOutputFormats={tool.embed.allowedOutputFormats}
            allowedInputFormats={tool.embed.allowedInputFormats}
            acceptOverride={tool.embed.acceptOverride}
            defaultAIImageOperation={tool.embed.defaultAIImageOperation}
            lockedAIImageOperation={tool.embed.lockedAIImageOperation}
            defaultQuality={tool.embed.defaultQuality}
            defaultWidth={tool.embed.defaultWidth}
            defaultHeight={tool.embed.defaultHeight}
            emphasizeResize={tool.embed.emphasizeResize}
            defaultVideoOutputFormat={tool.embed.defaultVideoOutputFormat}
            lockedVideoOutputFormat={tool.embed.lockedVideoOutputFormat}
            defaultVideoQuality={tool.embed.defaultVideoQuality}
            defaultVideoWidth={tool.embed.defaultVideoWidth}
            defaultVideoHeight={tool.embed.defaultVideoHeight}
            defaultVideoSpeed={tool.embed.defaultVideoSpeed}
            defaultExtractAudioFormat={tool.embed.defaultExtractAudioFormat}
            lockedExtractAudioFormat={tool.embed.lockedExtractAudioFormat}
            defaultVideoCompressionPreset={tool.embed.defaultVideoCompressionPreset}
            defaultVideoCodec={tool.embed.defaultVideoCodec}
            defaultTransform={tool.embed.defaultTransform}
            pdfDefaultOutputFormat={tool.embed.pdfDefaultOutputFormat}
            pdfLockOutputFormat={tool.embed.pdfLockOutputFormat}
            pdfDefaultPageSelection={tool.embed.pdfDefaultPageSelection}
            pdfDefaultDpi={tool.embed.pdfDefaultDpi}
            transcribeMode={tool.embed.transcribeMode}
            transcodeMode={tool.embed.transcodeMode}
            transcodeProtocol={tool.embed.transcodeProtocol}
            transcodeDashCodec={tool.embed.transcodeDashCodec}
            transcodeLockProtocol={tool.embed.transcodeLockProtocol}
            title={tool.embed.title}
            description={tool.embed.description}
            // MM88: the server-rendered shell (localized) shown until the panel hydrates.
            shellLabels={getToolPanelShellLabels(tool.embed, loc)}
          />
          )}
          </ReviewToolProvider>
          </ToolAnalyticsBoundary>
          </div>

          <RecentStrip toolSlug={tool.slug} className="mt-6 w-full" section="tool-recent" />

          {afterPanelExtra}

          {aliasPrimary ? (
            <section className="mt-12" aria-label={t('toolLandingPage.aliasHeading')} data-testid="tool-alias-primary" data-section="tool-alias">
              <SectionHeading>{t('toolLandingPage.aliasHeading')}</SectionHeading>
              <Link
                href={localizeHref(`/tools/${aliasPrimary.slug}`, loc)}
                data-track={`tool.alias:${aliasPrimary.slug}`}
                className="block rounded-md border border-edge bg-surface-2/40 p-4 transition-colors duration-[var(--dur-base)] ease-[var(--ease-instrument)] hover:border-edge-strong hover:bg-surface-2"
              >
                <span className="font-medium text-card-foreground">
                  {t('toolLandingPage.aliasLink', { values: { name: aliasPrimary.name } })}
                </span>
                <span className="block text-sm text-muted-foreground mt-1">{aliasPrimary.tagline}</span>
              </Link>
            </section>
          ) : (
          <>
          {/* Supported formats */}
          {hasFormats && sf ? (
            <section className="mt-12" aria-label={t('toolLandingPage.supportedFormatsAriaLabel')} data-section="tool-formats">
              <SectionHeading>{t('toolLandingPage.supportedFormatsHeading')}</SectionHeading>
              <div className="grid gap-4 md:grid-cols-2">
                {sf.supportedInputFormats?.length ? (
                  <div className="rounded-md border border-edge bg-surface-2/40 p-4">
                    <h3 className="font-medium text-card-foreground mb-2">{t('toolLandingPage.inputFormatsHeading')}</h3>
                    <ul className="flex flex-wrap gap-2">
                      {sf.supportedInputFormats.map((fmt) => (
                        <li
                          key={fmt}
                          className="num rounded border border-edge bg-surface-2 px-2 py-1 text-xs text-foreground"
                        >
                          {fmt.toUpperCase()}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {sf.supportedOutputFormats?.length ? (
                  <div className="rounded-md border border-edge bg-surface-2/40 p-4">
                    <h3 className="font-medium text-card-foreground mb-2">{t('toolLandingPage.outputFormatsHeading')}</h3>
                    <ul className="flex flex-wrap gap-2">
                      {sf.supportedOutputFormats.map((fmt) => (
                        <li
                          key={fmt}
                          className="num rounded border border-edge bg-surface-2 px-2 py-1 text-xs text-foreground"
                        >
                          {fmt.toUpperCase()}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
              {(sf.maxFileNotes?.length || sf.processingNotes?.length) && (
                <ul className="mt-4 space-y-1 text-sm text-muted-foreground list-disc pl-6">
                  {sf.maxFileNotes?.map((note) => <li key={`max-${note}`}>{note}</li>)}
                  {sf.processingNotes?.map((note) => <li key={`proc-${note}`}>{note}</li>)}
                </ul>
              )}
            </section>
          ) : null}

          {/* How to use */}
          {tool.flowSteps.length > 0 && (
            <section className="mt-12" aria-label={t('toolLandingPage.howToUseAriaLabel')} data-section="tool-how-to">
              <SectionHeading>{t('toolLandingPage.howToUseHeading')}</SectionHeading>
              <ol className="space-y-5">
                {tool.flowSteps.map((step, idx) => (
                  // MM186: the HowTo structured data points each step at #step-N (lib/seo.ts howToLd).
                  <li key={step.title || idx} id={`step-${idx + 1}`} className="flex gap-4">
                    <span
                      aria-hidden="true"
                      className="relative flex shrink-0 flex-col items-center"
                    >
                      <span className="num grid size-7 place-items-center rounded-full border border-primary/40 bg-primary/10 text-xs text-primary">
                        {idx + 1}
                      </span>
                      {idx < tool.flowSteps.length - 1 && (
                        <span className="mt-1 w-px flex-1 bg-edge" />
                      )}
                    </span>
                    <div className="min-w-0 pb-1">
                      <p className="font-medium text-card-foreground">{step.title}</p>
                      {step.description ? (
                        <p className="mt-1 text-sm text-muted-foreground">{step.description}</p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* What this tool does */}
          <section className="mt-12" aria-label={t('toolLandingPage.whatItDoesAriaLabel')} data-section="tool-what-it-does">
            <SectionHeading>{t('toolLandingPage.whatItDoesHeading')}</SectionHeading>
            <ul className="space-y-2 list-disc pl-6 text-card-foreground">
              {tool.whatItDoes.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>

          {/* Why it matters */}
          <section className="mt-12" aria-label={t('toolLandingPage.whyItMattersAriaLabel')} data-section="tool-why-it-matters">
            <SectionHeading>{t('toolLandingPage.whyItMattersHeading')}</SectionHeading>
            <ul className="space-y-2 list-disc pl-6 text-card-foreground">
              {tool.whyItMatters.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>

          {/* Common use cases */}
          <section className="mt-12" aria-label={t('toolLandingPage.useCasesAriaLabel')} data-section="tool-use-cases">
            <SectionHeading>{t('toolLandingPage.useCasesHeading')}</SectionHeading>
            <div className="grid gap-3 md:grid-cols-2">
              {tool.useCases.map((useCase) => (
                <div key={useCase.title} className="rounded-md border border-edge bg-surface-2/40 p-4">
                  <h3 className="font-medium text-card-foreground">{useCase.title}</h3>
                  <p className="text-sm text-muted-foreground mt-1">{useCase.description}</p>
                </div>
              ))}
            </div>
          </section>

          {/* MM84 copy bar: worked examples with real numbers, then when not to use it. */}
          {tool.workedExamples && tool.workedExamples.length > 0 && (
            <section className="mt-12" aria-label={t('toolLandingPage.workedExamplesHeading')} data-section="tool-examples">
              <SectionHeading>{t('toolLandingPage.workedExamplesHeading')}</SectionHeading>
              <div className="grid gap-3 md:grid-cols-2">
                {tool.workedExamples.map((example) => (
                  <div key={example.title} className="rounded-md border border-edge bg-surface-2/40 p-4">
                    <h3 className="font-medium text-card-foreground">{example.title}</h3>
                    <p className="text-sm text-muted-foreground mt-1">{example.body}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* MM185: one section per size preset, each with its own anchor (#discord, #whatsapp,
              #email); the panel's chip and the anchor select each other. */}
          {tool.sizePresets && tool.sizePresets.length > 0 && (
            <section className="mt-12" aria-label={t('toolLandingPage.sizePresetsHeading')} data-section="tool-size-presets">
              <SectionHeading>{t('toolLandingPage.sizePresetsHeading')}</SectionHeading>
              <div className="grid gap-3 md:grid-cols-3">
                {tool.sizePresets.map((preset) => (
                  <section
                    key={preset.id}
                    id={preset.id}
                    className="scroll-mt-24 rounded-md border border-edge bg-surface-2/40 p-4 target:border-primary"
                    data-testid={`size-preset-${preset.id}`}
                  >
                    <h3 className="font-medium text-card-foreground">{preset.heading}</h3>
                    <p className="text-sm text-muted-foreground mt-1">{preset.body}</p>
                    <SizePresetLink id={preset.id}>{t('toolLandingPage.sizePresetUse')}</SizePresetLink>
                  </section>
                ))}
              </div>
            </section>
          )}

          {tool.whenNotToUse ? (
            <section className="mt-12" aria-label={t('toolLandingPage.whenNotToUseHeading')} data-section="tool-when-not">
              <SectionHeading>{t('toolLandingPage.whenNotToUseHeading')}</SectionHeading>
              <p className="text-card-foreground">{tool.whenNotToUse}</p>
            </section>
          ) : null}

          {/* Single guarded in-content ad — after substantial body copy, far
              from the tool panel/action buttons. Disabled by default via env.
              MM88: AdSlotFrame reserves the 280/300px box only when ads are on;
              with ads off there is no box (and no blank) in the HTML. */}
          {inContentSlot ? (
            <AdSlotFrame>
              <AdBanner
                adSlot={inContentSlot}
                placement="incontent"
                adPosition={`tool_${tool.slug}_incontent`}
              />
            </AdSlotFrame>
          ) : null}

          {/* Advanced details */}
          {tool.advancedDetails && tool.advancedDetails.length > 0 && (
            <details className="group mt-12 rounded-md border border-edge bg-surface-2/40 p-4" data-section="tool-advanced" data-track="tool.advanced">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold text-card-foreground [&::-webkit-details-marker]:hidden">
                <span>{t('toolLandingPage.advancedDetailsSummary')}</span>
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground transition-transform duration-[var(--dur-base)] ease-[var(--ease-instrument)] group-open:rotate-180"
                />
              </summary>
              <ul className="mt-3 list-disc pl-6 space-y-2 text-sm text-muted-foreground">
                {tool.advancedDetails.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </details>
          )}

          {/* Why Media Manipulator */}
          <section className="mt-12" aria-label={t('toolLandingPage.whyMediaManipulatorAriaLabel')} data-section="tool-why-mm">
            <SectionHeading>{t('toolLandingPage.whyMediaManipulatorHeading')}</SectionHeading>
            <ul className="space-y-2 list-disc pl-6 text-card-foreground">
              {tool.whyMediaManipulator.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>

          {/* Privacy note */}
          <section
            className="mt-12 flex items-start gap-3 rounded-lg border border-edge border-l-2 border-l-data bg-data/8 p-4"
            aria-label={t('toolLandingPage.privacyAriaLabel')}
            data-section="tool-privacy"
          >
            <Shield className="mt-0.5 h-5 w-5 shrink-0 text-data" />
            <div>
              <h2 className="text-base font-semibold text-card-foreground">{t('toolLandingPage.privacyHeading')}</h2>
              <p className="text-sm text-muted-foreground mt-1">{tool.privacyNote}</p>
            </div>
          </section>

          {/* FAQ — <details> keeps every Q/A in the server HTML (crawlable) */}
          {tool.faq.length > 0 && (
            <section className="mt-12" aria-label={t('toolLandingPage.faqAriaLabel')} data-section="tool-faq">
              <SectionHeading>{t('toolLandingPage.faqHeading')}</SectionHeading>
              <ul className="space-y-2 list-none">
                {tool.faq.map((item, idx) => (
                  <li
                    key={item.question}
                    className="overflow-hidden rounded-md border border-edge bg-surface-2/40"
                  >
                    <details className="group" data-track={`tool.faq.q${idx + 1}`}>
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-medium text-card-foreground transition-colors duration-[var(--dur-base)] ease-[var(--ease-instrument)] hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
                        <span className="min-w-0">{item.question}</span>
                        <ChevronDown
                          aria-hidden="true"
                          className="size-4 shrink-0 text-muted-foreground transition-transform duration-[var(--dur-base)] ease-[var(--ease-instrument)] group-open:rotate-180"
                        />
                      </summary>
                      <div className="border-t border-edge px-4 py-3 text-sm text-muted-foreground">
                        <p>{item.answer}</p>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {alternatives.length > 0 && (
            <section className="mt-12 grid gap-3 md:grid-cols-2" aria-label={alternatives[0].toolLink.label} data-section="tool-alternatives">
              {alternatives.map((alt) => (
                <Link
                  key={alt.slug}
                  href={alternativePath(alt.slug)}
                  data-track={`tool.alternative:${alt.slug}`}
                  data-testid="tool-alternative-link"
                  className="block rounded-md border border-edge bg-surface-2/40 p-4 transition-colors duration-[var(--dur-base)] ease-[var(--ease-instrument)] hover:border-edge-strong hover:bg-surface-2"
                >
                  <span className="font-medium text-card-foreground">{alt.toolLink.label}</span>
                  <span className="block text-sm text-muted-foreground mt-1">{alt.toolLink.description}</span>
                </Link>
              ))}
            </section>
          )}

          {/* Related links (filtered to review-safe destinations) */}
          {relatedLinks.length > 0 && (
            <section className="mt-12" aria-label={t('toolLandingPage.relatedToolsAriaLabel')} data-section="tool-related">
              <SectionHeading>{t('toolLandingPage.relatedToolsHeading')}</SectionHeading>
              <div className="grid gap-3 md:grid-cols-2">
                {relatedLinks.map((link) => (
                  <Link
                    key={link.to}
                    href={localizeHref(link.to, loc)}
                    data-track={`tool.related:${link.to.split(/[?#]/)[0].replace(/^\/+|\/+$/g, '').replace(/\//g, '.').replace(/[^a-z0-9.-]/g, '-').slice(0, 48) || 'home'}`}
                    className="block rounded-md border border-edge bg-surface-2/40 p-4 transition-colors duration-[var(--dur-base)] ease-[var(--ease-instrument)] hover:border-edge-strong hover:bg-surface-2"
                  >
                    <span className="font-medium text-card-foreground">{link.label}</span>
                    {link.description ? (
                      <span className="block text-sm text-muted-foreground mt-1">
                        {link.description}
                      </span>
                    ) : null}
                  </Link>
                ))}
              </div>
            </section>
          )}
          </>
          )}
        
      </Panel>
    </div>
  );
}
