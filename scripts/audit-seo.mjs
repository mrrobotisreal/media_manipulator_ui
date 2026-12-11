#!/usr/bin/env node
/**
 * Growth G2 (docs/growth/03-seo-spec.md §5): the SEO gate.
 *
 *   npm run build && npm run audit:seo          # report; exit 1 on any failure
 *   node scripts/audit-seo.mjs --json           # one JSON object, same exit code
 *   node scripts/audit-seo.mjs --all            # print every warning (default: 20 per check)
 *
 * Reads build output only (.next/server/app/**\/*.html, sitemap.xml.body), plus four source
 * files as text for the slug lists and the site origin. Plain Node, no dependency, no TypeScript
 * import beyond i18n/locales.ts (loaded the way audit-adsense.mjs loads it).
 *
 * A local gate beside typecheck, lint, test, build and audit:ads. It shipped failing on purpose
 * (G2): each check's count is recorded in docs/growth/STATE.md and may only go down. It is not
 * part of `build` or any chained script.
 *
 * Exit codes: 0 no failure (warnings allowed); 1 one or more failures; 2 blind (no build output,
 * no English HTML, or a source list could not be read).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadLocales } from './lib/load-locales.mjs';

// ---------------------------------------------------------------------------
// Constants (spec §5.2)
// ---------------------------------------------------------------------------
export const TITLE_MIN = 30;
export const TITLE_MAX = 60;
export const DESC_MIN = 70;
export const DESC_MAX = 155;
/**
 * Checks 2 and 3 fail in these locales and warn in the others. The spec started with ['en'] and
 * says to add a locale once its titles are regenerated (§3.1 rule 10); MM186 did that for the three
 * reviewed locales, and app/seoBounds.test.tsx already enforces all four.
 */
export const LENGTH_ENFORCED_LOCALES = ['en', 'de', 'ru', 'uk'];
export const SHINGLE = 5;
export const BOILERPLATE_DF = 5;
export const MIN_SPECIFIC_WORDS = 350;
export const MAX_SIBLING_OVERLAP = 0.6;
export const WORD_FLOOR_EXEMPT = new Set(['/contact', '/blog', '/delete-account', '/licenses']);
/**
 * Real routes that are not prerendered; a link to one resolves (each checked under app/).
 * `/motion/new` (app/(system)/motion/[projectId], linked from the Motion page) is the twin of
 * `/photo/new`; the spec's list predates the link.
 */
export const APP_ROUTES = new Set(['/photo/new', '/motion/new', '/account', '/status', '/sign-up']);
/** Check 13. `/connect` (MM208's consent screen) was added after the spec was written. */
export const MUST_BE_NOINDEX = new Set(['/account', '/status', '/sign-up', '/translate-guide', '/lab', '/404']);
export const MUST_BE_NOINDEX_PREFIXES = ['dr', 'embed', 'motion', 'photo', 'r', 'connect'];
export const PENDING_LINKS_FAIL = false;
const WARNINGS_SHOWN = 20;

export const CHECKS = [
  ['1', 'head basics'],
  ['2', 'title length'],
  ['3', 'description length'],
  ['4', 'one H1'],
  ['5', 'JSON-LD parses'],
  ['6', 'JSON-LD matches the page'],
  ['7', 'breadcrumb'],
  ['8a', 'word floor'],
  ['8b', 'sibling overlap'],
  ['8c', 'untranslated page'],
  ['9', 'sitemap lists only indexable pages'],
  ['10', 'indexable but not in the sitemap'],
  ['11', 'internal links'],
  ['12', 'hreflang reciprocity'],
  ['13', 'guarded routes'],
];

// ---------------------------------------------------------------------------
// Parsing helpers (after docs/growth/tools/extract.mjs and analyze.mjs)
// ---------------------------------------------------------------------------
export const decode = (s) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

export const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}=("([^"]*)"|'([^']*)')`, 'i'));
  return m ? decode(m[2] ?? m[3] ?? '') : null;
};

