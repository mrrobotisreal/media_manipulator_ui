/**
 * MM217 decision 6: English left in a locale shard. `localeParity.test.ts` compares keys, not
 * values, so an untranslated English copy passes it; Darkroom and the result card sat in English
 * in six locales that way. This fails when a non-English locale ships a value that is
 * byte-identical to en-US and still reads as English: at least two words of three or more Latin
 * letters once `{{placeholders}}` are removed (the audit in MM217's prompt).
 *
 * Deliberate English (brand, format and model names, English-only surfaces) is listed in
 * `englishLeftovers.allow.ts`. Each entry there must still match something, so the list cannot
 * quietly outlive the strings it excuses.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { ENGLISH_LEFTOVER_ALLOW } from './englishLeftovers.allow';
import { locales } from './locales';

const LOCALES_DIR = join(__dirname, 'locales');
const EN_DIR = join(LOCALES_DIR, 'en-us');

/** English-only shard by documented exception (see localeParity.test.ts). */
const ENGLISH_ONLY_SHARDS = new Set(['interface/metadata.json']);

const ENGLISHISH = /[A-Za-z]{3,}[^{}]*\s[^{}]*[A-Za-z]{3,}/;

function shardFiles(dir: string, sub = ''): string[] {
  return readdirSync(join(dir, sub)).flatMap((entry) => {
    const rel = sub ? `${sub}/${entry}` : entry;
    if (statSync(join(dir, rel)).isDirectory()) return shardFiles(dir, rel);
    return entry.endsWith('.json') ? [rel] : [];
  });
}

function flatten(value: unknown, path: string[] = [], out = new Map<string, unknown>()): Map<string, unknown> {
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) flatten(v, [...path, k], out);
  } else {
    out.set(path.join('.'), value);
  }
  return out;
}

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));

interface Leftover {
  locale: string;
  shard: string;
  key: string;
  value: string;
}

function leftovers(): Leftover[] {
  const found: Leftover[] = [];
  const enShards = shardFiles(EN_DIR).filter((s) => !ENGLISH_ONLY_SHARDS.has(s));
  for (const { code } of locales) {
    if (code === 'en-US') continue;
    const dir = join(LOCALES_DIR, code.toLowerCase());
    for (const shard of enShards) {
      const en = flatten(readJson(join(EN_DIR, shard)));
      const loc = flatten(readJson(join(dir, shard)));
      for (const [key, value] of en) {
        if (typeof value !== 'string' || loc.get(key) !== value) continue;
        if (!ENGLISHISH.test(value.replace(/\{\{[^}]+\}\}/g, ''))) continue;
        found.push({ locale: code, shard, key, value });
      }
    }
  }
  return found;
}

const allows = (l: Leftover) =>
  ENGLISH_LEFTOVER_ALLOW.filter((a) => a.key.test(l.key) && (!a.locales || a.locales.includes(l.locale)));

describe('English left in locale shards (MM217)', () => {
  const all = leftovers();

  it('every non-English locale translates every English sentence it ships', () => {
    const gaps = all.filter((l) => allows(l).length === 0).map((l) => `${l.locale} ${l.shard} ${l.key}: ${JSON.stringify(l.value)}`);
    expect(gaps).toEqual([]);
  });

  it('every allow-list entry still excuses at least one value', () => {
    const stale = ENGLISH_LEFTOVER_ALLOW.filter((a) => !all.some((l) => allows(l).includes(a))).map((a) => `${a.key} (${a.why})`);
    expect(stale).toEqual([]);
  });

  it('flags a byte-identical English sentence and ignores single words and placeholders', () => {
    expect(ENGLISHISH.test('Media offline')).toBe(true);
    expect(ENGLISHISH.test('LUT')).toBe(false);
    expect(ENGLISHISH.test('{{seconds}} s'.replace(/\{\{[^}]+\}\}/g, ''))).toBe(false);
  });
});
