/**
 * MM174 (growth spec §6): the IndexNow rules shared by
 * `scripts/write-indexnow-key.mjs` (the `prebuild` step that publishes the key
 * file) and `scripts/indexnow.mjs` (the owner's post-deploy submission).
 * Plain Node, no dependency, no TypeScript import.
 *
 * THE KEY IS A SECRET IN EVERYTHING BUT NAME. It is read from `INDEXNOW_KEY`
 * only, and nothing here or in either script ever prints, logs or commits it:
 * messages name the variable, never its value. The key file's address contains
 * the key, so that is never printed either.
 */

/** The protocol's key format: 8 to 128 of `a-z`, `A-Z`, `0-9` and `-`. */
export const KEY_RE = /^[A-Za-z0-9-]{8,128}$/;

/** The one host the key covers. A translator subdomain would need its own key. */
export const SITE_HOST = 'www.media-manipulator.com';
export const SITE_ORIGIN = `https://${SITE_HOST}`;
export const DEFAULT_NEW_SITEMAP = `${SITE_ORIGIN}/sitemap.xml`;
export const ENDPOINT = 'https://api.indexnow.org/indexnow';
/** The protocol's limit per POST. */
export const MAX_URLS_PER_POST = 10_000;

/**
 * The key from `env`, or null when it is absent or does not match the
 * protocol's format. An invalid value is treated exactly as an absent one.
 * @param {Record<string, string | undefined>} env
 * @returns {{ key: string | null, reason: 'unset' | 'invalid' | null }}
 */
export function readKey(env) {
  const raw = env.INDEXNOW_KEY;
  if (raw == null || raw.trim() === '') return { key: null, reason: 'unset' };
  const key = raw.trim();
  if (!KEY_RE.test(key)) return { key: null, reason: 'invalid' };
  return { key, reason: null };
}

/**
 * True on a translator deployment. Repeats the condition of `isTranslatorEnv`
 * (`lib/translator/mode.ts`), which a plain Node script cannot import.
 * @param {Record<string, string | undefined>} env
 */
export function isTranslatorDeploy(env) {
  return env.NEXT_PUBLIC_DEPLOY_ROLE === 'translator';
}

const decode = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();

/**
 * Every `<url>` of a sitemap: its `<loc>` and its `<lastmod>` (null when
 * absent). `xhtml:link` alternates are not addresses of their own here; every
 * indexable translation has its own `<url>` since MM174.
 * @param {string} xml
 * @returns {Map<string, string | null>} loc → lastmod
 */
export function parseSitemap(xml) {
  const out = new Map();
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = /<loc>([\s\S]*?)<\/loc>/.exec(m[1])?.[1];
    if (!loc) continue;
    const lastmod = /<lastmod>([\s\S]*?)<\/lastmod>/.exec(m[1])?.[1];
    out.set(decode(loc), lastmod ? decode(lastmod) : null);
  }
  return out;
}

/**
 * What changed between two sitemaps, as the protocol asks: addresses that
 * appeared (added), addresses in both whose `<lastmod>` differs (changed), and
 * addresses that are gone (removed: deleted or redirected pages are submitted
 * too). An unchanged address is in none of the lists. Each list is sorted.
 * @param {string} oldXml
 * @param {string} newXml
 * @returns {{ added: string[], changed: string[], removed: string[] }}
 */
export function diffSitemaps(oldXml, newXml) {
  const before = parseSitemap(oldXml);
  const after = parseSitemap(newXml);
  const added = [];
  const changed = [];
  const removed = [];
  for (const [loc, lastmod] of after) {
    if (!before.has(loc)) added.push(loc);
    else if (before.get(loc) !== lastmod) changed.push(loc);
  }
  for (const loc of before.keys()) if (!after.has(loc)) removed.push(loc);
  return { added: added.sort(), changed: changed.sort(), removed: removed.sort() };
}

/**
 * Split addresses into the ones on {@link SITE_HOST} and the rest (dropped with
 * a warning: the key covers one host only).
 * @param {string[]} urls
 * @returns {{ kept: string[], dropped: string[] }}
 */
export function partitionByHost(urls) {
  const kept = [];
  const dropped = [];
  for (const u of urls) {
    let host = '';
    try {
      host = new URL(u).host;
    } catch {
      // not a URL: dropped below
    }
    (host === SITE_HOST ? kept : dropped).push(u);
  }
  return { kept, dropped };
}

/**
 * The request bodies for `urls`, at most {@link MAX_URLS_PER_POST} each.
 * `keyLocation` is omitted: the key file is at the root.
 * @param {string} key
 * @param {string[]} urls
 */
export function buildPayloads(key, urls, size = MAX_URLS_PER_POST) {
  const out = [];
  for (let i = 0; i < urls.length; i += size) out.push({ host: SITE_HOST, key, urlList: urls.slice(i, i + size) });
  return out;
}

/**
 * The meaning of an IndexNow response status (spec §6.4). `ok` is true for 200
 * and 202 only.
 * @param {number} status
 * @param {string | null} [retryAfter]
 */
export function describeStatus(status, retryAfter = null) {
  switch (status) {
    case 200:
      return { ok: true, message: '200 OK: received (not a promise to index).' };
    case 202:
      return { ok: true, message: '202 Accepted: received; the key is still being validated (normal on the first request).' };
    case 400:
      return { ok: false, message: '400 Bad request: invalid format.' };
    case 403:
      return { ok: false, message: '403 Forbidden: the key is not valid, or the key file was not found or does not contain the key.' };
    case 422:
      return { ok: false, message: '422 Unprocessable: an address is not on this host, or the key does not match.' };
    case 429:
      return {
        ok: false,
        message: `429 Too many requests${retryAfter ? `: retry after ${retryAfter}` : ''}. Not retried; run again later.`,
      };
    default:
      return { ok: false, message: `${status}: unexpected response.` };
  }
}
