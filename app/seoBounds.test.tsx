/**
 * MM186, one render pass over every indexable page in English and the reviewed locales:
 * - decision 4 (growth spec §3.1 rules 1 and 9): a title of 30 to 60 characters, a meta
 *   description of 70 to 155, and exactly one H1 with text;
 * - decision 5 (spec §4.5): every HowTo step address points at an element on the page, and
 *   every FAQ question in the page's FAQPage data is in the page's visible text;
 * - decision 6 (spec §4.3): no followed link from the page to a page outside the listed set.
 *
 * "Indexable" is read from the sitemap, which `app/sitemap.registry.test.ts` proves
 * is exactly the set of indexable pages, so a page that becomes indexable is held to
 * the bounds without editing this file. Each address is resolved to its page module
 * under `app/(localized)/[lang]`; the title and description are the page's own
 * `generateMetadata` output and the H1 is counted in its server-rendered HTML.
 * Lengths are Unicode code points of the final string, as the spec counts them.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import { prerender } from 'react-dom/static';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

import sitemap from './sitemap';
import { locales, stripLocalePrefix } from '@/i18n/locales';
import { ALTERNATIVES_PREFIX } from '@/content/alternatives';
import { getToolSlugFromHref, isReviewListedToolSlug } from '@/content/reviewAllowlist';
import { tiersFixture } from '@/lib/billing/test-utils';

// MM209: /pricing also reads the public switches; off here (the connector row stays hidden).
vi.mock('@/lib/auth/loadTiers', () => ({ loadPublicTiers: async () => tiersFixture({ withPhoto: true }), loadPublicFeatures: async () => null }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/components/tools/tool-analytics-boundary', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/components/tools/embedded-tool-panel-client', () => ({ default: () => <div data-testid="panel" /> }));
vi.mock('@/components/history/recent-strip', () => ({ RecentStrip: () => null }));
vi.mock('@/components/ad-banner', () => ({ default: () => <div data-testid="ad" /> }));
vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => null }));
vi.mock('@/components/promo/lazy-border-beam', () => ({ LazyBorderBeam: () => null }));
// Client islands call the router hooks; on the server pass they only need a stable value.
vi.mock('next/navigation', async (orig) => ({
  ...(await orig<typeof import('next/navigation')>()),
  useRouter: () => ({ push: () => undefined, replace: () => undefined, prefetch: () => undefined, back: () => undefined, refresh: () => undefined }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

export const TITLE_MIN = 30;
export const TITLE_MAX = 60;
export const DESC_MIN = 70;
export const DESC_MAX = 155;

const LOCALIZED = join(__dirname, '(localized)', '[lang]');
const chars = (s: string) => [...s].length;

type PageModule = {
  default: (p: { params: Promise<Record<string, string>> }) => Promise<ReactElement> | ReactElement;
  generateMetadata?: (p: { params: Promise<Record<string, string>> }) => Promise<Metadata> | Metadata;
  metadata?: Metadata;
};

/** `https://host/de/tools/x` → the page module file and its params. */
function resolve(url: string): { label: string; file: string; params: Record<string, string> } {
  const pathname = new URL(url).pathname;
  const first = pathname.split('/')[1];
  const loc = locales.find((l) => l.prefix === first && l.code !== 'en-US');
  const lang = loc ? loc.prefix : 'en';
  const path = (loc ? pathname.slice(first.length + 1) : pathname).replace(/\/$/, '') || '/';
  const direct = join(LOCALIZED, path === '/' ? '' : path, 'page.tsx');
  if (existsSync(direct)) return { label: pathname, file: direct, params: { lang } };
  const tool = /^\/tools\/([^/]+)$/.exec(path);
  if (tool) return { label: pathname, file: join(LOCALIZED, 'tools', '[slug]', 'page.tsx'), params: { lang, slug: tool[1] } };
  const alt = /^\/alternatives\/([^/]+)$/.exec(path);
  if (alt) return { label: pathname, file: join(LOCALIZED, 'alternatives', '[slug]', 'page.tsx'), params: { lang, slug: alt[1] } };
  throw new Error(`no page module for ${url}`);
}

type Rendered = { label: string; title: string; description: string; html: string };

/** Each address is rendered once; every check below reads the same result. */
const cache = new Map<string, Promise<Rendered>>();
function render(url: string): Promise<Rendered> {
  let hit = cache.get(url);
  if (!hit) {
    hit = (async () => {
      const { label, file, params } = resolve(url);
      const mod = (await import(/* @vite-ignore */ file)) as PageModule;
      const props = { params: Promise.resolve(params) };
      const meta = (mod.generateMetadata ? await mod.generateMetadata(props) : mod.metadata) ?? {};
      // Client islands that read through TanStack Query need a client; nothing is fetched on this pass.
      // prerender waits for Suspense boundaries (lazy islands), as the build does.
      const { prelude } = await prerender(<QueryClientProvider client={new QueryClient()}>{await mod.default(props)}</QueryClientProvider>);
      const html = await new Response(prelude).text();
      return { label, title: titleOf(meta), description: typeof meta.description === 'string' ? meta.description : '', html };
    })();
    cache.set(url, hit);
  }
  return hit;
}

const decode = (s: string) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

const titleOf = (m: Metadata): string => {
  const t = m.title;
  if (typeof t === 'string') return t;
  if (t && typeof t === 'object' && 'absolute' in t && t.absolute) return t.absolute;
  if (t && typeof t === 'object' && 'default' in t) return String(t.default);
  return '';
};

