/**
 * MM174 (growth spec §6.5): IndexNow.
 *
 * - the sitemap diff: added, changed and removed are exact; an unchanged
 *   address is in none of them;
 * - the key rule: absent, too short, illegal character, valid;
 * - `scripts/indexnow.mjs` with the variable unset exits 0 and says so, and a
 *   real run never prints the key;
 * - `scripts/write-indexnow-key.mjs` writes nothing without a valid key or on
 *   a translator deployment, and exactly `<key>.txt` holding the key otherwise;
 * - `.gitignore` keeps any such file out of git.
 *
 * No network: every request goes to a fake fetch.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  ENDPOINT,
  KEY_RE,
  MAX_URLS_PER_POST,
  buildPayloads,
  describeStatus,
  diffSitemaps,
  parseSitemap,
  partitionByHost,
  readKey,
} from './lib/indexnow.mjs';
import { parseArgs, run } from './indexnow.mjs';
import { writeIndexNowKey } from './write-indexnow-key.mjs';

const ROOT = join(__dirname, '..');
const O = 'https://www.media-manipulator.com';
// A made-up key for tests only; never a real one.
const KEY = 'test-key-0123456789abcdef';

const sitemap = (entries: Array<[string, string | null]>) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries
    .map(
      ([loc, lastmod]) =>
        `<url>\n<loc>${loc}</loc>\n<xhtml:link rel="alternate" hreflang="x-default" href="${loc}" />\n${lastmod ? `<lastmod>${lastmod}</lastmod>\n` : ''}</url>`,
    )
    .join('\n')}\n</urlset>\n`;

describe('sitemap diff', () => {
  const OLD = sitemap([
    [`${O}/`, '2026-10-28'],
    [`${O}/about`, '2026-10-28'],
    [`${O}/pricing`, '2026-10-26'],
    [`${O}/tools/gone`, '2026-01-01'],
  ]);
  const NEW = sitemap([
    [`${O}/`, '2026-10-28'],
    [`${O}/about`, '2026-12-09'],
    [`${O}/pricing`, '2026-10-26'],
    [`${O}/de`, '2026-10-28'],
    [`${O}/blog`, '2026-12-04'],
  ]);

  it('reads every <url>: its <loc> and <lastmod>, not the xhtml:link alternates', () => {
    const m = parseSitemap(NEW);
    expect([...m.keys()]).toEqual([`${O}/`, `${O}/about`, `${O}/pricing`, `${O}/de`, `${O}/blog`]);
    expect(m.get(`${O}/about`)).toBe('2026-12-09');
    expect(parseSitemap(sitemap([[`${O}/x`, null]])).get(`${O}/x`)).toBeNull();
    expect(parseSitemap('<urlset><url><loc>https://www.media-manipulator.com/a?x=1&amp;y=2</loc></url></urlset>').has(`${O}/a?x=1&y=2`)).toBe(true);
  });

  it('the three lists are exact, and an unchanged address is in none of them', () => {
    const d = diffSitemaps(OLD, NEW);
    expect(d).toEqual({
      added: [`${O}/blog`, `${O}/de`],
      changed: [`${O}/about`],
      removed: [`${O}/tools/gone`],
    });
    for (const unchanged of [`${O}/`, `${O}/pricing`]) {
      expect([...d.added, ...d.changed, ...d.removed]).not.toContain(unchanged);
    }
  });

  it('identical sitemaps: nothing in any list', () => {
    expect(diffSitemaps(NEW, NEW)).toEqual({ added: [], changed: [], removed: [] });
  });

  it('a lastmod that appears or disappears counts as changed', () => {
    const d = diffSitemaps(sitemap([[`${O}/a`, null]]), sitemap([[`${O}/a`, '2026-12-09']]));
    expect(d.changed).toEqual([`${O}/a`]);
  });

  it('drops addresses on another host (a translator subdomain needs its own key)', () => {
    const { kept, dropped } = partitionByHost([`${O}/a`, 'https://de.translate.media-manipulator.com/de', 'https://media-manipulator.com/b', 'not a url']);
    expect(kept).toEqual([`${O}/a`]);
    expect(dropped).toHaveLength(3);
  });

  it('splits at the protocol limit of 10,000 addresses per POST, with no keyLocation', () => {
    const urls = Array.from({ length: MAX_URLS_PER_POST + 1 }, (_, i) => `${O}/p${i}`);
    const p = buildPayloads(KEY, urls);
    expect(p.map((x) => x.urlList.length)).toEqual([MAX_URLS_PER_POST, 1]);
    expect(p[0]).toEqual({ host: 'www.media-manipulator.com', key: KEY, urlList: urls.slice(0, MAX_URLS_PER_POST) });
    expect(p[0]).not.toHaveProperty('keyLocation');
  });

  it('reads the status codes the protocol defines', () => {
    expect(describeStatus(200).ok).toBe(true);
    expect(describeStatus(202).ok).toBe(true);
    for (const s of [400, 403, 422, 429, 500]) expect(describeStatus(s).ok, String(s)).toBe(false);
    expect(describeStatus(429, '120').message).toContain('120');
  });
});

describe('key rule', () => {
  it.each([
    ['absent', undefined, 'unset'],
    ['empty', '', 'unset'],
    ['too short (7)', 'abc1234', 'invalid'],
    ['too long (129)', 'a'.repeat(129), 'invalid'],
    ['illegal character', 'abcd_1234', 'invalid'],
    ['a dot', 'abcd.1234', 'invalid'],
  ])('%s: treated as unset', (_name, value, reason) => {
    expect(readKey({ INDEXNOW_KEY: value })).toEqual({ key: null, reason });
  });

  it.each([['8 characters', 'abcd1234'], ['128 characters', 'A-9'.repeat(42) + 'ab'], ['hex from openssl rand -hex 16', '0123456789abcdef0123456789abcdef']])(
    'valid: %s',
    (_name, value) => {
      expect(KEY_RE.test(value)).toBe(true);
      expect(readKey({ INDEXNOW_KEY: value })).toEqual({ key: value, reason: null });
    },
  );
});

describe('scripts/indexnow.mjs', () => {
  const capture = () => {
    const lines: string[] = [];
    return { lines, out: (s: string) => lines.push(s), err: (s: string) => lines.push(`ERR ${s}`) };
  };

  it('parses its arguments; --old is required', () => {
    expect(parseArgs(['--old', 'x.xml'])).toMatchObject({ old: 'x.xml', new: `${O}/sitemap.xml`, dryRun: false, error: null });
    expect(parseArgs(['--old', 'a', '--new', 'b', '--dry-run'])).toMatchObject({ old: 'a', new: 'b', dryRun: true, error: null });
    expect(parseArgs([]).error).toMatch(/--old/);
    expect(parseArgs(['--old']).error).toMatch(/--old/);
    expect(parseArgs(['--old', 'a', '--all']).error).toMatch(/unknown/);
  });

  it('with the variable unset (as a process): exits 0, prints the message, reads nothing', () => {
    const env = { ...process.env };
    delete env.INDEXNOW_KEY;
    const r = spawnSync(process.execPath, [join(__dirname, 'indexnow.mjs'), '--old', 'x.xml'], { env, encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe('INDEXNOW_KEY is not set; nothing submitted.');
  });

  it('an invalid key is treated as unset, and its value is not printed', async () => {
    const c = capture();
    const fetchImpl = (() => {
      throw new Error('no request may be made');
    }) as unknown as typeof fetch;
    expect(await run({ argv: ['--old', 'x.xml'], env: { INDEXNOW_KEY: 'bad_key!' }, fetchImpl, ...c })).toBe(0);
    expect(c.lines.join('\n')).toContain('INDEXNOW_KEY is not set; nothing submitted.');
    expect(c.lines.join('\n')).not.toContain('bad_key!');
  });

  describe('with a key, against fake sitemaps and a fake endpoint', () => {
    let dir = '';
    afterEach(() => {
      if (dir) rmSync(dir, { recursive: true, force: true });
      dir = '';
    });

    const setup = (keyFileBody: string | null, postStatus = 202) => {
      dir = mkdtempSync(join(tmpdir(), 'mm174-indexnow-'));
      const oldFile = join(dir, 'before.xml');
      writeFileSync(oldFile, sitemap([[`${O}/`, '2026-10-28'], [`${O}/about`, '2026-10-28']]));
      const newXml = sitemap([[`${O}/`, '2026-10-28'], [`${O}/about`, '2026-12-09'], [`${O}/de`, '2026-10-28'], ['https://other.example/x', '2026-12-09']]);
      const calls: Array<{ url: string; init?: RequestInit }> = [];
      const fetchImpl = (async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        if (url === `${O}/sitemap.xml`) return new Response(newXml, { status: 200 });
        if (url === `${O}/${KEY}.txt`) return keyFileBody === null ? new Response('not found', { status: 404 }) : new Response(keyFileBody, { status: 200 });
        if (url === ENDPOINT) return new Response('', { status: postStatus, headers: postStatus === 429 ? { 'Retry-After': '60' } : {} });
        throw new Error(`unexpected request ${url}`);
      }) as unknown as typeof fetch;
      return { oldFile, calls, fetchImpl };
    };

    it('--dry-run prints the three lists with counts and sends nothing', async () => {
      const { oldFile, calls, fetchImpl } = setup(KEY);
      const c = capture();
      expect(await run({ argv: ['--old', oldFile, '--dry-run'], env: { INDEXNOW_KEY: KEY }, fetchImpl, ...c })).toBe(0);
      const text = c.lines.join('\n');
      expect(text).toContain('added: 1');
      expect(text).toContain(`  ${O}/de`);
      expect(text).toContain('changed: 1');
      expect(text).toContain(`  ${O}/about`);
      expect(text).toContain('removed: 0');
      expect(text).toContain('ERR warning: not on www.media-manipulator.com, dropped (added): https://other.example/x');
      expect(text).toContain('dry run: 2 address(es) would be submitted; nothing sent.');
      expect(calls.map((x) => x.url)).toEqual([`${O}/sitemap.xml`]);
      expect(text).not.toContain(KEY);
    });

    it('--dry-run with no key still prints the lists and sends nothing', async () => {
      const { oldFile, calls, fetchImpl } = setup(KEY);
      const c = capture();
      expect(await run({ argv: ['--old', oldFile, '--dry-run'], env: {}, fetchImpl, ...c })).toBe(0);
      expect(c.lines).toContain('added: 1');
      expect(c.lines.at(-1)).toBe('INDEXNOW_KEY is not set; nothing submitted.');
      expect(calls.map((x) => x.url)).toEqual([`${O}/sitemap.xml`]);
    });

    it('checks the key file is live first, and stops without printing its address when it is not', async () => {
      const { oldFile, calls, fetchImpl } = setup(null);
      const c = capture();
      expect(await run({ argv: ['--old', oldFile], env: { INDEXNOW_KEY: KEY }, fetchImpl, ...c })).toBe(1);
      expect(c.lines).toContain('ERR key file is not live; deploy first');
      expect(calls.some((x) => x.url === ENDPOINT)).toBe(false);
      expect(c.lines.join('\n')).not.toContain(KEY);
    });

    it('a key file with other content is not live', async () => {
      const { oldFile, fetchImpl } = setup('someone-elses-key');
      const c = capture();
      expect(await run({ argv: ['--old', oldFile], env: { INDEXNOW_KEY: KEY }, fetchImpl, ...c })).toBe(1);
    });

    it.each([[200], [202]])('submits only what changed in one POST; %i is success; the key is never printed', async (status) => {
      const { oldFile, calls, fetchImpl } = setup(KEY, status);
      const c = capture();
      expect(await run({ argv: ['--old', oldFile], env: { INDEXNOW_KEY: KEY }, fetchImpl, ...c })).toBe(0);
      const posts = calls.filter((x) => x.url === ENDPOINT);
      expect(posts).toHaveLength(1);
      expect(posts[0].init?.method).toBe('POST');
      expect(new Headers(posts[0].init?.headers).get('content-type')).toBe('application/json; charset=utf-8');
      expect(JSON.parse(String(posts[0].init?.body))).toEqual({ host: 'www.media-manipulator.com', key: KEY, urlList: [`${O}/de`, `${O}/about`] });
      expect(c.lines.join('\n')).toContain(`${status}`);
      expect(c.lines.join('\n')).not.toContain(KEY);
    });

    it.each([[400], [403], [422], [429]])('%i exits 1 and is not retried', async (status) => {
      const { oldFile, calls, fetchImpl } = setup(KEY, status);
      const c = capture();
      expect(await run({ argv: ['--old', oldFile], env: { INDEXNOW_KEY: KEY }, fetchImpl, ...c })).toBe(1);
      expect(calls.filter((x) => x.url === ENDPOINT)).toHaveLength(1);
      if (status === 429) expect(c.lines.join('\n')).toContain('retry after 60');
      expect(c.lines.join('\n')).not.toContain(KEY);
    });

    it('nothing changed: prints "no changes" and sends nothing', async () => {
      const { calls, fetchImpl } = setup(KEY);
      const same = join(dir, 'same.xml');
      writeFileSync(same, sitemap([[`${O}/`, '2026-10-28']]));
      const c = capture();
      expect(await run({ argv: ['--old', same, '--new', same], env: { INDEXNOW_KEY: KEY }, fetchImpl, ...c })).toBe(0);
      expect(c.lines.at(-1)).toBe('no changes');
      expect(calls).toHaveLength(0);
    });
  });
});

describe('scripts/write-indexnow-key.mjs (prebuild)', () => {
  let dir = '';
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = '';
  });
  const fresh = () => (dir = mkdtempSync(join(tmpdir(), 'mm174-public-')));

  it.each([
    ['unset', {}],
    ['invalid', { INDEXNOW_KEY: 'short' }],
    ['a translator deployment', { INDEXNOW_KEY: KEY, NEXT_PUBLIC_DEPLOY_ROLE: 'translator' }],
  ])('%s: writes no file and does not fail', (_name, env) => {
    const publicDir = fresh();
    const lines: string[] = [];
    const r = writeIndexNowKey({ env, publicDir, log: (s) => lines.push(s) });
    expect(r.written).toBe(false);
    expect(readdirSync(publicDir)).toEqual([]);
    expect(lines).toHaveLength(1);
    expect(lines.join('\n')).not.toContain(KEY);
  });

  it('a valid key: writes exactly <key>.txt holding the key, and prints neither', () => {
    const publicDir = fresh();
    const lines: string[] = [];
    const r = writeIndexNowKey({ env: { INDEXNOW_KEY: KEY }, publicDir, log: (s) => lines.push(s) });
    expect(r.written).toBe(true);
    expect(readdirSync(publicDir)).toEqual([`${KEY}.txt`]);
    expect(readFileSync(join(publicDir, `${KEY}.txt`), 'utf8')).toBe(KEY);
    expect(lines.join('\n')).not.toContain(KEY);
  });

  it('a write that fails does not fail the build and does not print the path', () => {
    const lines: string[] = [];
    const notADir = join(fresh(), 'file');
    writeFileSync(notADir, 'x');
    const r = writeIndexNowKey({ env: { INDEXNOW_KEY: KEY }, publicDir: notADir, log: (s) => lines.push(s) });
    expect(r.written).toBe(false);
    expect(lines.join('\n')).not.toContain(KEY);
  });

  it('is wired as prebuild, so `npm run build` runs it before next build', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    expect(pkg.scripts.prebuild).toBe('node scripts/write-indexnow-key.mjs');
  });
});

describe('.gitignore', () => {
  it('ignores a key file in public/, and keeps ads.txt, humans.txt and nested licence files tracked', () => {
    const ignored = (p: string) => spawnSync('git', ['check-ignore', '-q', '--no-index', p], { cwd: ROOT }).status === 0;
    expect(ignored(`public/${KEY}.txt`)).toBe(true);
    expect(ignored('public/0123456789abcdef0123456789abcdef.txt')).toBe(true);
    expect(ignored('public/ads.txt')).toBe(false);
    expect(ignored('public/humans.txt')).toBe(false);
    expect(ignored('public/fonts/studio/OFL.txt')).toBe(false);
  });
});
