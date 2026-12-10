'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Search, Star } from 'lucide-react';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';
import { analytics, EVENTS } from '@/lib/analytics';
import { cn } from '@/lib/utils';
import { MagicCard } from '@/components/magicui/magic-card';
import { ShineBorder } from '@/components/magicui/shine-border';
import { EditorLabel } from '@/components/editor-label';
import { CatalogCount } from '@/components/tools/catalog-count';
import {
  CATALOG_CATEGORY_ORDER,
  CATALOG_GROUP_ORDER,
  type CatalogCategory,
  type CatalogEditor,
  type CatalogGroup,
  type CatalogTool,
} from '@/components/tools/tool-catalog-data';

export type { CatalogCategory, CatalogEditor, CatalogGroup, CatalogTool } from '@/components/tools/tool-catalog-data';

/**
 * Every string the catalog renders, resolved by the SERVER page from the
 * `toolsIndex.*` keys. Those keys live in the server-only `pages` shard, which
 * never reaches the client i18next instance, so this client component cannot
 * call `t()` for them itself. Templates keep their `{{count}}` / `{{total}}` /
 * `{{query}}` placeholders and are filled in here.
 */
export interface ToolCatalogLabels {
  categories: Record<CatalogCategory, string>;
  groups: Record<CatalogGroup, string>;
  searchPlaceholder: string;
  searchAriaLabel: string;
  /** Template with {{count}} and {{total}}. */
  showingCount: string;
  categoriesAriaLabel: string;
  allCategories: string;
  /** Template with {{query}}. */
  noResults: string;
  popular: string;
  /**
   * MM84 review mode: summary of the collapsed list of a category's remaining
   * tools. Template with {{count}} and {{category}}.
   */
  moreTools: string;
}

interface ToolCatalogProps {
  tools: CatalogTool[];
  labels: ToolCatalogLabels;
  /**
   * MM189: featured editors the search can find (Medi). They are never in the grid, the tabs or
   * the count; a match shows above the results, under the "Editors" group label, whatever tab is
   * active.
   */
  editors?: CatalogEditor[];
}

const fill = (template: string, vars: Record<string, string | number>) =>
  template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => String(vars[k] ?? ''));

/**
 * The /tools catalog body: a search box, category tabs, and every tool grouped
 * by category and then by Convert / Edit / AI / Privacy, with the review
 * allowlisted ("popular") tools first in each group and marked with a star.
 *
 * Client component because search and tab state are interactive; the data is
 * prepared by the server page so the localised names come from
 * getLocalizedToolPages, never from English baked into a module.
 */
const NO_EDITORS: CatalogEditor[] = [];

