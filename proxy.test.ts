/**
 * MM51: the locale proxy routes every registered prefix, including the
 * hyphenated ones (`zh-cn`, `pt-br`), with no per-locale code.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest } from 'next/server';

import { LEGACY_PATH_REDIRECTS, config, proxy } from './proxy';
import { publicLocalePrefixes, translatorLocales } from './i18n/locales';
import { getToolBySlug } from './content/toolPages';
import { isToolAliasSlug } from './content/toolAliases';
import { REVIEW_INDEXED_TOOL_SLUGS } from './content/reviewAllowlist';
import { isLocaleIndexHeld } from './content/localeIndexHold';

/** Tool slugs served by a route of their own (`app/(localized)/[lang]/tools/<slug>/`). */
const STATIC_TOOL_ROUTES = readdirSync(join(__dirname, 'app/(localized)/[lang]/tools'), { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('['))
  .map((d) => d.name);

const ORIGIN = 'https://www.media-manipulator.com';
const run = (path: string) => proxy(new NextRequest(new URL(path, ORIGIN)));
const isPassThrough = (res: Response) => res.headers.get('x-middleware-next') === '1';
const rewriteTarget = (res: Response) => {
  const raw = res.headers.get('x-middleware-rewrite');
  return raw ? new URL(raw).pathname : null;
};

describe('proxy', () => {
  it('knows all 17 public prefixes', () => {
    expect(publicLocalePrefixes).toHaveLength(17);
    expect(publicLocalePrefixes).toEqual(
      expect.arrayContaining(['zh-cn', 'zh-tw', 'pt-pt', 'pt-br', 'ar', 'fr', 'it', 'ja', 'ko', 'hi', 'vi']),
    );
  });

  it.each(publicLocalePrefixes.map((p) => [p]))('passes /%s and its sub-paths through untouched', (prefix) => {
    for (const path of [`/${prefix}`, `/${prefix}/`, `/${prefix}/tools/compress-image`]) {
      const res = run(path);
      expect(isPassThrough(res), path).toBe(true);
      expect(rewriteTarget(res), path).toBeNull();
    }
  });

  it('permanently redirects /en and /en/... to the unprefixed URL', () => {
    const root = run('/en');
    expect(root.status).toBe(308);
    expect(new URL(root.headers.get('location')!).pathname).toBe('/');
    const sub = run('/en/about');
    expect(sub.status).toBe(308);
    expect(new URL(sub.headers.get('location')!).pathname).toBe('/about');
  });

  it('rewrites unprefixed paths onto the English tree', () => {
    expect(rewriteTarget(run('/'))).toBe('/en');
    expect(rewriteTarget(run('/tools/compress-image'))).toBe('/en/tools/compress-image');
  });

  it('does not treat unregistered look-alike prefixes as locales', () => {
    for (const path of ['/pt', '/zh', '/pt/about', '/zh-hk', '/arabic']) {
      expect(rewriteTarget(run(path)), path).toBe(`/en${path}`);
    }
  });

  it('leaves /dr, /embed, /api and files alone', () => {
    for (const path of ['/dr', '/dr/x', '/embed/content-studio', '/api/x', '/robots.txt']) {
      const res = run(path);
      expect(isPassThrough(res), path).toBe(true);
    }
  });

  // MM42: the chromeless Motion editor is never localized or rewritten.
  it.each(['', ...publicLocalePrefixes.map((p) => `/${p}`)])(
    'does not rewrite /motion/... requested from locale %s',
    (localePrefix) => {
      const paths = ['/motion', '/motion/new', '/motion/abc-123'];
      for (const path of paths) {
        const res = run(path);
        expect(isPassThrough(res), path).toBe(true);
        expect(rewriteTarget(res), path).toBeNull();
        expect(res.status, path).not.toBe(308);
      }
      // A locale-prefixed /<lang>/motion/... is just an unknown page under that
      // locale (passed through, never rewritten onto the English tree).
      if (localePrefix) {
        const res = run(`${localePrefix}/motion/new`);
        expect(rewriteTarget(res)).toBeNull();
      }
    },
  );

  it('keeps /motion-* look-alikes and /tools/motion on the locale logic', () => {
    expect(rewriteTarget(run('/motion-graphics'))).toBe('/en/motion-graphics');
    expect(rewriteTarget(run('/motions'))).toBe('/en/motions');
    expect(rewriteTarget(run('/tools/motion'))).toBe('/en/tools/motion');
  });

  it('excludes /motion in the matcher exactly', () => {
    const matcher = new RegExp(`^${config.matcher[0]}$`);
    expect(matcher.test('/motion')).toBe(false);
    expect(matcher.test('/motion/new')).toBe(false);
    expect(matcher.test('/motion-graphics')).toBe(true);
    expect(matcher.test('/motions')).toBe(true);
    expect(matcher.test('/tools/motion')).toBe(true);
  });
  // MM97: the chromeless Aperture editor is never localized or rewritten.
  it.each(['', ...publicLocalePrefixes.map((p) => `/${p}`)])(
    'does not rewrite /photo/... requested from locale %s',
    (localePrefix) => {
      for (const path of ['/photo', '/photo/new', '/photo/abc-123']) {
        const res = run(path);
        expect(isPassThrough(res), path).toBe(true);
        expect(rewriteTarget(res), path).toBeNull();
        expect(res.status, path).not.toBe(308);
      }
      if (localePrefix) expect(rewriteTarget(run(`${localePrefix}/photo/new`))).toBeNull();
    },
  );

  it('keeps /photo-* look-alikes and /tools/aperture on the locale logic', () => {
    expect(rewriteTarget(run('/photography'))).toBe('/en/photography');
    expect(rewriteTarget(run('/photo-tips'))).toBe('/en/photo-tips');
    expect(rewriteTarget(run('/tools/aperture'))).toBe('/en/tools/aperture');
  });

  it('excludes /photo in the matcher exactly', () => {
    const matcher = new RegExp(`^${config.matcher[0]}$`);
    expect(matcher.test('/photo')).toBe(false);
    expect(matcher.test('/photo/new')).toBe(false);
    expect(matcher.test('/photography')).toBe(true);
    expect(matcher.test('/tools/aperture')).toBe(true);
  });
});


/**
 * MM56 defect 1 (Mitch's dry run): `de.translate…` opened in English. A translator
 * deployment lands unprefixed URLs on its own locale and keeps `/en/...` as the
 * English view; with the role unset nothing changes (production).
 */
describe('proxy on a translator deployment (MM56)', () => {
  afterEach(() => vi.unstubAllEnvs());
  const asTranslator = (code: string) => {
    vi.stubEnv('NEXT_PUBLIC_DEPLOY_ROLE', 'translator');
    vi.stubEnv('NEXT_PUBLIC_TRANSLATOR_LOCALE', code);
  };
  const location = (res: Response) => {
    const raw = res.headers.get('location');
    return raw ? new URL(raw).pathname + new URL(raw).search : null;
  };

  it('redirects / and unprefixed pages to the German prefix on de-DE (307, query kept)', () => {
    asTranslator('de-DE');
    for (const [from, to] of [
      ['/', '/de'],
      ['/about', '/de/about'],
      ['/tools/compress-image?x=1', '/de/tools/compress-image?x=1'],
      ['/translate-guide', '/de/translate-guide'],
    ]) {
      const res = run(from);
      expect(res.status, from).toBe(307);
      expect(location(res), from).toBe(to);
    }
  });

  it.each(translatorLocales.map((l) => [l.code, l.prefix]))('%s lands / on /%s', (code, prefix) => {
    asTranslator(code);
    expect(location(run('/'))).toBe(`/${prefix}`);
    // The locale's own pages pass through untouched.
    expect(isPassThrough(run(`/${prefix}/about`))).toBe(true);
  });

  it('accepts the locale code case-insensitively, like translatorLocale()', () => {
    asTranslator('de-de');
    expect(location(run('/about'))).toBe('/de/about');
  });

  it('serves /en and /en/... as the English view instead of redirecting them', () => {
    asTranslator('de-DE');
    for (const path of ['/en', '/en/about']) {
      const res = run(path);
      expect(isPassThrough(res), path).toBe(true);
      expect(res.status, path).not.toBe(308);
    }
  });

  it('leaves /dr, /embed, /motion, /api and files alone', () => {
    asTranslator('ar-SA');
    for (const path of ['/dr', '/dr/x', '/embed/content-studio', '/motion/new', '/api/translator/me', '/robots.txt']) {
      expect(isPassThrough(run(path)), path).toBe(true);
    }
  });

  it('an invalid or missing locale keeps the production routing (hardened, unarmed)', () => {
    for (const bad of ['', 'xx-XX', 'en-US']) {
      asTranslator(bad);
      expect(rewriteTarget(run('/about')), bad).toBe('/en/about');
      expect(run('/en/about').status, bad).toBe(308);
    }
  });

  it('production (role unset) is unchanged: rewrite to /en, 308 for /en/...', () => {
    vi.stubEnv('NEXT_PUBLIC_DEPLOY_ROLE', '');
    vi.stubEnv('NEXT_PUBLIC_TRANSLATOR_LOCALE', 'de-DE');
    expect(rewriteTarget(run('/'))).toBe('/en');
    expect(rewriteTarget(run('/about'))).toBe('/en/about');
    expect(run('/en/about').status).toBe(308);
  });
});

// MM145: /sign-up is English only until MM146. Every locale prefix 308s to the English page
// and the QR / UTM query survives the hop.
describe('MM145: English-only /sign-up', () => {
  it.each(publicLocalePrefixes.map((p) => [p]))('/%s/sign-up → 308 /sign-up with the query kept', (prefix) => {
    const res = run(`/${prefix}/sign-up?m=hoodie&utm_source=x`);
    expect(res.status).toBe(308);
    const location = new URL(res.headers.get('location')!);
    expect(location.pathname).toBe('/sign-up');
    expect(location.searchParams.get('m')).toBe('hoodie');
    expect(location.searchParams.get('utm_source')).toBe('x');
  });

  it('also redirects the trailing-slash form', () => {
    const res = run('/de/sign-up/');
    expect(res.status).toBe(308);
    expect(new URL(res.headers.get('location')!).pathname).toBe('/sign-up');
  });

  it('serves /sign-up itself from the English tree, query intact', () => {
    const res = run('/sign-up?m=mug');
    expect(rewriteTarget(res)).toBe('/en/sign-up');
  });

  it('leaves look-alike paths under a locale alone', () => {
    for (const path of ['/ru/sign-up-later', '/ru/sign-upx', '/ru/tools/sign-up']) {
      const res = run(path);
      expect(isPassThrough(res), path).toBe(true);
    }
  });

  it('/en/sign-up still goes to the unprefixed URL with the query', () => {
    const res = run('/en/sign-up?m=cap');
    expect(res.status).toBe(308);
    const location = new URL(res.headers.get('location')!);
    expect(location.pathname).toBe('/sign-up');
    expect(location.searchParams.get('m')).toBe('cap');
  });
});

// MM175: the comparison pages are English only. Every locale prefix 308s to the English
// address, query kept; the English address is served from the English tree.
describe('MM175: English-only /alternatives/<slug>', () => {
  it.each(publicLocalePrefixes.map((p) => [p]))('/%s/alternatives/remove-bg → 308 /alternatives/remove-bg', (prefix) => {
    const res = run(`/${prefix}/alternatives/remove-bg?utm_source=x`);
    expect(res.status).toBe(308);
    const location = new URL(res.headers.get('location')!);
    expect(location.pathname).toBe('/alternatives/remove-bg');
    expect(location.searchParams.get('utm_source')).toBe('x');
  });

  it('also redirects the trailing-slash form', () => {
    const res = run('/de/alternatives/remove-bg/');
    expect(res.status).toBe(308);
    expect(new URL(res.headers.get('location')!).pathname).toBe('/alternatives/remove-bg');
  });

  it('serves /alternatives/remove-bg from the English tree', () => {
    expect(rewriteTarget(run('/alternatives/remove-bg'))).toBe('/en/alternatives/remove-bg');
  });

  it('leaves look-alike paths and the (non-existent) index under a locale alone', () => {
    for (const path of ['/ru/alternatives', '/ru/alternatives/', '/ru/alternatives-x', '/ru/tools/alternatives/remove-bg']) {
      const res = run(path);
      expect(isPassThrough(res), path).toBe(true);
    }
  });
});

// MM176: the guessed addresses. One 308 each, query kept, locale prefix kept when the target is
// translated; English-only targets drop it. Anything not in the table still reaches the 404.
describe('MM176: legacy path redirects', () => {
  const location = (res: Response) => new URL(res.headers.get('location')!);
  const ROWS = Object.entries(LEGACY_PATH_REDIRECTS);

  it('is the table the ticket decided', () => {
    expect(LEGACY_PATH_REDIRECTS).toEqual({
      '/login': '/account?auth=signin',
      '/signin': '/account?auth=signin',
      '/sign-in': '/account?auth=signin',
      '/log-in': '/account?auth=signin',
      '/signup': '/sign-up',
      '/register': '/sign-up',
      '/faq': '/pricing#faq',
      '/docs': '/tutorials',
      '/privacy': '/privacy-policy',
      '/tools/extract-audio': '/tools/extract-audio-from-video',
      '/tools/video-to-audio': '/tools/extract-audio-from-video',
      '/tools/remove-background': '/tools/remove-background-from-image',
      '/tools/background-remover': '/tools/remove-background-from-image',
      '/tools/trim-video': '/tools/video-trimmer',
      '/tools/resize-image': '/tools/image-resizer',
      '/tools/image-compressor': '/tools/compress-image',
      '/tools/remove-exif': '/tools/remove-exif-metadata',
    });
  });

  it.each(ROWS)('%s → 308 %s, query kept', (from, to) => {
    const target = new URL(to, ORIGIN);
    for (const path of [from, `${from}/`, `/en${from}`]) {
      const res = run(`${path}?utm_source=grok&x=1`);
      expect(res.status, path).toBe(308);
      const loc = location(res);
      expect(loc.origin, path).toBe(ORIGIN);
      expect(loc.pathname, path).toBe(target.pathname);
      expect(loc.hash, path).toBe(target.hash);
      expect(loc.searchParams.get('utm_source'), path).toBe('grok');
      expect(loc.searchParams.get('x'), path).toBe('1');
      target.searchParams.forEach((value, key) => expect(loc.searchParams.get(key), path).toBe(value));
    }
  });

  it.each(publicLocalePrefixes.map((p) => [p]))('/%s/<row> keeps the prefix for translated targets only', (prefix) => {
    for (const [from, to] of ROWS) {
      const res = run(`/${prefix}${from}?utm_source=grok`);
      expect(res.status, from).toBe(308);
      const target = new URL(to, ORIGIN);
      const loc = location(res);
      // /sign-up is English only (MM145): no prefix, one hop.
      expect(loc.pathname, from).toBe(target.pathname === '/sign-up' ? '/sign-up' : `/${prefix}${target.pathname}`);
      expect(loc.hash, from).toBe(target.hash);
      expect(loc.searchParams.get('utm_source'), from).toBe('grok');
      if (target.pathname === '/account') expect(loc.searchParams.get('auth'), from).toBe('signin');
    }
  });

  it('the target’s own query wins over a same-named one on the request', () => {
    const loc = location(run('/login?auth=signup&next=1'));
    expect(loc.searchParams.get('auth')).toBe('signin');
    expect(loc.searchParams.get('next')).toBe('1');
  });

  it('leaves unknown and look-alike paths on the normal route (still a 404 page)', () => {
    for (const path of ['/no-such-page', '/faqs', '/docs/api', '/login-help', '/tools/login', '/signups', '/privacy/x', '/privacys']) {
      const res = run(path);
      expect(res.status, path).not.toBe(308);
      expect(rewriteTarget(res), path).toBe(`/en${path}`);
    }
    for (const path of ['/de/no-such-page', '/de/docs/api', '/de/faqs']) {
      const res = run(path);
      expect(isPassThrough(res), path).toBe(true);
    }
  });

  it('the real pages are not redirected', () => {
    expect(rewriteTarget(run('/sign-up'))).toBe('/en/sign-up');
    expect(rewriteTarget(run('/account?auth=signin'))).toBe('/en/account');
    expect(rewriteTarget(run('/pricing'))).toBe('/en/pricing');
    expect(rewriteTarget(run('/tutorials'))).toBe('/en/tutorials');
    expect(rewriteTarget(run('/privacy-policy'))).toBe('/en/privacy-policy');
  });

  // MM231: the short tool addresses. Each one is not a page of its own, and each target is an
  // indexed primary tool page (never an alias, a noindex or a held page).
  describe('MM231: short tool addresses', () => {
    const TOOL_ROWS = ROWS.filter(([from]) => from.startsWith('/tools/'));

    it('reads the dedicated tool routes', () => {
      expect(STATIC_TOOL_ROUTES).toEqual(expect.arrayContaining(['content-studio', 'motion', 'aperture', 'recorder']));
    });

    it('covers /tools/extract-audio and stays small', () => {
      expect(LEGACY_PATH_REDIRECTS['/tools/extract-audio']).toBe('/tools/extract-audio-from-video');
      expect(TOOL_ROWS.length).toBeLessThanOrEqual(8);
    });

    it.each(TOOL_ROWS)('%s → %s: the source is no page, the target an indexed primary page', (from, to) => {
      const source = from.slice('/tools/'.length);
      const target = to.slice('/tools/'.length);
      expect(getToolBySlug(source), from).toBeUndefined();
      expect(STATIC_TOOL_ROUTES, from).not.toContain(source);
      const page = getToolBySlug(target);
      expect(page, to).toBeDefined();
      expect(page!.aliasOf, to).toBeUndefined();
      expect(isToolAliasSlug(target), to).toBe(false);
      expect((REVIEW_INDEXED_TOOL_SLUGS as readonly string[]).includes(target), to).toBe(true);
      expect(isLocaleIndexHeld(target), to).toBe(false);
    });

    it('one hop under every locale prefix, query and trailing slash kept', () => {
      for (const [from, to] of TOOL_ROWS) {
        for (const prefix of ['', '/en', ...publicLocalePrefixes.map((p) => `/${p}`)]) {
          for (const path of [`${prefix}${from}`, `${prefix}${from}/`]) {
            const res = run(`${path}?utm_source=grok&o=abc`);
            expect(res.status, path).toBe(308);
            const loc = location(res);
            expect(loc.pathname, path).toBe(prefix === '' || prefix === '/en' ? to : `${prefix}${to}`);
            expect(loc.searchParams.get('utm_source'), path).toBe('grok');
            expect(loc.searchParams.get('o'), path).toBe('abc');
          }
        }
      }
    });

    it('leaves the real pages, the alias pages and ambiguous guesses alone', () => {
      for (const path of ['/tools/extract-audio-from-video', '/tools/video-to-mp3', '/tools/remove-background-from-image', '/tools/video-trimmer']) {
        expect(rewriteTarget(run(path)), path).toBe(`/en${path}`);
      }
      for (const path of ['/tools/compress', '/tools/gif', '/tools/transcribe', '/tools/gif-maker', '/tools/extract-audio-x', '/tools/extract-audio/x']) {
        const res = run(path);
        expect(res.status, path).not.toBe(308);
        expect(rewriteTarget(res), path).toBe(`/en${path}`);
      }
    });
  });

  describe('on a translator deployment (MM56)', () => {
    afterEach(() => vi.unstubAllEnvs());
    const asGerman = () => {
      vi.stubEnv('NEXT_PUBLIC_DEPLOY_ROLE', 'translator');
      vi.stubEnv('NEXT_PUBLIC_TRANSLATOR_LOCALE', 'de-DE');
    };

    it('keeps its own locale, English-only targets included', () => {
      asGerman();
      for (const [from, to] of [
        ['/de/login', '/de/account'],
        ['/de/signup', '/de/sign-up'],
        ['/en/faq', '/en/pricing'],
        ['/en/signup', '/en/sign-up'],
      ]) {
        const res = run(from);
        expect(res.status, from).toBe(308);
        expect(location(res).pathname, from).toBe(to);
      }
    });

    it('sends an unprefixed guess to the unprefixed target; the next hop adds the locale', () => {
      asGerman();
      const res = run('/faq');
      expect(res.status).toBe(308);
      expect(location(res).pathname).toBe('/pricing');
      expect(location(res).hash).toBe('#faq');
    });
  });
});