/** Visible text: scripts, styles, templates, SVG, comments and tags removed, entities decoded. */
export const textOf = (html) =>
  decode(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<template[\s\S]*?<\/template>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();

/** Lowercased; every character that is not a letter or digit becomes a space. */
export const tokens = (text) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter(Boolean);

export const normalized = (text) => tokens(text).join(' ');

/** The five-token sequences of a token list, as an array (one per position). */
export const sequences = (toks, n = SHINGLE) => {
  const out = [];
  for (let i = 0; i + n <= toks.length; i++) out.push(toks.slice(i, i + n).join(' '));
  return out;
};

/** Tokens covered by at least one sequence that is not boilerplate (all tokens when < SHINGLE). */
export const specificWordCount = (toks, isBoilerplate, n = SHINGLE) => {
  if (toks.length < n) return toks.length;
  const seqs = sequences(toks, n);
  let count = 0;
  for (let j = 0; j < toks.length; j++) {
    const from = Math.max(0, j - n + 1);
    const to = Math.min(j, seqs.length - 1);
    for (let i = from; i <= to; i++) {
      if (!isBoilerplate(seqs[i])) {
        count += 1;
        break;
      }
    }
  }
  return count;
};

/** Every node of a JSON-LD value (arrays, @graph and nested objects). */
export function ldNodes(value) {
  const out = [];
  const walk = (v) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    out.push(v);
    for (const child of Object.values(v)) walk(child);
  };
  walk(value);
  return out;
}

export const typesOf = (node) => {
  const t = node['@type'];
  return Array.isArray(t) ? t : t ? [t] : [];
};

/** `https://host/x/` and `https://host/x` are one address; so are `https://host` and `https://host/`. */
export const normUrl = (u) => u.replace(/\/+$/, '');

/**
 * The visible breadcrumb names of a page: the `<li>`s of `<nav data-breadcrumb>` that are not
 * aria-hidden. Struck-through text (`<s>`, `<del>`, `<strike>`) is not part of a name: it is shown as
 * withdrawn (the audio guide's "The Sound of ~~Silence~~ Quality"), and its data leaves it out.
 */
export function breadcrumbTrail(html) {
  const nav = /<nav\b[^>]*\bdata-breadcrumb\b[^>]*>([\s\S]*?)<\/nav>/i.exec(html);
  if (!nav) return null;
  const names = [];
  for (const m of nav[1].matchAll(/<li\b([^>]*)>([\s\S]*?)<\/li>/gi)) {
    if (/aria-hidden="true"/i.test(m[1])) continue;
    const name = textOf(m[2].replace(/<(s|del|strike)\b[^>]*>[\s\S]*?<\/\1>/gi, ' '));
    if (name) names.push(name);
  }
  return names;
}

