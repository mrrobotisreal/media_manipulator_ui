/**
 * Growth G2 (docs/growth/03-seo-spec.md §5): `scripts/audit-seo.mjs` over a synthetic build.
 * A clean fixture passes every check; each mutation fails exactly the check it targets; a missing
 * build is blind (exit 2), never a pass. The slug lists come from the real source files.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { breadcrumbTrail, formatReport, routeOf, runAudit, sequences, specificWordCount, tokens } from './audit-seo.mjs';

const ROOT = join(__dirname, '..');
const O = 'https://www.media-manipulator.com';
const LOCALES = [
  { code: 'en-US', prefix: 'en', translated: true, reviewed: true },
  { code: 'de-DE', prefix: 'de', translated: true, reviewed: true },
];

/** 400 words no other page shares. */
const words = (seed: string, n = 400) => Array.from({ length: n }, (_, i) => `${seed}w${i}`).join(' ');

type Page = {
  title: string;
  desc: string;
  robots?: string;
  canonical?: string | null;
  hreflang?: Array<[string, string]>;
  h1s?: string[];
  body: string;
  ld?: string[];
  nav?: string[] | null;
  links?: string[];
};

const url = (path: string) => O + (path === '/' ? '' : path);

function html(p: Page): string {
  const head = [
    `<title>${p.title}</title>`,
    `<meta name="description" content="${p.desc}"/>`,
    p.robots ? `<meta name="robots" content="${p.robots}"/>` : '',
    p.canonical ? `<link rel="canonical" href="${p.canonical}"/>` : '',
    ...(p.hreflang ?? []).map(([l, h]) => `<link rel="alternate" hrefLang="${l}" href="${h}"/>`),
  ].join('');
  const nav = p.nav
    ? `<nav data-breadcrumb="" aria-label="x"><ol>${p.nav.map((n, i) => `${i ? '<li aria-hidden="true">/</li>' : ''}<li><a href="/">${n}</a></li>`).join('')}</ol></nav>`
    : '';
  const ld = (p.ld ?? []).map((j) => `<script type="application/ld+json">${j}</script>`).join('');
  const links = (p.links ?? []).map((h) => `<a href="${h}">x</a>`).join('');
  return `<!DOCTYPE html><html><head>${head}</head><body><main>${nav}${(p.h1s ?? ['Heading']).map((h) => `<h1>${h}</h1>`).join('')}<p>${p.body}</p>${links}</main>${ld}</body></html>`;
}

const ALT = (path: string): Array<[string, string]> => [
  ['en-US', url(path)],
  ['de-DE', url(path === '/' ? '/de' : `/de${path}`)],
  ['x-default', url(path)],
];

/** rel → page; English under en/, served unprefixed. */
function cleanFixture(): Record<string, Page> {
  const mk = (path: string, locale: 'en' | 'de', n: number): Page => {
    const pub = locale === 'en' ? path : path === '/' ? '/de' : `/de${path}`;
    return {
      title: `Page ${locale} ${path} title that is long enough`,
      desc: `The description of the ${locale} page at ${path}, written long enough to be inside the bounds of check three.`,
      robots: 'index, follow',
      canonical: url(pub),
      hreflang: ALT(path),
      body: words(`${locale}${n}`),
    };
  };
  return {
    'en.html': mk('/', 'en', 1),
    'en/about.html': mk('/about', 'en', 2),
    'de.html': mk('/', 'de', 3),
    'de/about.html': mk('/about', 'de', 4),
    'en/account.html': { title: 'Account page title long enough here', desc: 'x', robots: 'noindex, nofollow', body: 'account' },
  };
}

function sitemapFor(paths: string[]): string {
  return `<?xml version="1.0"?><urlset>${paths.map((p) => `<url><loc>${url(p)}</loc></url>`).join('')}</urlset>`;
}
const CLEAN_SITEMAP = ['/', '/de', '/about', '/de/about'];

let dir: string | null = null;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

async function audit(pages: Record<string, Page>, sitemap: string[] | null = CLEAN_SITEMAP) {
  dir = mkdtempSync(join(tmpdir(), 'audit-seo-'));
  for (const [rel, p] of Object.entries(pages)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), html(p));
  }
  if (sitemap) writeFileSync(join(dir, 'sitemap.xml.body'), sitemapFor(sitemap));
  return runAudit({ root: ROOT, appDir: dir, locales: LOCALES });
}

