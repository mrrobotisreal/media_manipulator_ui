import type { Metadata } from 'next';
import { Aperture, Clapperboard, Shield, Spline } from 'lucide-react';
import { buildMetadata } from '@/lib/metadata';
import { JsonLd } from '@/components/seo/json-ld';
import type { ToolPageContent } from '@/content/toolPages';
import { getLocalizedToolPages } from '@/i18n/toolPageContent';
import { REVIEW_CATALOG_SLUGS, indexableToolSlugs } from '@/content/reviewAllowlist';
import { isSeoFullIndex } from '@/lib/seoFlags';
import { Panel } from '@/components/darkroom/panel';
import { EditorIcon } from '@/components/editor-icon';
import { FeaturedEditorCard } from '@/components/featured-editor-card';
import { InteractiveHoverLink } from '@/components/magicui/interactive-hover-button';
import ToolCatalog, { type ToolCatalogLabels } from '@/components/tools/tool-catalog';
import { buildCatalogTools, toCatalogEditor } from '@/components/tools/tool-catalog-data';
import { resolveLangParam } from '@/lib/i18n/routeLocale';
import { defaultLocale, localizeHref } from '@/i18n/locales';
import { getServerMetadataT, getServerT } from '@/lib/i18n/server';
import { SITE_NAME } from '@/lib/seo';
import { PHOTO_BRAND } from '@/lib/photo/brand';
import { getSeoOverride } from '@/lib/seoOverrides';
import { EDITORS, editorDescriptorKey } from '@/lib/editors';
import { RESTORATION_HREF, RestorationFeatureCard } from '@/components/restoration/restoration-feature-card';
import { loadRestoreCapabilities } from '@/lib/loadRestoreCapabilities';
import { restorationCardCopy } from '@/lib/restoreFeatureCopy';
import { Breadcrumbs } from '@/components/seo/breadcrumbs';

// MM189: Medi's entry in MM181's list of editors (its address, mark and descriptor key).
const MEDI_EDITOR = EDITORS.find((editor) => editor.id === 'assistant')!;

type PageParams = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { lang } = await params;
  const locale = resolveLangParam(lang);
  const meta = buildMetadata('/tools', locale);
  // MM92: a locale with no hand-written SEO override used to fall back to the
  // English <title>/description. Reuse the page's own localized heading and
  // intro instead, mirroring what /voices does. The six override locales and
  // English are unchanged.
  if (locale === defaultLocale || getSeoOverride('/tools', locale)) return meta;
  const t = getServerMetadataT('interface', locale);
  const title = `${t('interface:toolsIndex.title')} | ${SITE_NAME}`;
  const description = t('interface:toolsIndex.intro');
  return {
    ...meta,
    title,
    description,
    openGraph: { ...meta.openGraph, title, description },
    twitter: { ...meta.twitter, title, description },
  };
}

