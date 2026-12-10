/**
 * MM174 decision 1: the sitemap is exactly the set of indexable pages.
 *
 * Proved from the registries, not from a hand-kept list, in both directions:
 *  - Tool pages: for every slug in TOOL_PAGES (aliases included) and every
 *    locale, "listed in the sitemap" equals `isToolPageIndexable`, and the page
 *    head agrees (`buildToolMetadata`).
 *  - Every other page: each prerendered route under `app/(localized)/[lang]`
 *    is asked for its own metadata in every locale; "listed" equals "its robots
 *    rule says index".
 * Run with the full-index flag off (production today) and on (MM34).
 */
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Metadata } from 'next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import sitemap from './sitemap';
import { TOOL_PAGES } from '@/content/toolPages';
import { buildToolMetadata, isToolPageIndexable } from '@/lib/metadata';
import { localizeHref, locales, reviewedLocales } from '@/i18n/locales';
import { SITE_ORIGIN } from '@/lib/seo';

const LOCALIZED = join(__dirname, '(localized)', '[lang]');

type Route = { path: string; file: string; params: Record<string, string> };

/**
 * Every prerendered page under `app/(localized)/[lang]`: `<route>/page.tsx` →
 * `/<route>`. A dynamic segment (`[slug]`) is expanded through its page's
 * `generateStaticParams`, so a new prerendered route family (MM175's
 * `/alternatives/[slug]`) is covered without editing this test. A dynamic
 * segment with no static params (`[...rest]`, `r/[token]`) renders on demand
 * and is never listed.
 */
async function prerenderedRoutes(dir = LOCALIZED, params: Record<string, string> = {}): Promise<Route[]> {
  const out: Route[] = [];
  const segment = relative(LOCALIZED, dir).split(sep).join('/');
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (!statSync(full).isDirectory()) {
      if (name === 'page.tsx') {
        const path = segment ? `/${segment}` : '/';
        out.push({ path: path.replace(/\[([^\]]+)\]/g, (_, k: string) => params[k]), file: full, params });
      }
      continue;
    }
    const dynamic = /^\[([^.\]]+)\]$/.exec(name)?.[1];
    if (!dynamic) {
      if (!name.startsWith('[')) out.push(...(await prerenderedRoutes(full, params)));
      continue;
    }
    const pageFile = join(full, 'page.tsx');
    if (!existsSync(pageFile)) continue;
    const mod = (await import(/* @vite-ignore */ pageFile)) as { generateStaticParams?: (a: unknown) => unknown };
    if (!mod.generateStaticParams) continue;
    const sets = (await mod.generateStaticParams({ params: { lang: 'en', ...params } })) as Record<string, string>[];
    for (const set of sets) out.push(...(await prerenderedRoutes(full, { ...params, [dynamic]: set[dynamic] })));
  }
  return out;
}

const addressOf = (path: string, code: string) => {
  const p = localizeHref(path, code);
  return p === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${p}`;
};

const listed = () => new Set(sitemap().map((e) => e.url));

type PageParams = { params: Promise<Record<string, string>> };
type PageModule = {
  default: (p: PageParams) => unknown;
  generateMetadata?: (p: PageParams) => Promise<Metadata> | Metadata;
  metadata?: Metadata;
};

/** True when calling the page throws Next's notFound() (the 404 boundary renders, `noindex`). */
async function rendersNotFound(mod: PageModule, params: Record<string, string>): Promise<boolean> {
  try {
    await mod.default({ params: Promise.resolve(params) });
    return false;
  } catch (e) {
    return String((e as { digest?: string })?.digest ?? '').includes('404');
  }
}

/**
 * May the page at `file` be indexed in the locale with `prefix`? Read from its
 * own head: generateMetadata, else static metadata. A page with no robots rule
 * inherits the layout's (indexable in production) unless the page itself is a
 * 404 there (`/translate-guide` outside translator deployments).
 */
async function pageIndexes(route: Route, prefix: string): Promise<{ indexable: boolean; robots: Metadata['robots'] }> {
  const mod = (await import(/* @vite-ignore */ route.file)) as PageModule;
  const params = { ...route.params, lang: prefix };
  const meta = mod.generateMetadata ? await mod.generateMetadata({ params: Promise.resolve(params) }) : mod.metadata;
  const robots = meta?.robots;
  if (robots == null) return { indexable: !(await rendersNotFound(mod, params)), robots };
  return { indexable: typeof robots === 'object' && (robots as { index?: boolean }).index !== false, robots };
}

/** A robots rule from metadata: absent or `index` not false. */
const indexes = (robots: Metadata['robots']) =>
  robots == null || (typeof robots === 'object' && (robots as { index?: boolean }).index !== false);

afterEach(() => vi.unstubAllEnvs());

describe.each(['', 'true'])('MM174 decision 1 (NEXT_PUBLIC_SEO_FULL_INDEX=%j)', (flag) => {
  it('finds the tool registry and the prerendered routes', async () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', flag);
    expect(TOOL_PAGES.length).toBeGreaterThanOrEqual(138);
    const paths = (await prerenderedRoutes()).map((r) => r.path);
    expect(paths).toEqual(expect.arrayContaining(['/', '/blog', '/changelog', '/tools', '/pricing', '/tools/compress-video']));
    expect(paths.some((p) => p.includes('['))).toBe(false);
  });

  it('tool pages: for every slug and every locale, in the sitemap ⇔ isToolPageIndexable ⇔ the head says index', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', flag);
    const urls = listed();
    let indexable = 0;
    for (const { slug } of TOOL_PAGES) {
      for (const l of locales) {
        const expected = isToolPageIndexable(slug, l.code);
        const url = addressOf(`/tools/${slug}`, l.code);
        expect(urls.has(url), `${l.code} ${slug}`).toBe(expected);
        expect(indexes(buildToolMetadata(slug, l.code).robots), `${l.code} ${slug} head`).toBe(expected);
        if (expected) indexable += 1;
      }
    }
    // Only reviewed locales can carry an indexable tool page.
    const reviewedPrefixes = new Set(reviewedLocales.map((l) => l.prefix));
    for (const u of urls) {
      const first = new URL(u).pathname.split('/')[1];
      if (locales.some((l) => l.prefix === first)) expect(reviewedPrefixes.has(first), u).toBe(true);
    }
    expect(indexable).toBeGreaterThan(0);
  });

  it('every other page: in the sitemap ⇔ its own metadata says index, in every locale', { timeout: 60_000 }, async () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', flag);
    const urls = listed();
    const covered = new Set<string>();
    for (const route of await prerenderedRoutes()) {
      for (const l of locales) {
        const { indexable, robots } = await pageIndexes(route, l.prefix);
        const url = addressOf(route.path, l.code);
        expect(urls.has(url), `${l.code} ${route.path} (robots ${JSON.stringify(robots)})`).toBe(indexable);
        covered.add(url);
      }
    }
    // Every <loc> is a prerendered page or a tool page: nothing listed falls outside both checks.
    for (const u of urls) {
      const path = new URL(u).pathname;
      const neutral = path.replace(/^\/(de|ru|uk)(?=\/|$)/, '') || '/';
      const isTool = /^\/tools\/[^/]+$/.test(neutral) && TOOL_PAGES.some((t) => neutral === `/tools/${t.slug}`);
      expect(covered.has(u) || isTool, u).toBe(true);
    }
  });
});