const failing = (r: Awaited<ReturnType<typeof runAudit>>) =>
  Object.entries(r.checks)
    .filter(([, c]) => c.failures.length)
    .map(([id]) => id);

describe('audit-seo: the clean fixture', () => {
  it('passes every check and reports the scan', async () => {
    const r = await audit(cleanFixture());
    expect(r.blind).toBeNull();
    expect(r.scanned).toBe(5);
    expect(r.indexable).toBe(4);
    expect(failing(r)).toEqual([]);
    expect(formatReport(r).text).toMatch(/✓ SEO audit passed\./);
  });
});

describe('audit-seo: each check fails on its own fault', () => {
  type Case = { id: string; mutate: (f: Record<string, Page>) => void; sitemap?: string[]; alsoFails?: string[] };
  const cases: Case[] = [
    { id: '1', mutate: (f) => (f['en/about.html'].canonical = url('/elsewhere')) },
    { id: '1', mutate: (f) => (f['de/about.html'].title = f['de.html'].title) },
    { id: '2', mutate: (f) => (f['en/about.html'].title = 'Short') },
    { id: '3', mutate: (f) => (f['de/about.html'].desc = 'Too short.') },
    { id: '4', mutate: (f) => (f['en/about.html'].h1s = ['One', 'Two']) },
    { id: '5', mutate: (f) => (f['en/about.html'].ld = ['{not json']) },
    { id: '6', mutate: (f) => (f['en.html'].ld = [JSON.stringify({ '@type': 'WebSite', potentialAction: { '@type': 'SearchAction' } })]) },
    {
      id: '6',
      mutate: (f) =>
        (f['en/about.html'].ld = [JSON.stringify({ '@type': 'HowTo', step: [{ '@type': 'HowToStep', name: 'en2w1 en2w2', url: `${url('/about')}#step-1` }] })]),
    },
    {
      id: '7',
      mutate: (f) => (f['en/about.html'].ld = [JSON.stringify({ '@type': 'BreadcrumbList', itemListElement: [{ position: 1, name: 'Home', item: url('/') }] })]),
    },
    {
      id: '7',
      mutate: (f) => {
        f['de/about.html'].nav = ['Startseite', 'Über uns'];
        f['de/about.html'].ld = [
          JSON.stringify({
            '@type': 'BreadcrumbList',
            itemListElement: [
              { position: 1, name: 'Startseite', item: url('/de') },
              { position: 2, name: 'Über uns', item: url('/about') },
            ],
          }),
        ];
      },
    },
    { id: '8a', mutate: (f) => (f['en/about.html'].body = words('thin', 120)) },
    // A copied body is also a copied set of sequences on the German pages' English twin.
    { id: '8b', mutate: (f) => (f['en/about.html'].body = f['en.html'].body), alsoFails: ['8c'] },
    { id: '8c', mutate: (f) => (f['de/about.html'].body = f['en/about.html'].body), alsoFails: ['8b'] },
    { id: '9', mutate: () => undefined, sitemap: [...CLEAN_SITEMAP, '/account'] },
    { id: '10', mutate: () => undefined, sitemap: ['/', '/de', '/about'] },
    { id: '11', mutate: (f) => (f['en/about.html'].links = ['/no-such-page']) },
    { id: '11', mutate: (f) => (f['en/about.html'].links = ['/tools/audio-converter']) },
    { id: '12', mutate: (f) => (f['de/about.html'].hreflang = [['de-DE', url('/de/about')], ['x-default', url('/about')]]) },
    // An indexable /account is also missing from the sitemap and canonical-less.
    { id: '13', mutate: (f) => (f['en/account.html'].robots = 'index, follow'), alsoFails: ['1', '3', '8a', '10'] },
  ];

  it.each(cases.map((c, i) => [`${c.id} (#${i})`, c] as const))('%s', async (_label, c) => {
    const f = cleanFixture();
    c.mutate(f);
    const r = await audit(f, c.sitemap ?? CLEAN_SITEMAP);
    const got = failing(r);
    expect(got).toContain(c.id);
    const allowed = new Set([c.id, ...(c.alsoFails ?? [])]);
    expect(got.filter((x) => !allowed.has(x))).toEqual([]);
  });

  it('a followed link to a listed, noindex page is a warning, not a failure (11c)', async () => {
    const f = cleanFixture();
    // A page still in PENDING_ALLOWLIST (the upscaler left it for the quality-gated list, MM195).
    f['en/about.html'].links = ['/tools/blur-faces-in-photo'];
    const r = await audit(f);
    expect(failing(r)).toEqual([]);
    expect(r.checks['11'].warnings.join('\n')).toMatch(/11c/);
  });

  it('lengths warn outside the enforced locales', async () => {
    const f = cleanFixture();
    f['fr.html'] = { ...f['de.html'], title: 'Court', canonical: url('/fr'), hreflang: undefined, body: words('fr1') };
    const r = await runAuditWith(f, [...LOCALES, { code: 'fr-FR', prefix: 'fr', translated: true, reviewed: false }], [...CLEAN_SITEMAP, '/fr']);
    expect(r.checks['2'].failures).toEqual([]);
    expect(r.checks['2'].warnings.join('\n')).toMatch(/\/fr: title is 5 characters/);
  });
});