export default function ToolCatalog({ tools, labels, editors = NO_EDITORS }: ToolCatalogProps) {
  const categoryLabels = labels.categories;
  const localized = useLocalizedHref();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CatalogCategory | 'all'>('all');

  const normalizedQuery = query.trim().toLowerCase();
  const visible = useMemo(() => {
    const words = normalizedQuery.split(/\s+/).filter(Boolean);
    return tools.filter((tool) => {
      if (category !== 'all' && tool.category !== category) return false;
      return words.every((w) => tool.search.includes(w));
    });
  }, [tools, category, normalizedQuery]);

  // MM189: only while searching, so browsing the page shows the editors once, as featured cards.
  const matchedEditors = useMemo(() => {
    const words = normalizedQuery.split(/\s+/).filter(Boolean);
    if (words.length === 0) return NO_EDITORS;
    return editors.filter((editor) => words.every((w) => editor.search.includes(w)));
  }, [editors, normalizedQuery]);

  const counts = useMemo(() => {
    const out: Record<string, number> = { all: tools.length };
    for (const tool of tools) out[tool.category] = (out[tool.category] ?? 0) + 1;
    return out;
  }, [tools]);

  const sections = useMemo(() => {
    const byCategory = new Map<CatalogCategory, Map<CatalogGroup, CatalogTool[]>>();
    for (const tool of visible) {
      if (tool.category === 'contentStudio' || tool.category === 'motion') continue;
      const cat = tool.category;
      if (!byCategory.has(cat)) byCategory.set(cat, new Map());
      const groups = byCategory.get(cat)!;
      if (!groups.has(tool.group)) groups.set(tool.group, []);
      groups.get(tool.group)!.push(tool);
    }
    return CATALOG_CATEGORY_ORDER.filter((cat) => byCategory.has(cat)).map((cat) => ({
      category: cat,
      groups: CATALOG_GROUP_ORDER.filter((g) => byCategory.get(cat)!.get(g)?.some((t) => t.listed)).map((g) => ({
        group: g,
        tools: byCategory.get(cat)!.get(g)!.filter((t) => t.listed).sort((a, b) => Number(b.featured) - Number(a.featured) || a.name.localeCompare(b.name)),
      })),
      // MM84 review mode: the category's other tools, collapsed and nofollow.
      more: [...byCategory.get(cat)!.values()].flat().filter((t) => !t.listed).sort((a, b) => a.name.localeCompare(b.name)),
    }));
  }, [visible]);

  const onSearch = (next: string) => {
    setQuery(next);
    if (next.trim().length === 3 || (next.trim().length > 3 && next.trim().length % 4 === 0)) {
      analytics.track(EVENTS.FEATURE_USED, { feature: 'tool_catalog', action: 'search', value: next.trim().length });
    }
  };
  const onCategory = (next: CatalogCategory | 'all') => {
    setCategory(next);
    analytics.track(EVENTS.FEATURE_USED, { feature: 'tool_catalog', action: 'filter', value: next });
  };

  // MM155 decision 4: the MM148 chip mechanics on the category tabs. The active tab is the
  // coral fill with its dot showing (a second, non-colour cue for "selected"); an inactive
  // tab gets a coral hairline and the dot slides in on hover or keyboard focus. Both carry a
  // 1px border, so switching tabs never changes a tab's size. Transform/opacity only.
  const tabClass = (active: boolean) =>
    cn(
      'group/tab relative rounded-full border px-3 py-1.5 text-sm transition-[border-color,background-color,color] duration-[var(--dur-base)] ease-[var(--ease-instrument)]',
      active
        ? 'border-primary bg-primary text-primary-foreground'
        : 'border-border bg-card text-card-foreground hover:border-primary focus-visible:border-primary',
    );
  const tabDot = (active: boolean) =>
    cn(
      'absolute top-1/2 left-1.5 size-1.5 -translate-y-1/2 rounded-full transition-[transform,opacity] duration-[var(--dur-base)] ease-[var(--ease-instrument)]',
      active
        ? 'translate-x-0 scale-100 bg-primary-foreground opacity-100'
        : '-translate-x-1 scale-0 bg-primary opacity-0 group-hover/tab:translate-x-0 group-hover/tab:scale-100 group-hover/tab:opacity-100 group-focus-visible/tab:translate-x-0 group-focus-visible/tab:scale-100 group-focus-visible/tab:opacity-100',
    );
  const tabLabel = (active: boolean) =>
    cn(
      'inline-block transition-transform duration-[var(--dur-base)] ease-[var(--ease-instrument)]',
      active ? 'translate-x-1' : 'group-hover/tab:translate-x-1 group-focus-visible/tab:translate-x-1',
    );

  return (
    <div data-testid="tool-catalog">
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between" data-section="tools-search">
        {/* MM155 decision 4: a Shine Border runs round the box while it has focus. Pure CSS:
            the ring is display:none (so its keyframe is not running) until the label has
            :focus-within. It sits just outside the input, where the old focus ring was, and
            the input's own border turns coral, so focus is visible at every frame of the
            sweep. */}
        <label className="group/search relative block w-full rounded-lg md:max-w-md">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => onSearch(e.target.value)}
            placeholder={labels.searchPlaceholder}
            aria-label={labels.searchAriaLabel}
            data-testid="tool-catalog-search"
            className="w-full rounded-lg border border-input bg-input py-2 pl-9 pr-3 text-sm text-card-foreground transition-[border-color] duration-[var(--dur-base)] ease-[var(--ease-instrument)] focus:border-primary focus:outline-none"
          />
          <ShineBorder borderWidth={2} className="-inset-[3px] hidden size-auto rounded-[11px] group-focus-within/search:block" />
        </label>
        <CatalogCount template={labels.showingCount} count={visible.length} total={tools.length} />
      </div>

      <nav aria-label={labels.categoriesAriaLabel} className="mb-6 flex flex-wrap gap-2">
        <button type="button" onClick={() => onCategory('all')} className={tabClass(category === 'all')} aria-pressed={category === 'all'}>
          <span aria-hidden="true" className={tabDot(category === 'all')} />
          <span className={tabLabel(category === 'all')}>
            {labels.allCategories} <span className="opacity-70">{counts.all}</span>
          </span>
        </button>
        {CATALOG_CATEGORY_ORDER.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => onCategory(cat)}
            className={tabClass(category === cat)}
            aria-pressed={category === cat}
            data-testid={`tool-catalog-tab-${cat}`}
          >
            <span aria-hidden="true" className={tabDot(category === cat)} />
            <span className={tabLabel(category === cat)}>
              {categoryLabels[cat]} <span className="opacity-70">{counts[cat] ?? 0}</span>
            </span>
          </button>
        ))}
      </nav>

      {matchedEditors.length > 0 && (
        <section className="my-8" aria-label={labels.groups.editor} data-testid="tool-catalog-editors" data-section="tools-search-editors">
          <h2 className="mb-3 text-2xl font-semibold text-card-foreground">{labels.groups.editor}</h2>
          <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {matchedEditors.map((editor) => (
              <li key={editor.slug}>
                {/* The grid card's look (MM155), with the editor's descriptor beside its name. */}
                <MagicCard asChild tone="primary" strength="quiet" gradientSize={220} className="rounded-lg">
                  <Link
                    href={localized(`/tools/${editor.slug}`)}
                    className="block h-full rounded-lg border border-border bg-background/40 p-4"
                    data-testid={`tool-card-${editor.slug}`}
                    data-track={`tools.card:${editor.slug}`}
                  >
                    <span className="block font-medium text-card-foreground">
                      <EditorLabel brand={editor.name} descriptor={editor.descriptor} descriptorClassName="font-normal text-muted-foreground" />
                    </span>
                    <span className="mt-1 block text-sm text-muted-foreground">{editor.tagline}</span>
                  </Link>
                </MagicCard>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sections.length === 0 ? (
        // An editor match is a result: "No tools match" under it would contradict it.
        matchedEditors.length > 0 ? null : (
        <p className="rounded-lg border border-border bg-background/40 p-6 text-center text-sm text-muted-foreground" data-testid="tool-catalog-empty">
          {fill(labels.noResults, { query })}
        </p>
        )
      ) : (
        sections.map(({ category: cat, groups, more }) => (
          <section key={cat} className="my-8" aria-label={categoryLabels[cat]} data-testid={`tool-catalog-section-${cat}`} data-section={`tools-group-${cat}`}>
            <h2 className="mb-3 text-2xl font-semibold text-card-foreground">{categoryLabels[cat]}</h2>
            {groups.map(({ group, tools: groupTools }) => (
              <div key={group} className="mb-5">
                {groups.length > 1 && (
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {labels.groups[group]}
                  </h3>
                )}
                <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {groupTools.map((tool) => (
                    <li key={tool.slug}>
                      {/* MM155 decision 4: a quiet coral Magic Card spotlight on hover and
                          keyboard focus. CSS gradients driven by two CSS variables the pointer
                          writes straight onto the link: no React render per move, no
                          `motion`, nothing running at rest across the grid. */}
                      <MagicCard asChild tone="primary" strength="quiet" gradientSize={220} className="rounded-lg">
                        <Link
                          href={localized(`/tools/${tool.slug}`)}
                          className="block h-full rounded-lg border border-border bg-background/40 p-4"
                          data-testid={`tool-card-${tool.slug}`}
                          data-track={`tools.card:${tool.slug}`}
                        >
                        <span className="flex items-start gap-2">
                          <span className="font-medium text-card-foreground">{tool.name}</span>
                          {tool.featured && (
                            <Star aria-label={labels.popular} className="mt-1 size-3.5 shrink-0 fill-premium text-premium" />
                          )}
                        </span>
                        <span className="mt-1 block text-sm text-muted-foreground">{tool.tagline}</span>
                        </Link>
                      </MagicCard>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {more.length > 0 && (
              // MM84: closed by default and server-rendered, so the list works
              // without JS; a search opens it so matches are never hidden.
              <details
                key={normalizedQuery ? 'search' : 'browse'}
                open={normalizedQuery.length > 0}
                className="group rounded-lg border border-border bg-background/40"
                data-testid={`tool-catalog-more-${cat}`}
                data-track={`tools.more:${cat}`}
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 text-sm font-medium text-card-foreground [&::-webkit-details-marker]:hidden">
                  <span>{fill(labels.moreTools, { count: more.length, category: categoryLabels[cat] })}</span>
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                </summary>
                <ul className="grid gap-x-4 gap-y-1 border-t border-border px-4 py-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  {more.map((tool) => (
                    <li key={tool.slug}>
                      <Link
                        href={localized(`/tools/${tool.slug}`)}
                        rel="nofollow"
                        className="inline-flex min-h-11 items-center text-muted-foreground underline-offset-4 hover:text-card-foreground hover:underline"
                        data-testid={`tool-link-${tool.slug}`}
                        data-track={`tools.link:${tool.slug}`}
                        title={tool.tagline}
                      >
                        {tool.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        ))
      )}
    </div>
  );
}
