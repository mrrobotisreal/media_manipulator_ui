/**
 * Growth G1 (spec §2.6): print every path the site serves with the answer the ad guard gives it,
 * one `path<TAB>true|false` line per path, sorted. Read-only; the proof that splitting "may be
 * indexed" from "may show ads" changed no ad decision.
 *
 *   npx tsx scripts/print-ad-eligible.ts > /tmp/ads-off.txt
 *   NEXT_PUBLIC_SEO_FULL_INDEX=true npx tsx scripts/print-ad-eligible.ts > /tmp/ads-on.txt
 *
 * Paths: `/`, the core routes, `/blog`, `/changelog`, `/tools/<slug>` for every slug in
 * TOOL_PAGES, and each of those again under `/de`, `/ru` and `/uk`. The core routes are written
 * out here (not imported from app/sitemap.ts) so the same script runs unchanged on any commit.
 */
import { isAdEligiblePath } from '@/lib/adsenseConfig';
import { TOOL_PAGES } from '@/content/toolPages';

const CORE_ROUTES = [
  '/',
  '/about',
  '/how-it-works',
  '/tutorials',
  '/blog',
  '/changelog',
  '/privacy-policy',
  '/terms-of-service',
  '/tools',
  '/pricing',
  '/voices',
  '/licenses',
  '/delete-account',
  '/contact',
];

const english = [...new Set([...CORE_ROUTES, ...TOOL_PAGES.map((t) => `/tools/${t.slug}`)])];
const prefixed = ['/de', '/ru', '/uk'].flatMap((prefix) => english.map((path) => (path === '/' ? prefix : prefix + path)));
const lines = [...english, ...prefixed].sort().map((path) => `${path}\t${isAdEligiblePath(path)}`);
process.stdout.write(lines.join('\n') + '\n');