async function runAuditWith(pages: Record<string, Page>, locales: typeof LOCALES, sitemap: string[]) {
  dir = mkdtempSync(join(tmpdir(), 'audit-seo-'));
  for (const [rel, p] of Object.entries(pages)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), html(p));
  }
  writeFileSync(join(dir, 'sitemap.xml.body'), sitemapFor(sitemap));
  return runAudit({ root: ROOT, appDir: dir, locales });
}

describe('audit-seo: blind runs never pass', () => {
  it('no build output', async () => {
    const r = await runAudit({ root: ROOT, appDir: join(tmpdir(), 'audit-seo-missing-dir'), locales: LOCALES });
    expect(r.blind).toMatch(/no build output/);
  });

  it('no English HTML', async () => {
    const f = cleanFixture();
    delete f['en.html'];
    delete f['en/about.html'];
    delete f['en/account.html'];
    const r = await audit(f);
    expect(r.blind).toMatch(/no English HTML/);
  });

  it('a source list that cannot be read', async () => {
    const r = await runAudit({ root: tmpdir(), appDir: tmpdir(), locales: LOCALES });
    expect(r.blind).toMatch(/REVIEW_INDEXED_TOOL_SLUGS/);
  });
});

describe('audit-seo helpers', () => {
  it('tokens, sequences and page-specific words', () => {
    expect(tokens('Héllo, wörld! 4K-video')).toEqual(['héllo', 'wörld', '4k', 'video']);
    expect(sequences(['a', 'b', 'c', 'd', 'e', 'f'])).toEqual(['a b c d e', 'b c d e f']);
    const toks = 'a b c d e f g h'.split(' ');
    expect(specificWordCount(toks, () => false)).toBe(8);
    expect(specificWordCount(toks, () => true)).toBe(0);
    // Only the last sequence is specific: it covers tokens d..h.
    expect(specificWordCount(toks, (s) => s !== 'd e f g h')).toBe(5);
  });

  it('reads the visible trail without the separators', () => {
    expect(
      breadcrumbTrail('<nav data-breadcrumb=""><ol><li><a href="/">Home</a></li><li aria-hidden="true">/</li><li aria-current="page">About</li></ol></nav>'),
    ).toEqual(['Home', 'About']);
    expect(breadcrumbTrail('<nav aria-label="Breadcrumb"><ol><li>Home</li></ol></nav>')).toBeNull();
    // Struck-through words are shown as withdrawn, not part of the name.
    expect(
      breadcrumbTrail('<nav data-breadcrumb=""><ol><li aria-current="page">The Sound of <s class="x">Silence</s> Quality</li></ol></nav>'),
    ).toEqual(['The Sound of Quality']);
  });

  it('maps build paths to public paths', () => {
    const prefixes = new Set(['en', 'de']);
    expect(routeOf('en.html', prefixes)).toEqual({ locale: 'en', route: '/', path: '/' });
    expect(routeOf('en/tools/x.html', prefixes)).toEqual({ locale: 'en', route: '/tools/x', path: '/tools/x' });
    expect(routeOf('de.html', prefixes)).toEqual({ locale: 'de', route: '/', path: '/de' });
    expect(routeOf('de/tools/x.html', prefixes)).toEqual({ locale: 'de', route: '/tools/x', path: '/de/tools/x' });
    expect(routeOf('dr/docs.html', prefixes)).toEqual({ locale: null, route: '/dr/docs', path: '/dr/docs' });
  });
});
