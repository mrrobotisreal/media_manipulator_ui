// MM194: the words of AI video restoration's feature card (home page, /tools) and of the limits
// line at the top of /tools/ai-video-restoration.
//
// Pure: the capabilities response in, strings out. No React, no network. The caller hands in
// the server `t` (`getServerT`) and the page locale. Every number is the API's
// (GET /api/video-restore/capabilities, `lib/loadRestoreCapabilities.ts`): the clip length, the
// source size and the number of models are never written here or in the copy, so a retuned
// RESTORE_* setting changes every surface on the next revalidation. When the response is
// unknown (API unreachable at build, an auth-gated deployment), the copy falls back to
// sentences with no number in them.
//
// The strings live in the server-only `interface/pages` shard under `restorationFeature`.

import type { RestoreCapabilities } from '@/lib/restoreTypes';

/** The subset of the server `t` this module calls. */
export type RestoreCopyTranslate = (key: string, options?: { values?: Record<string, string | number> }) => string;

const KEY = 'interface:restorationFeature';

/** A comparison needs two models; below that the copy names no count. */
const MIN_COMPARED_MODELS = 2;

/** Western digits everywhere, as the quota chip, the meters and the upload limits line print them. */
function numberFormat(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const withLatn = { ...options, numberingSystem: 'latn' } as Intl.NumberFormatOptions;
  try {
    return new Intl.NumberFormat(locale, withLatn);
  } catch {
    return new Intl.NumberFormat('en-US', withLatn);
  }
}

/** The models a visitor can pick right now (the API flags a missing script or a switched-off model). */
export function availableModelCount(caps: RestoreCapabilities): number {
  return caps.models.filter((model) => model.available).length;
}

/** "15 seconds", "1 minute", "12.5 seconds" in the page locale, units spelled out. Null when not positive. */
export function clipLengthInWords(seconds: number, locale: string): string | null {
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  const minutes = seconds / 60;
  const [unit, value] = Number.isInteger(minutes) ? ['minute', minutes] : ['second', seconds];
  return numberFormat(locale, { style: 'unit', unit, unitDisplay: 'long', maximumFractionDigits: 1 }).format(value);
}

/** A whole count in the page locale. */
function countInWords(value: number, locale: string): string {
  return numberFormat(locale, { maximumFractionDigits: 0 }).format(value);
}

/** A pixel dimension: no grouping, so 1920 never prints as "1,920". */
function pixels(value: number, locale: string): string {
  return numberFormat(locale, { maximumFractionDigits: 0, useGrouping: false }).format(value);
}

/**
 * i18next-style plural lookup for the server `t`, which has none: `<key>_<CLDR category>`,
 * then `<key>_other`. The server `t` returns the key itself for a missing key (after its own
 * fallback to en-US), which is how a form the locale does not ship is detected.
 */
function plural(t: RestoreCopyTranslate, key: string, count: number, locale: string, values: Record<string, string | number>): string {
  let category: Intl.LDMLPluralRule = 'other';
  try {
    category = new Intl.PluralRules(locale).select(count);
  } catch {
    // An unknown locale tag: `other` is every language's catch-all form.
  }
  const exact = `${key}_${category}`;
  const hit = t(exact, { values });
  return hit === exact ? t(`${key}_other`, { values }) : hit;
}

export interface RestorationCardCopy {
  /** "Compare 6 AI restoration models on your own clip" (the count is the server's). */
  title: string;
  badge: string;
  /** "Up to 15 seconds of any video, …" (the length is the server's). */
  body: string;
  cta: string;
  /** True when the title and the body both carry the server's numbers. */
  live: boolean;
}

/**
 * The feature card's words (MM194 decision 2). Null when the server says restoration is
 * switched off: the card then does not render, so the home page and /tools never headline a
 * tool nobody can run. The title carries the number of models and the body the clip length,
 * each with its own number-free fallback.
 */
export function restorationCardCopy(
  caps: RestoreCapabilities | null,
  t: RestoreCopyTranslate,
  locale: string,
): RestorationCardCopy | null {
  if (caps && !caps.enabled) return null;
  const models = caps ? availableModelCount(caps) : 0;
  const duration = caps ? clipLengthInWords(caps.maxClipSeconds, locale) : null;
  const liveTitle = models >= MIN_COMPARED_MODELS;
  return {
    title: liveTitle ? plural(t, `${KEY}.title`, models, locale, { count: countInWords(models, locale) }) : t(`${KEY}.titleFallback`),
    badge: t(`${KEY}.badge`),
    body: duration ? t(`${KEY}.body`, { values: { duration } }) : t(`${KEY}.bodyFallback`),
    cta: t(`${KEY}.cta`),
    live: liveTitle && duration !== null,
  };
}

/** One fact of the limits line; `kind` picks its icon. */
export interface RestorationLimitFact {
  kind: 'clip' | 'source' | 'models' | 'long' | 'aiJob' | 'fallback';
  text: string;
}

/**
 * The limits line's facts (MM194 decision 4), in order: clip length, source size, how many
 * models, the long-video mode (MM236, when a public plan has it), what a run costs. Unknown
 * capabilities give the one number-free fallback fact; null when restoration is off.
 *
 * The server reads the capabilities without a token, so `maxClipSeconds` is the signed-out
 * clip and `long.maxSeconds` the longest any public plan allows. The cost is one AI job per
 * started `aiJobSeconds` (MM236); an API without that field charged one job a run.
 */
export function restorationLimitsFacts(
  caps: RestoreCapabilities | null,
  t: RestoreCopyTranslate,
  locale: string,
): RestorationLimitFact[] | null {
  if (caps && !caps.enabled) return null;
  const k = `${KEY}.limits`;
  if (!caps) return [{ kind: 'fallback', text: t(`${k}.fallback`) }];
  const facts: RestorationLimitFact[] = [];
  const duration = clipLengthInWords(caps.maxClipSeconds, locale);
  if (duration) facts.push({ kind: 'clip', text: t(`${k}.clip`, { values: { duration } }) });
  if (caps.maxSourceWidth > 0 && caps.maxSourceHeight > 0) {
    const values = { width: pixels(caps.maxSourceWidth, locale), height: pixels(caps.maxSourceHeight, locale) };
    facts.push({ kind: 'source', text: t(`${k}.source`, { values }) });
  }
  const models = availableModelCount(caps);
  if (models >= MIN_COMPARED_MODELS) {
    facts.push({ kind: 'models', text: plural(t, `${k}.models`, models, locale, { count: countInWords(models, locale) }) });
  }
  const longDuration = caps.long?.offered ? clipLengthInWords(caps.long.maxSeconds, locale) : null;
  if (longDuration) facts.push({ kind: 'long', text: t(`${k}.long`, { values: { duration: longDuration } }) });
  const unit = caps.aiJobSeconds ? clipLengthInWords(caps.aiJobSeconds, locale) : null;
  facts.push({ kind: 'aiJob', text: unit ? t(`${k}.aiJobPer`, { values: { unit } }) : t(`${k}.aiJob`) });
  return facts;
}
