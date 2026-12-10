#!/usr/bin/env node
/**
 * MM174 (growth spec §6.4): tell IndexNow (Bing, Yandex and the other member
 * engines; not Google) which addresses changed in a deploy.
 *
 *   node scripts/indexnow.mjs --old <file-or-url> [--new <file-or-url>] [--dry-run]
 *
 * `--old` is the sitemap as it was before the deploy (a saved file or an
 * address); `--new` the sitemap now (default: production's). Submits addresses
 * that appeared, addresses whose <lastmod> changed, and addresses that are gone
 * (the protocol asks for deleted and redirected pages too). Unchanged addresses
 * are never sent, and there is no "submit everything" option: the protocol
 * says to send only what changed.
 *
 * The routine, around a deploy (owner steps; the key and the deploy are his):
 *   curl -s https://www.media-manipulator.com/sitemap.xml -o /tmp/sitemap-before.xml
 *   # push; wait for the deploy to finish
 *   INDEXNOW_KEY=... node scripts/indexnow.mjs --old /tmp/sitemap-before.xml --dry-run
 *   INDEXNOW_KEY=... node scripts/indexnow.mjs --old /tmp/sitemap-before.xml
 *
 * The key is read from INDEXNOW_KEY only and is never printed, not even in an
 * error, and neither is the key file's address (it contains the key). Without
 * it the script submits nothing and exits 0; `--dry-run` still prints the lists,
 * since it sends nothing either way.
 * Plain Node 18+, global fetch, no dependency.
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_NEW_SITEMAP,
  ENDPOINT,
  SITE_HOST,
  SITE_ORIGIN,
  buildPayloads,
  describeStatus,
  diffSitemaps,
  partitionByHost,
  readKey,
} from './lib/indexnow.mjs';

const USAGE = 'usage: node scripts/indexnow.mjs --old <file-or-url> [--new <file-or-url>] [--dry-run]';

/** @param {string[]} argv */
export function parseArgs(argv) {
  const args = { old: null, new: DEFAULT_NEW_SITEMAP, dryRun: false, error: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') args.dryRun = true;
    else if (a === '--old' || a === '--new') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) return { ...args, error: `${a} needs a file or an address` };
      args[a.slice(2)] = v;
    } else return { ...args, error: `unknown argument: ${a}` };
  }
  if (!args.old) return { ...args, error: '--old is required' };
  return args;
}

/**
 * A sitemap's text from a file path or an http(s) address.
 * @param {string} source
 * @param {typeof fetch} fetchImpl
 */
async function readSitemap(source, fetchImpl) {
  if (/^https?:\/\//.test(source)) {
    const res = await fetchImpl(source, { redirect: 'follow' });
    if (!res.ok) throw new Error(`could not read ${source}: HTTP ${res.status}`);
    return res.text();
  }
  return readFile(source, 'utf8');
}

/**
 * @param {{
 *   argv?: string[],
 *   env?: Record<string, string | undefined>,
 *   fetchImpl?: typeof fetch,
 *   out?: (s: string) => void,
 *   err?: (s: string) => void,
 * }} [opts]
 * @returns {Promise<number>} the exit code
 */
export async function run({ argv = process.argv.slice(2), env = process.env, fetchImpl = globalThis.fetch, out = console.log, err = console.error } = {}) {
  const args = parseArgs(argv);
  if (args.error) {
    err(`${args.error}\n${USAGE}`);
    return 2;
  }

  // No key: nothing to submit, and not an error (a fork, a preview, a machine
  // without it). A dry run sends nothing, so it still reads and prints the lists.
  const { key, reason } = readKey(env);
  if (reason === 'invalid') err('INDEXNOW_KEY does not match ^[A-Za-z0-9-]{8,128}$; treated as unset.');
  if (!key && !args.dryRun) {
    out('INDEXNOW_KEY is not set; nothing submitted.');
    return 0;
  }

  let oldXml;
  let newXml;
  try {
    [oldXml, newXml] = await Promise.all([readSitemap(args.old, fetchImpl), readSitemap(args.new, fetchImpl)]);
  } catch (e) {
    err(String(e && e.message ? e.message : e));
    return 1;
  }

  const diff = diffSitemaps(oldXml, newXml);
  const lists = /** @type {const} */ ([
    ['added', diff.added],
    ['changed', diff.changed],
    ['removed', diff.removed],
  ]);
  const kept = { added: [], changed: [], removed: [] };
  for (const [name, urls] of lists) {
    const { kept: k, dropped } = partitionByHost(urls);
    kept[name] = k;
    for (const u of dropped) err(`warning: not on ${SITE_HOST}, dropped (${name}): ${u}`);
  }
  const urlList = [...kept.added, ...kept.changed, ...kept.removed];

  out(`sitemaps: old ${args.old}, new ${args.new}`);
  for (const [name] of lists) {
    out(`${name}: ${kept[name].length}`);
    for (const u of kept[name]) out(`  ${u}`);
  }

  if (args.dryRun) {
    out(`dry run: ${urlList.length} address(es) would be submitted; nothing sent.`);
    if (!key) out('INDEXNOW_KEY is not set; nothing submitted.');
    return 0;
  }
  if (urlList.length === 0) {
    out('no changes');
    return 0;
  }

  // The protocol validates the key against the file at the root; check it is live
  // before sending, so a missing deploy step fails here, not as a 403.
  let live = false;
  try {
    const res = await fetchImpl(`${SITE_ORIGIN}/${key}.txt`, { redirect: 'follow', cache: 'no-store' });
    live = res.status === 200 && (await res.text()).trim() === key;
  } catch {
    live = false;
  }
  if (!live) {
    err('key file is not live; deploy first');
    return 1;
  }

  let failed = false;
  const payloads = buildPayloads(key, urlList);
  for (const [i, body] of payloads.entries()) {
    let res;
    try {
      res = await fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(body),
      });
    } catch (e) {
      err(`request ${i + 1}/${payloads.length} failed: ${e && e.name ? e.name : 'network error'}`);
      failed = true;
      break;
    }
    const verdict = describeStatus(res.status, res.headers.get('retry-after'));
    (verdict.ok ? out : err)(`request ${i + 1}/${payloads.length} (${body.urlList.length} address(es)): ${verdict.message}`);
    if (!verdict.ok) {
      failed = true;
      break;
    }
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  run().then((code) => process.exit(code));
}
