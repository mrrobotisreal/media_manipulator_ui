/**
 * MM186 decision 4 (growth spec §3.1 rule 1, §3.1 rule 9): every indexable page in
 * English and the reviewed locales has a title of 30 to 60 characters, a meta
 * description of 70 to 155, and exactly one H1 with text.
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
import { locales } from '@/i18n/locales';
import { tiersFixture } from '@/lib/billing/test-utils';

vi.mock('@/lib/auth/loadTiers', () => ({ loadPublicTiers: async () => tiersFixture({ withPhoto: true }) }));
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

/** English plus each reviewed language whose strings MM186 has regenerated. */
const ENFORCED = new Set(['']);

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
  // Spec §5.2 LENGTH_ENFORCED_LOCALES: a language joins once its titles are regenerated (§3.1 rule 10).
  const LENGTH_ENFORCED = ['', 'de', 'ru', 'uk'].filter((p) => ENFORCED.has(p));
  it.each(LENGTH_ENFORCED)(`/%s: title ${TITLE_MIN}–${TITLE_MAX}, description ${DESC_MIN}–${DESC_MAX}, one H1`, { timeout: 120_000 }, async (prefix) => {
    const problems: string[] = [];
    const urls = byLocale(prefix);
    expect(urls.length, prefix).toBeGreaterThanOrEqual(40);
    for (const url of urls) {
      const { label, file, params } = resolve(url);
      const mod = (await import(/* @vite-ignore */ file)) as PageModule;
      const props = { params: Promise.resolve(params) };
      const meta = (mod.generateMetadata ? await mod.generateMetadata(props) : mod.metadata) ?? {};
      const title = titleOf(meta);
      const description = typeof meta.description === 'string' ? meta.description : '';
      if (chars(title) < TITLE_MIN || chars(title) > TITLE_MAX) problems.push(`${label}: title ${chars(title)} "${title}"`);
      if (chars(description) < DESC_MIN || chars(description) > DESC_MAX) problems.push(`${label}: description ${chars(description)} "${description}"`);
      // Client islands that read through TanStack Query need a client; nothing is fetched on this pass.
      // prerender waits for Suspense boundaries (lazy islands), as the build does.
      const { prelude } = await prerender(<QueryClientProvider client={new QueryClient()}>{await mod.default(props)}</QueryClientProvider>);
      const html = await new Response(prelude).text();
      const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').trim());
      if (h1s.length !== 1 || !h1s[0]) problems.push(`${label}: ${h1s.length} H1 (${JSON.stringify(h1s)})`);
    }
    expect(problems, `\n${problems.join('\n')}`).toEqual([]);
  });
});