// ---------------------------------------------------------------------------
// Source lists, read as text (like loadAllowlist in audit-adsense.mjs)
// ---------------------------------------------------------------------------
function readList(root, file, name) {
  const p = join(root, file);
  if (!existsSync(p)) return null;
  const block = readFileSync(p, 'utf8').match(new RegExp(`${name}\\s*=\\s*\\[([^\\]]*)\\]`, 's'));
  if (!block) return null;
  return [...block[1].matchAll(/['"]([a-z0-9-]+)['"]/g)].map((m) => m[1]);
}

const SLUG_FILES = (root) => [
  'content/toolPages.ts',
  'content/toolPagesCatalog.ts',
  'content/medi/page.ts',
  // MM203 (after the spec): the recorder page lives in its own file.
  'content/recorder/page.ts',
  ...(existsSync(join(root, 'content/photo')) ? readdirSync(join(root, 'content/photo')) : [])
    .filter((f) => /^pages-.*\.ts$/.test(f))
    .map((f) => `content/photo/${f}`),
];

export function loadSources(root) {
  const errors = [];
  const indexed = readList(root, 'content/reviewAllowlist.ts', 'REVIEW_INDEXED_TOOL_SLUGS');
  const gated = readList(root, 'content/reviewAllowlist.ts', 'QUALITY_GATED_INDEXABLE_SLUGS');
  const pending = readList(root, 'content/reviewAllowlist.ts', 'PENDING_ALLOWLIST');
  const photo = readList(root, 'content/photo/slugs.ts', 'PHOTO_ADJUSTMENT_SLUGS');
  if (!indexed?.length) errors.push('could not read REVIEW_INDEXED_TOOL_SLUGS from content/reviewAllowlist.ts');
  if (!gated) errors.push('could not read QUALITY_GATED_INDEXABLE_SLUGS from content/reviewAllowlist.ts');
  if (!pending?.length) errors.push('could not read PENDING_ALLOWLIST from content/reviewAllowlist.ts');
  if (!photo?.length) errors.push('could not read PHOTO_ADJUSTMENT_SLUGS from content/photo/slugs.ts');
  const known = new Set();
  if (!existsSync(join(root, 'content/photo'))) errors.push('missing content/photo (Aperture slug sources)');
  for (const file of SLUG_FILES(root)) {
    const p = join(root, file);
    if (!existsSync(p)) {
      errors.push(`missing slug source ${file}`);
      continue;
    }
    for (const m of readFileSync(p, 'utf8').matchAll(/\bslug:\s*['"]([a-z0-9-]+)['"]/g)) known.add(m[1]);
  }
  if (known.size === 0) errors.push('could not read any tool slug');
  const seo = existsSync(join(root, 'lib/seo.ts')) ? readFileSync(join(root, 'lib/seo.ts'), 'utf8') : '';
  const origin = /export const SITE_ORIGIN = '([^']+)'/.exec(seo)?.[1] ?? null;
  if (!origin) errors.push('could not read SITE_ORIGIN from lib/seo.ts');
  const listed = new Set([...(indexed ?? []), ...(gated ?? []), ...(pending ?? []), ...(photo ?? [])]);
  const indexableSlugs = new Set([...(indexed ?? []), ...(gated ?? [])]);
  return { errors, known, listed, indexableSlugs, origin };
}

// ---------------------------------------------------------------------------
// Build pages
// ---------------------------------------------------------------------------
function collectHtml(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...collectHtml(full));
    else if (name.endsWith('.html')) out.push(full);
  }
  return out;
}

/** Locale prefix, locale-neutral route and public path of a build-relative HTML path. */
export function routeOf(rel, prefixes) {
  const seg = rel.replace(/\.html$/, '').split('/');
  if (prefixes.has(seg[0])) {
    const locale = seg[0];
    const route = seg.length === 1 ? '/' : '/' + seg.slice(1).join('/');
    const path = locale === 'en' ? route : route === '/' ? `/${locale}` : `/${locale}${route}`;
    return { locale, route, path };
  }
  const route = '/' + seg.join('/');
  return { locale: null, route, path: route };
}

function readPage(appDir, rel, prefixes, origin) {
  const html = readFileSync(join(appDir, rel), 'utf8');
  const { locale, route, path } = routeOf(rel, prefixes);
  const headM = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html);
  const head = headM ? headM[1] : html;
  const noSvg = html.replace(/<svg[\s\S]*?<\/svg>/gi, ' ');
  const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];
  const linkTags = html.match(/<link\b[^>]*>/gi) ?? [];
  const robots = metaTags.filter((t) => (attr(t, 'name') ?? '').toLowerCase() === 'robots').map((t) => attr(t, 'content') ?? '');
  const titles = [...noSvg.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/gi)].map((m) => decode(m[1]).trim());
  const descriptions = metaTags.filter((t) => (attr(t, 'name') ?? '').toLowerCase() === 'description').map((t) => attr(t, 'content') ?? '');
  const canonicals = linkTags.filter((t) => (attr(t, 'rel') ?? '').toLowerCase() === 'canonical').map((t) => attr(t, 'href') ?? '');
  const hreflang = linkTags
    .filter((t) => (attr(t, 'rel') ?? '').toLowerCase() === 'alternate' && attr(t, 'hreflang'))
    .map((t) => ({ lang: attr(t, 'hreflang'), href: attr(t, 'href') ?? '' }));
  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => textOf(m[1]));
  const ld = [...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const mainM = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html);
  const mainText = textOf(mainM ? mainM[1] : html.replace(/<head[\s\S]*?<\/head>/i, ' '));
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const links = [];
  for (const m of html.matchAll(/<a\b[^>]*>/gi)) {
    const href = attr(m[0], 'href');
    if (!href || !href.startsWith('/') || href.startsWith('//')) continue;
    links.push({ href, nofollow: /\bnofollow\b/i.test(attr(m[0], 'rel') ?? '') });
  }
  return {
    rel,
    locale,
    route,
    path,
    url: origin + (path === '/' ? '' : path),
    head,
    html,
    indexable: !robots.some((r) => /\bnoindex\b/i.test(r)),
    titles,
    descriptions,
    canonicals,
    hreflang,
    h1s,
    ld,
    mainText,
    ids,
    links,
  };
}