const reviewedPrefixes = new Set(['', ...locales.filter((l) => l.translated && l.reviewed && l.code !== 'en-US').map((l) => l.prefix)]);

const addresses = sitemap()
  .map((e) => e.url)
  .filter((u) => {
    const first = new URL(u).pathname.split('/')[1];
    return !locales.some((l) => l.prefix === first && l.code !== 'en-US') || reviewedPrefixes.has(first);
  });

describe('MM186 decision 4: titles, descriptions and H1s of every indexable page', () => {
  it('covers English and the reviewed locales', () => {
    const prefixes = new Set(addresses.map((u) => new URL(u).pathname.split('/')[1]));
    for (const p of ['de', 'ru', 'uk', 'tools']) expect(prefixes.has(p), p).toBe(true);
    expect(addresses.length).toBeGreaterThanOrEqual(170);
  });

  // One case per language, so each language's regeneration (spec §3.1 rule 10) turns its own row green.
  const localeOf = (u: string) => {
    const first = new URL(u).pathname.split('/')[1];
    return reviewedPrefixes.has(first) ? first : '';
  };
  const byLocale = (prefix: string) => addresses.filter((u) => localeOf(u) === prefix);
  // Spec §5.2 LENGTH_ENFORCED_LOCALES: English plus every reviewed language (§3.1 rule 10).
  // A language joins this list once it is reviewed and its titles are regenerated.
  const LENGTH_ENFORCED = ['', 'de', 'ru', 'uk'];
  it.each(LENGTH_ENFORCED)(`/%s: title ${TITLE_MIN}–${TITLE_MAX}, description ${DESC_MIN}–${DESC_MAX}, one H1`, { timeout: 120_000 }, async (prefix) => {
    const problems: string[] = [];
    const urls = byLocale(prefix);
    expect(urls.length, prefix).toBeGreaterThanOrEqual(40);
    for (const url of urls) {
      const { label, title, description, html } = await render(url);
      if (chars(title) < TITLE_MIN || chars(title) > TITLE_MAX) problems.push(`${label}: title ${chars(title)} "${title}"`);
      if (chars(description) < DESC_MIN || chars(description) > DESC_MAX) problems.push(`${label}: description ${chars(description)} "${description}"`);
      const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').trim());
      if (h1s.length !== 1 || !h1s[0]) problems.push(`${label}: ${h1s.length} H1 (${JSON.stringify(h1s)})`);
    }
    expect(problems, `\n${problems.join('\n')}`).toEqual([]);
  });

  const ldBlocks = (html: string): Array<Record<string, unknown>> =>
    [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]) as Record<string, unknown>);

  // Decision 5 (spec §4.5): HowTo step addresses resolve, and FAQ questions are visible.
  it('every HowTo step address points at an element on its page', { timeout: 600_000 }, async () => {
    const problems: string[] = [];
    let steps = 0;
    for (const url of addresses) {
      const { label, html } = await render(url);
      for (const block of ldBlocks(html).filter((b) => b['@type'] === 'HowTo')) {
        for (const step of block.step as Array<{ url: string }>) {
          steps += 1;
          const [base, id] = step.url.split('#');
          if (new URL(base).pathname !== new URL(url).pathname) problems.push(`${label}: step address ${step.url} is another page`);
          if (!id || !html.includes(` id="${id}"`)) problems.push(`${label}: no element with id "${id}"`);
        }
      }
    }
    expect(steps).toBeGreaterThan(100);
    expect(problems, `\n${problems.join('\n')}`).toEqual([]);
  });

  it('every question in FAQPage data is in the visible text of its page', { timeout: 600_000 }, async () => {
    const problems: string[] = [];
    let questions = 0;
    for (const url of addresses) {
      const { label, html } = await render(url);
      const visible = norm(decode(html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ')));
      for (const block of ldBlocks(html).filter((b) => b['@type'] === 'FAQPage')) {
        for (const q of block.mainEntity as Array<{ name: string }>) {
          questions += 1;
          if (!visible.includes(norm(q.name))) problems.push(`${label}: "${q.name}"`);
        }
      }
    }
    expect(questions).toBeGreaterThan(500);
    expect(problems, `\n${problems.join('\n')}`).toEqual([]);
  });

  // Decision 6 (spec §4.3, audit check 11b): a followed link from an indexable page never points at
  // a tool page outside the listed set, nor at a comparison page that is not yet indexable.
  it('no followed link from an indexable page to a page outside the listed set', { timeout: 600_000 }, async () => {
    const indexable = new Set(sitemap().map((e) => new URL(e.url).pathname));
    const problems: string[] = [];
    let toolLinks = 0;
    for (const url of addresses) {
      const { label, html } = await render(url);
      for (const [, attrs] of html.matchAll(/<a\b([^>]*)>/g)) {
        const href = decode(/\bhref="([^"]*)"/.exec(attrs)?.[1] ?? '');
        if (!href.startsWith('/') || /\brel="[^"]*\bnofollow\b/.test(attrs)) continue;
        const path = stripLocalePrefix(href.split(/[?#]/)[0] || '/');
        const slug = getToolSlugFromHref(path);
        if (slug !== null) {
          toolLinks += 1;
          if (!isReviewListedToolSlug(slug)) problems.push(`${label} → ${href}`);
        } else if (path.startsWith(ALTERNATIVES_PREFIX) && !indexable.has(path)) {
          problems.push(`${label} → ${href}`);
        }
      }
    }
    expect(toolLinks).toBeGreaterThan(200);
    expect(problems, `\n${problems.join('\n')}`).toEqual([]);
  });
});
