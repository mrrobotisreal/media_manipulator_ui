#!/usr/bin/env node
/**
 * MM174 (growth spec §6.3): publish the IndexNow key file.
 *
 * Runs as `prebuild` (npm runs it before `npm run build`). When `INDEXNOW_KEY`
 * is set and valid, writes `public/<key>.txt` whose content is the key, the
 * protocol's recommended form; a file at the site root covers every address on
 * the host. `proxy.ts` skips any path with a dot, so it is served as a static
 * file with no locale rewrite.
 *
 * Does nothing (one line, exit 0) when the variable is absent or invalid, or on
 * a translator deployment. A build never fails because of this step.
 *
 * Never committed: `.gitignore` ignores every `public/*.txt` except ads.txt and
 * humans.txt. Never printed: no message names the value or the file name.
 *
 * Set `INDEXNOW_KEY` in the Vercel project's Production environment only.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isTranslatorDeploy, readKey } from './lib/indexnow.mjs';

// npm runs `prebuild` from the repo root, as it does `audit:ads` (scripts/audit-adsense.mjs).
const ROOT = process.cwd();

/**
 * @param {{ env?: Record<string, string | undefined>, publicDir?: string, log?: (s: string) => void }} [opts]
 * @returns {{ written: boolean, message: string }}
 */
export function writeIndexNowKey({ env = process.env, publicDir = join(ROOT, 'public'), log = console.log } = {}) {
  const done = (written, message) => {
    log(`indexnow: ${message}`);
    return { written, message };
  };

  if (isTranslatorDeploy(env)) return done(false, 'translator deployment; no key file written.');
  const { key, reason } = readKey(env);
  if (!key) {
    return done(
      false,
      reason === 'invalid'
        ? 'INDEXNOW_KEY does not match ^[A-Za-z0-9-]{8,128}$; treated as unset, no key file written.'
        : 'INDEXNOW_KEY is not set; no key file written.',
    );
  }
  try {
    mkdirSync(publicDir, { recursive: true });
    writeFileSync(join(publicDir, `${key}.txt`), key, 'utf8');
  } catch (e) {
    // Never fail the build over this step, and never print the path (it holds the key).
    return done(false, `could not write the key file (${e && e.code ? e.code : 'error'}); build continues.`);
  }
  return done(true, 'key file written to public/ (name and content not printed).');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeIndexNowKey();
}