// ---------------------------------------------------------------------------
// The audit
// ---------------------------------------------------------------------------
export async function runAudit({ root = process.cwd(), appDir = join(root, '.next', 'server', 'app'), locales } = {}) {
  const result = { scanned: 0, indexable: 0, indexableByLocale: {}, notes: [], blind: null, checks: {} };
  for (const [id] of CHECKS) result.checks[id] = { failures: [], warnings: [] };
  const fail = (id, msg) => result.checks[id].failures.push(msg);
  const warn = (id, msg) => result.checks[id].warnings.push(msg);

  const src = loadSources(root);
  if (src.errors.length) {
    result.blind = src.errors.join('; ');
    return result;
  }
  if (!existsSync(appDir)) {
    result.blind = 'no build output (.next/server/app); run `npm run build` first';
    return result;
  }
  const localeDefs = locales ?? (await loadLocales(root)).locales;
  const prefixes = new Set(localeDefs.map((l) => l.prefix));
  const origin = src.origin;

  const rels = collectHtml(appDir)
    .map((abs) => relative(appDir, abs).split(sep).join('/'))
    .filter((rel) => rel !== '_global-error.html' && rel !== '_not-found.html')
    .sort();
  const pages = rels.map((rel) => readPage(appDir, rel, prefixes, origin));
  result.scanned = pages.length;
  if (!pages.some((p) => p.locale === 'en')) {
    result.blind = 'no English HTML (en.html, en/**/*.html) in the build';
    return result;
  }

  const byPath = new Map(pages.map((p) => [p.path, p]));
  const byUrl = new Map(pages.map((p) => [normUrl(p.url), p]));
  const indexable = pages.filter((p) => p.indexable && p.locale);
  result.indexable = indexable.length;
  for (const p of indexable) result.indexableByLocale[p.locale] = (result.indexableByLocale[p.locale] ?? 0) + 1;
  const englishByRoute = new Map(pages.filter((p) => p.locale === 'en').map((p) => [p.route, p]));

  // --- Checks 1 to 6 ------------------------------------------------------
  const seenTitle = new Map();
  const seenDesc = new Map();
  for (const p of indexable) {
    const enforced = LENGTH_ENFORCED_LOCALES.includes(p.locale);
    // 1. Head basics.
    if (p.titles.length !== 1 || !p.titles[0]) fail('1', `${p.path}: ${p.titles.length} <title> (expected one, non-empty)`);
    if (p.descriptions.length !== 1 || !p.descriptions[0].trim()) fail('1', `${p.path}: ${p.descriptions.length} meta description(s) (expected one, non-empty)`);
    if (p.canonicals.length !== 1 || !p.canonicals[0]) {
      fail('1', `${p.path}: ${p.canonicals.length} canonical(s) (expected one, non-empty)`);
    } else {
      const c = p.canonicals[0];
      if (!c.startsWith(origin)) fail('1', `${p.path}: canonical "${c}" is not absolute on ${origin}`);
      else if (/[?#]/.test(c)) fail('1', `${p.path}: canonical "${c}" has a query or fragment`);
      else if (normUrl(c) !== normUrl(p.url)) fail('1', `${p.path}: canonical "${c}" is not the page's own address`);
    }
    const title = p.titles[0] ?? '';
    const desc = p.descriptions[0] ?? '';
    for (const [seen, value, what] of [
      [seenTitle, title, 'title'],
      [seenDesc, desc, 'description'],
    ]) {
      if (!value) continue;
      const key = `${p.locale}\u0000${value}`;
      if (seen.has(key)) fail('1', `${p.path}: same ${what} as ${seen.get(key)}`);
      else seen.set(key, p.path);
    }
    // 2 and 3. Lengths, in characters (code points) of the decoded text.
    const tl = [...title].length;
    const dl = [...desc].length;
    const lengthIssue = (id, what, n, min, max) => {
      if (n >= min && n <= max) return;
      const msg = `${p.path}: ${what} is ${n} characters (${n < min ? `min ${min}` : `max ${max}`})`;
      if (enforced) fail(id, msg);
      else warn(id, msg);
    };
    if (title) lengthIssue('2', 'title', tl, TITLE_MIN, TITLE_MAX);
    if (desc) lengthIssue('3', 'description', dl, DESC_MIN, DESC_MAX);
    // 4. One H1 with text.
    if (p.h1s.length !== 1 || !p.h1s[0]) fail('4', `${p.path}: ${p.h1s.length} <h1> (expected one with text)`);
  }

  // 5 and 6 (and the BreadcrumbList for 7), on every indexable page; 6e on noindex pages.
  const pageText = new Map();
  const textNorm = (p) => {
    if (!pageText.has(p)) pageText.set(p, normalized(p.mainText));
    return pageText.get(p);
  };
  const crumbsOf = new Map();
  const ldCounts = { steps: 0, questions: 0, breadcrumbLists: 0 };
  for (const p of pages) {
    if (!p.indexable) {
      if (p.ld.length) warn('6', `${p.path}: noindex page carries ${p.ld.length} JSON-LD block(s) (6e)`);
      continue;
    }
    if (!p.locale) continue;
    const nodes = [];
    for (const raw of p.ld) {
      try {
        nodes.push(...ldNodes(JSON.parse(raw)));
      } catch (e) {
        fail('5', `${p.path}: JSON-LD does not parse (${e.message.split('\n')[0]})`);
      }
    }
    const text = textNorm(p);
    const has = (s) => text.includes(normalized(String(s ?? '')));
    for (const n of nodes) {
      const types = typesOf(n);
      if (types.includes('HowTo')) {
        for (const step of Array.isArray(n.step) ? n.step : []) {
          ldCounts.steps += 1;
          if (step?.name && !has(step.name)) fail('6', `${p.path}: HowTo step "${step.name}" is not in the page text (6a)`);
          const frag = typeof step?.url === 'string' && step.url.includes('#') ? step.url.split('#')[1] : null;
          if (frag && !p.ids.has(frag)) fail('6', `${p.path}: HowTo step address #${frag} has no element with that id (6a)`);
        }
      }
      if (types.includes('SearchAction')) fail('6', `${p.path}: SearchAction present (6b)`);
      if (types.includes('Review') || types.includes('AggregateRating') || 'aggregateRating' in n || 'review' in n) {
        fail('6', `${p.path}: rating or review markup present (6c)`);
      }
      if (types.includes('FAQPage')) {
        for (const q of Array.isArray(n.mainEntity) ? n.mainEntity : []) {
          ldCounts.questions += 1;
          if (q?.name && !has(q.name)) warn('6', `${p.path}: FAQ question "${q.name}" is not in the page text (6d)`);
        }
      }
      if (types.includes('BreadcrumbList')) {
        ldCounts.breadcrumbLists += 1;
        const items = (Array.isArray(n.itemListElement) ? n.itemListElement : [])
          .slice()
          .sort((a, b) => (a?.position ?? 0) - (b?.position ?? 0))
          .map((it) => ({ name: String(it?.name ?? it?.item?.name ?? ''), item: String(typeof it?.item === 'object' ? (it.item?.['@id'] ?? '') : (it?.item ?? '')) }));
        crumbsOf.set(p, items);
      }
    }
  }

  result.notes.push(`JSON-LD on indexable pages: ${ldCounts.steps} HowTo steps, ${ldCounts.questions} FAQ questions, ${ldCounts.breadcrumbLists} BreadcrumbList blocks checked`);

  // --- 7. Breadcrumb -------------------------------------------------------
  for (const [p, items] of crumbsOf) {
    const trail = breadcrumbTrail(p.html);
    if (!trail) {
      fail('7', `${p.path}: BreadcrumbList with no <nav data-breadcrumb> trail`);
      continue;
    }
    const names = items.map((i) => i.name.replace(/\s+/g, ' ').trim());
    if (names.join(' › ') !== trail.join(' › ')) {
      fail('7', `${p.path}: BreadcrumbList names [${names.join(' › ')}] are not the visible trail [${trail.join(' › ')}]`);
    }
    if (p.locale !== 'en') {
      const base = `${origin}/${p.locale}`;
      for (const it of items) {
        if (it.item !== base && !it.item.startsWith(`${base}/`)) fail('7', `${p.path}: BreadcrumbList item "${it.name}" points at ${it.item}, outside /${p.locale}`);
      }
    }
  }

  // --- 8. Words and overlap (per locale, indexable pages) -----------------
  const byLocale = new Map();
  for (const p of indexable) {
    if (!byLocale.has(p.locale)) byLocale.set(p.locale, []);
    byLocale.get(p.locale).push(p);
  }
  const seqSets = new Map();
  const seqSet = (p) => {
    if (!seqSets.has(p)) seqSets.set(p, new Set(sequences(tokens(p.mainText))));
    return seqSets.get(p);
  };
  for (const [locale, list] of byLocale) {
    const df = new Map();
    for (const p of list) for (const s of seqSet(p)) df.set(s, (df.get(s) ?? 0) + 1);
    const isBoilerplate = (s) => (df.get(s) ?? 0) >= BOILERPLATE_DF;
    let lowest = null;
    let highest = null;
    for (const p of list) {
      // 8a. Word floor.
      const words = specificWordCount(tokens(p.mainText), isBoilerplate);
      if (!WORD_FLOOR_EXEMPT.has(p.route)) {
        if (words < MIN_SPECIFIC_WORDS) fail('8a', `${p.path}: ${words} page-specific words (min ${MIN_SPECIFIC_WORDS})`);
        if (!lowest || words < lowest.words) lowest = { path: p.path, words };
      }
      // 8b. Sibling overlap.
      const mine = [...seqSet(p)].filter((s) => !isBoilerplate(s));
      if (!mine.length) continue;
      let best = { frac: 0, with: null };
      for (const b of list) {
        if (b === p) continue;
        const other = seqSet(b);
        let inter = 0;
        for (const s of mine) if (other.has(s)) inter += 1;
        const frac = inter / mine.length;
        if (frac > best.frac) best = { frac, with: b.path };
      }
      if (best.frac > MAX_SIBLING_OVERLAP) fail('8b', `${p.path}: ${Math.round(best.frac * 100)}% of its sequences are on ${best.with}`);
      if (!highest || best.frac > highest.frac) highest = { path: p.path, ...best };
      // 8c. Untranslated page.
      if (locale !== 'en') {
        const en = englishByRoute.get(p.route);
        if (en) {
          const enSet = seqSet(en);
          let inter = 0;
          for (const s of mine) if (enSet.has(s)) inter += 1;
          const frac = inter / mine.length;
          if (frac > MAX_SIBLING_OVERLAP) fail('8c', `${p.path}: ${Math.round(frac * 100)}% of its sequences are on the English page`);
        }
      }
    }
    if (lowest) result.notes.push(`${locale}: fewest page-specific words outside the exempt routes ${lowest.path} ${lowest.words}`);
    if (highest?.with) result.notes.push(`${locale}: highest sibling overlap ${highest.path} ${Math.round(highest.frac * 100)}% (with ${highest.with})`);
  }

  // --- 9 and 10. Sitemap ---------------------------------------------------
  const sitemapPath = join(appDir, 'sitemap.xml.body');
  const sitemapXml = existsSync(sitemapPath) ? readFileSync(sitemapPath, 'utf8') : null;
  if (sitemapXml === null) {
    fail('9', 'no sitemap.xml in the build');
  } else {
    const locs = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decode(m[1]).trim());
    const alternates = [...sitemapXml.matchAll(/<xhtml:link\b[^>]*\bhref="([^"]+)"[^>]*>/g)].map((m) => decode(m[1]).trim());
    const seen = new Set();
    for (const [u, what] of [...locs.map((u) => [u, '<loc>']), ...alternates.map((u) => [u, 'alternate'])]) {
      const key = `${what} ${u}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (/[?#]/.test(u)) fail('9', `${what} ${u}: has a query or fragment`);
      const page = byUrl.get(normUrl(u));
      if (!page) fail('9', `${what} ${u}: no prerendered page`);
      else if (!page.indexable) fail('9', `${what} ${u}: the page is noindex`);
    }
    const locSet = new Set(locs.map(normUrl));
    for (const p of indexable) if (!locSet.has(normUrl(p.url))) fail('10', p.path);
    result.notes.push(`sitemap: ${locs.length} <loc>, ${new Set(alternates).size} distinct alternate addresses`);
  }

  // --- 11. Internal links --------------------------------------------------
  const publicDir = join(root, 'public');
  const resolves = (path) => {
    if (byPath.has(path)) return true;
    const seg = path.split('/');
    const rest = seg[1] && prefixes.has(seg[1]) && seg[1] !== 'en' ? '/' + seg.slice(2).join('/') : path;
    const restPath = rest === '/' ? '/' : rest.replace(/\/+$/, '');
    if (APP_ROUTES.has(restPath)) return true;
    const tool = /^\/tools\/([^/]+)$/.exec(restPath);
    if (tool && src.known.has(tool[1])) return true;
    // A static file or a built route body (/llms.txt, /changelog.xml, /MMIcon.webp): real, not a page.
    if (/\.[a-z0-9]+$/i.test(path)) return existsSync(join(publicDir, path)) || existsSync(join(appDir, `${path.slice(1)}.body`));
    return false;
  };
  for (const p of indexable) {
    const seenA = new Set();
    const seenB = new Set();
    const seenC = new Set();
    for (const l of p.links) {
      const [beforeHash] = l.href.split('#');
      const [rawPath, query = ''] = beforeHash.split('?');
      const path = rawPath === '/' ? '/' : rawPath.replace(/\/+$/, '');
      if (!resolves(path)) {
        if (!seenA.has(path)) fail('11', `${p.path}: link to ${path} does not resolve (11a)`);
        seenA.add(path);
        continue;
      }
      const seg = path.split('/');
      const rest = seg[1] && prefixes.has(seg[1]) && seg[1] !== 'en' ? '/' + seg.slice(2).join('/') : path;
      const slug = /^\/tools\/([^/]+)$/.exec(rest)?.[1];
      if (slug && !l.nofollow) {
        if (!src.listed.has(slug)) {
          if (!seenB.has(slug)) fail('11', `${p.path}: followed link to /tools/${slug}, which is not listed (11b)`);
          seenB.add(slug);
        } else if (!src.indexableSlugs.has(slug) && !seenC.has(slug)) {
          seenC.add(slug);
          (PENDING_LINKS_FAIL ? fail : warn)('11', `${p.path}: followed link to listed, noindex /tools/${slug} (11c)`);
        }
      }
      // 11d. A mode or panel link names a section that is in the target's server HTML.
      const params = new URLSearchParams(query);
      for (const [param, attrName] of [
        ['mode', 'data-mode'],
        ['panel', 'data-panel'],
      ]) {
        const id = params.get(param);
        if (!id) continue;
        const target = byPath.get(path);
        const ok = target && new RegExp(`<[a-z][^>]*\\b${attrName}="${id.replace(/[^a-z0-9-]/gi, '')}"(?![^>]*\\bhidden\\b)[^>]*>`, 'i').test(target.html);
        if (!ok) fail('11', `${p.path}: link ${l.href} names a ${param} with no visible ${attrName}="${id}" in the target's HTML (11d)`);
      }
    }
  }

  // --- 12. Hreflang reciprocity -------------------------------------------
  for (const p of indexable) {
    if (!p.hreflang.length) continue;
    if (!p.hreflang.some((h) => h.lang === 'x-default')) fail('12', `${p.path}: alternates without x-default`);
    if (!p.hreflang.some((h) => h.lang !== 'x-default' && normUrl(h.href) === normUrl(p.url))) fail('12', `${p.path}: alternates do not list the page itself`);
    for (const h of p.hreflang) {
      const target = byUrl.get(normUrl(h.href));
      if (!target || !target.indexable) {
        fail('12', `${p.path}: alternate ${h.lang} ${h.href} is not a prerendered indexable page`);
        continue;
      }
      if (h.lang === 'x-default' || target === p) continue;
      // The return link must name a language: an x-default pointing back is not one.
      if (!target.hreflang.some((b) => b.lang !== 'x-default' && normUrl(b.href) === normUrl(p.url))) fail('12', `${p.path}: ${target.path} does not list it back`);
    }
  }

  // --- 13. Guarded routes --------------------------------------------------
  for (const p of pages) {
    if (!p.indexable) continue;
    const top = p.route.split('/')[1] ?? '';
    if (MUST_BE_NOINDEX.has(p.route) || MUST_BE_NOINDEX_PREFIXES.includes(top)) fail('13', `${p.path}: must be noindex`);
  }

  return result;
}