export default async function ToolsIndexPage({ params }: PageParams) {
  const { lang } = await params;
  const locale = resolveLangParam(lang);
  const t = getServerT('interface', locale);
  // EVERY tool page is listed here: /tools is the catalog. Derived per-request
  // from the LOCALIZED tool pages (names/taglines come from TOOL_PAGE_OVERRIDES,
  // like the home-page grid) — a module-scope list built from TOOL_PAGES would
  // bake English into every locale's prerender.
  //
  // The review allowlist no longer decides what is LISTED, only what is
  // indexed: allowlisted tools are starred and sorted first in their group, and
  // the rest render exactly like them. (Until 2026-10-28 this page filtered to
  // the 17 allowlisted slugs, which hid the whole Audio category and ~60 tools
  // that the home-page converter offered with no page to find them from.)
  //
  // MM84 review mode (flag off): the 24 copy-bar tools are full cards; every
  // other non-alias tool is in a collapsed, server-rendered "All tools" list per
  // category with rel="nofollow"; alias pages are not listed at all (search
  // finds their primary). With NEXT_PUBLIC_SEO_FULL_INDEX on, all full cards.
  const localizedPages: ToolPageContent[] = getLocalizedToolPages(locale);
  const contentStudio = localizedPages.find((tool) => tool.slug === 'content-studio');
  // MM48: Motion is featured beside Darkroom, never in the category grid.
  const motion = localizedPages.find((tool) => tool.slug === 'motion');
  // MM100: Aperture is featured beside them.
  const aperture = localizedPages.find((tool) => tool.slug === 'aperture');
  // MM189: Medi, the AI copilot, is the fourth featured card (it was in no list on this page).
  const medi = localizedPages.find((tool) => tool.slug === 'medi');
  // MM194: AI video restoration is the fifth featured card, its numbers from the capabilities
  // response (ISR); no card while the server has restoration switched off.
  const restoration = restorationCardCopy(await loadRestoreCapabilities(), t, locale);
  const catalogTools = buildCatalogTools(localizedPages, {
    featuredSlugs: new Set<string>(indexableToolSlugs()),
    listedSlugs: new Set<string>(REVIEW_CATALOG_SLUGS),
    fullIndex: isSeoFullIndex(),
    // The "Also: …" alias line is part of the tagline, so it is localized here
    // with the rest of the server-only `toolsIndex.*` strings.
    alsoLine: t('toolsIndex.alsoLine'),
  });
  // MM189: the search finds Medi (by name or by "AI copilot") and opens /tools/medi; it stays
  // out of the grid, which lists tools, not editors.
  const searchEditors = medi ? [toCatalogEditor(medi, t(editorDescriptorKey(MEDI_EDITOR.id)))] : [];
  // Resolved here because `toolsIndex.*` lives in the server-only `pages`
  // shard; the client catalog cannot translate them itself. The two templated
  // strings are passed with their placeholders intact (the server `t` leaves
  // a `{{name}}` alone when no value is supplied), and the catalog fills them.
  const raw = (key: string) => t(key);
  const catalogLabels: ToolCatalogLabels = {
    categories: {
      image: t('toolsIndex.categories.image'),
      photo: t('toolsIndex.categories.photo', { values: { brand: PHOTO_BRAND } }),
      video: t('toolsIndex.categories.video'),
      audio: t('toolsIndex.categories.audio'),
      ai: t('toolsIndex.categories.ai'),
      metadata: t('toolsIndex.categories.metadata'),
    },
    groups: {
      edit: t('toolsIndex.groups.edit'),
      convert: t('toolsIndex.groups.convert'),
      ai: t('toolsIndex.groups.ai'),
      privacy: t('toolsIndex.groups.privacy'),
      editor: t('toolsIndex.groups.editor'),
    },
    searchPlaceholder: t('toolsIndex.searchPlaceholder'),
    searchAriaLabel: t('toolsIndex.searchAriaLabel'),
    showingCount: raw('toolsIndex.showingCount'),
    categoriesAriaLabel: t('toolsIndex.categoriesAriaLabel'),
    allCategories: t('toolsIndex.allCategories'),
    noResults: raw('toolsIndex.noResults'),
    popular: t('toolsIndex.popular'),
    moreTools: raw('toolsIndex.moreTools'),
  };
  return (
    <>
      <JsonLd path="/tools" locale={locale} />
      {/* MM155 decision 9: the page's animations run regardless of OS "Reduce motion". */}
      <div className="mm-motion-always max-w-6xl mx-auto my-2 px-4">
        <Panel level="1">
            <Breadcrumbs path="/tools" locale={locale} />
            <header className="mb-6" data-section="tools-header">
              <h1 className="text-3xl md:text-4xl font-bold text-card-foreground">
                {t('toolsIndex.title')}
              </h1>
              <p className="text-lg text-muted-foreground mt-3 max-w-3xl">
                {t('toolsIndex.intro')}
              </p>
            </header>

            {/* Featured editors (MM155 decisions 2-3). Darkroom is the page's one focal
                moment: Backlight halo, a lazy teal Border Beam after idle and the Magic Card
                spotlight, the home card's treatment. Motion and Aperture get the spotlight and
                a teal hairline on hover/focus only, so nothing else moves at rest. The beam and
                the hairline replace the old border-l-2 rail (banned by the design floor). */}
            {contentStudio && (
              <FeaturedEditorCard
                variant="focal"
                testId="tools-featured-darkroom"
                section="tools-featured-darkroom"
                track="tools.featured:content-studio"
                className="mb-8"
                href={localizeHref('/tools/content-studio', locale)}
                icon={<Clapperboard aria-hidden="true" className="h-7 w-7 text-data" />}
                title={contentStudio.name}
                badge={t('toolsIndex.multiTrackEditor')}
                body={contentStudio.tagline}
                cta={t('toolsIndex.open')}
              />
            )}

            {/* Featured: Motion (MM48) */}
            {motion && (
              <FeaturedEditorCard
                variant="quiet"
                linkTestId="tools-featured-motion"
                section="tools-featured-motion"
                track="tools.featured:motion"
                className="mb-8"
                href={localizeHref('/tools/motion', locale)}
                icon={<Spline aria-hidden="true" className="h-7 w-7 text-data" />}
                title={motion.name}
                badge={t('toolsIndex.svgAnimationEditor')}
                body={motion.tagline}
                cta={t('toolsIndex.open')}
              />
            )}

            {/* Featured: Aperture (MM100) */}
            {aperture && (
              <FeaturedEditorCard
                variant="quiet"
                linkTestId="tools-featured-aperture"
                section="tools-featured-aperture"
                track="tools.featured:aperture"
                className="mb-8"
                href={localizeHref('/tools/aperture', locale)}
                icon={<Aperture aria-hidden="true" className="h-7 w-7 text-data" />}
                title={aperture.name}
                badge={t('toolsIndex.photoEditor')}
                body={aperture.tagline}
                cta={t('toolsIndex.open')}
              />
            )}

            {/* Featured: Medi (MM189). Quiet like Motion and Aperture; its badge is MM181's
                "AI copilot" descriptor and its icon is Medi's own mark, drawn in the same tile. */}
            {medi && (
              <FeaturedEditorCard
                variant="quiet"
                linkTestId="tools-featured-medi"
                section="tools-featured-medi"
                track="tools.featured:medi"
                className="mb-8"
                href={localizeHref(MEDI_EDITOR.href, locale)}
                icon={<EditorIcon editor={MEDI_EDITOR} className="size-7" />}
                title={medi.name}
                badge={t(editorDescriptorKey(MEDI_EDITOR.id))}
                body={medi.tagline}
                cta={t('toolsIndex.open')}
              />
            )}

            {/* Featured: AI video restoration (MM194 decision 3). Quiet like the three cards above;
                a tool, not an editor, so it also keeps its card in the AI tools grid. */}
            {restoration && (
              <RestorationFeatureCard
                copy={restoration}
                href={localizeHref(RESTORATION_HREF, locale)}
                track="tools.featured:video-restoration"
                section="tools-featured-video-restoration"
                linkTestId="tools-featured-video-restoration"
                className="mb-8"
              />
            )}

            {/* The catalog: search, category tabs, every tool grouped. */}
            <ToolCatalog tools={catalogTools} labels={catalogLabels} editors={searchEditors} />

            {/* Privacy / file-handling. MM155 decision 6: no animation; the MM147 raised
                surface instead of a coral wash, so coral stays with the active tab and the
                primary link. */}
            <section
              className="my-8 flex items-start gap-3 rounded-lg border border-edge bg-surface-raised p-4 shadow-[inset_0_1px_0_var(--edge-highlight),var(--shadow-raised)]"
              aria-label={t('toolsIndex.privacyAriaLabel')}
              data-section="tools-privacy"
            >
              <Shield className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <div>
                <h2 className="text-base font-semibold text-card-foreground">
                  {t('toolsIndex.privacyTitle')}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t('toolsIndex.privacyBody')}
                </p>
              </div>
            </section>

            {/* Learn more */}
            <section className="my-8" aria-label={t('toolsIndex.learnMoreAriaLabel')} data-section="tools-learn-more">
              <h2 className="text-2xl font-semibold text-card-foreground mb-3">{t('toolsIndex.newHereTitle')}</h2>
              <p className="text-sm text-muted-foreground mb-3">
                {t('toolsIndex.newHereBody')}
              </p>
              {/* MM155 decision 5: the MM148 Interactive Hover links. */}
              <div className="flex flex-wrap gap-2 text-sm">
                <InteractiveHoverLink tone="primary" href={localizeHref('/tutorials', locale)} data-track="tools.learn:browse-tutorials">
                  {t('toolsIndex.browseAllTutorials')}
                </InteractiveHoverLink>
                <InteractiveHoverLink tone="quiet" href={localizeHref('/tutorials/content-studio', locale)}>
                  {t('toolsIndex.darkroomTutorial')}
                </InteractiveHoverLink>
                <InteractiveHoverLink tone="quiet" href={localizeHref('/tutorials/motion', locale)}>
                  {t('toolsIndex.motionTutorial')}
                </InteractiveHoverLink>
                <InteractiveHoverLink tone="quiet" href={localizeHref('/tutorials/aperture', locale)}>
                  {t('toolsIndex.apertureTutorial', { values: { brand: PHOTO_BRAND } })}
                </InteractiveHoverLink>
                {/* MM189: Medi's tutorial beside the three editors'. */}
                <InteractiveHoverLink tone="quiet" href={localizeHref('/tutorials/medi', locale)}>
                  {t('toolsIndex.mediTutorial', { values: { brand: MEDI_EDITOR.brand } })}
                </InteractiveHoverLink>
                <InteractiveHoverLink tone="quiet" href={localizeHref('/how-it-works', locale)}>
                  {t('toolsIndex.howItWorks')}
                </InteractiveHoverLink>
              </div>
            </section>

        </Panel>
      </div>
    </>
  );
}