// ---------------------------------------------------------------------------
// Report (spec §5.5)
// ---------------------------------------------------------------------------
export function formatReport(result, { all = false } = {}) {
  const lines = [];
  const per = Object.entries(result.indexableByLocale)
    .sort((a, b) => (a[0] === 'en' ? -1 : b[0] === 'en' ? 1 : a[0].localeCompare(b[0])))
    .map(([l, n]) => `${l} ${n}`)
    .join(', ');
  lines.push(`· scanned ${result.scanned} HTML files; ${result.indexable} indexable (${per})`);
  for (const n of result.notes) lines.push(`· ${n}`);
  let failedChecks = 0;
  let failures = 0;
  let warnings = 0;
  for (const [id, name] of CHECKS) {
    const c = result.checks[id];
    if (!c.failures.length && !c.warnings.length) continue;
    failures += c.failures.length;
    warnings += c.warnings.length;
    if (c.failures.length) failedChecks += 1;
    const counts = [c.failures.length ? `${c.failures.length} failure(s)` : null, c.warnings.length ? `${c.warnings.length} warning(s)` : null].filter(Boolean).join(', ');
    lines.push('', `[${id}] ${name}: ${counts}`);
    for (const f of c.failures) lines.push(`  - ${f}`);
    const shown = all ? c.warnings : c.warnings.slice(0, WARNINGS_SHOWN);
    for (const w of shown) lines.push(`  ! ${w}`);
    if (shown.length < c.warnings.length) lines.push(`  ! … ${c.warnings.length - shown.length} more warning(s) (--all prints them)`);
  }
  lines.push('');
  lines.push(failures ? `✗ SEO audit FAILED: ${failedChecks} check(s), ${failures} failure(s), ${warnings} warning(s).` : `✓ SEO audit passed.${warnings ? ` ${warnings} warning(s).` : ''}`);
  return { text: lines.join('\n'), failures };
}

export async function main(argv = process.argv.slice(2)) {
  const json = argv.includes('--json');
  const result = await runAudit();
  if (result.blind) {
    if (json) process.stdout.write(JSON.stringify({ error: result.blind }) + '\n');
    else console.error(`✗ SEO audit is blind: ${result.blind}`);
    return 2;
  }
  const { text, failures } = formatReport(result, { all: argv.includes('--all') });
  if (json) {
    const checks = Object.fromEntries(Object.entries(result.checks).map(([id, c]) => [id, { failures: c.failures, warnings: c.warnings }]));
    process.stdout.write(JSON.stringify({ scanned: result.scanned, indexable: result.indexable, checks }) + '\n');
  } else if (failures) {
    console.error(text);
  } else {
    console.log(text);
  }
  return failures ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  // exitCode, not exit(): a large --json report into a pipe must be flushed first.
  main().then((code) => {
    process.exitCode = code;
  });
}
