// MM178: the words of the one-line "upload limits" note under every upload box.
//
// Pure: plan limits in, strings out. No React, no network, no i18next runtime. The caller
// hands in its own `t` (the client's i18next `t`, or the server shell's `getServerT`) and the
// page locale, so the live line and the server-rendered shell build the same text.
//
// Every number comes from the server (`useAuth().limits`, i.e. GET /api/account or
// /api/tiers). None is written here: the sizer placeholders below are layout stand-ins of a
// fixed width ("8"s), never a plan value, and they are never visible.

// Types only: this module is also imported by the server-rendered tool shell.
import type { Tier, TierLimits, UsageMetric } from './accountApi';

/** Which length cap the line states. The API caps video AND audio with `maxVideoSeconds`. */
export type UploadLengthKind = 'video' | 'audio' | 'media' | null;

/**
 * The daily allowance the box spends (`quotaMetricForTask`), or null when it spends none
 * (metadata inspect). Only everyday and AI jobs are printed; an upload box never spends exports.
 */
export type UploadDailyMetric = UsageMetric | null;

/** `t(key, values)`: an adapter over the client's i18next `t` or the server's `getServerT`. */
export type UploadLimitsTranslate = (key: string, values?: Record<string, string | number>) => string;

export type UploadLimitsState = 'pending' | 'guest' | 'account';

export interface UploadLimitsCopyInput {
  /** The visitor's limits; null while unknown or after the request failed. */
  limits: TierLimits | null;
  tier: Tier;
  /** False while auth resolves: the pending sentence shows even if stale limits exist. */
  ready: boolean;
  length: UploadLengthKind;
  metric: UploadDailyMetric;
  /**
   * False where the upload is deleted as soon as it has been read (the metadata inspector):
   * the line then states no retention at all, and nothing while the limits are unknown.
   */
  keepsFiles?: boolean;
  locale: string;
  t: UploadLimitsTranslate;
}

export interface UploadLimitsCopy {
  state: UploadLimitsState;
  text: string;
  /**
   * MM193: the part of `text` that says how long files are kept (the guest window, "kept for
   * the time you chose", or the whole pending sentence), which the line links to How it works'
   * "What happens to your file". Null where no retention is stated (metadata inspector).
   */
  retention: string | null;
}

/**
 * The keys this module reads, all in the `interface` namespace. The size, video length and
 * daily phrases reuse the plan list's own (MM177) words, already in every locale; the rest
 * are the line's own (`uploadLimits.*`).
 */
export const UPLOAD_LIMITS_KEYS = {
  /** Shown alone while the limits are unknown: the site's one retention sentence. */
  pending: 'interface:common.retentionPromiseShort',
  /** {{size}} */
  size: 'interface:upgradeSurfaces.fileLimit',
  /** {{duration}} */
  videoLength: 'interface:authModal.plans.maxVideoLength',
  audioLength: 'interface:uploadLimits.audioLength',
  mediaLength: 'interface:uploadLimits.mediaLength',
  /** {{value}} */
  ops: 'interface:planSummary.ops',
  aiOps: 'interface:planSummary.aiOps',
  /** {{period}} */
  guestDeleted: 'interface:uploadLimits.guestDeleted',
  noAccount: 'interface:uploadLimits.noAccount',
  accountKept: 'interface:uploadLimits.accountKept',
  moreFree: 'interface:upgradeSurfaces.fileLimitMoreFree',
  morePremium: 'interface:upgradeSurfaces.fileLimitMorePremium',
} as const;

/** Between the facts. The upsell link joins with the same mark. */
export const UPLOAD_LIMITS_SEPARATOR = ' · ';

const MB = 1024 ** 2;
const GB = 1024 ** 3;

function unitFormat(locale: string, unit: string, value: number, display: 'short' | 'long'): string {
  // Western digits everywhere: the quota chip, the meters and the pricing table all print them,
  // so an Arabic page would otherwise mix two digit systems in one panel.
  const options: Intl.NumberFormatOptions = {
    style: 'unit',
    unit,
    unitDisplay: display,
    maximumFractionDigits: 1,
    numberingSystem: 'latn',
  } as Intl.NumberFormatOptions;
  try {
    return new Intl.NumberFormat(locale, options).format(value);
  } catch {
    return new Intl.NumberFormat('en-US', options).format(value);
  }
}

function countFormat(locale: string, value: number): string {
  const options = { maximumFractionDigits: 0, numberingSystem: 'latn' } as Intl.NumberFormatOptions;
  try {
    return new Intl.NumberFormat(locale, options).format(value);
  } catch {
    return new Intl.NumberFormat('en-US', options).format(value);
  }
}

/** An upload cap in the page locale: binary units, as the API sets them. Null when not positive. */
export function formatUploadSize(bytes: number, locale: string): string | null {
  if (!Number.isFinite(bytes) || bytes <= 0) return null;
  if (bytes >= GB) return unitFormat(locale, 'gigabyte', bytes / GB, 'short');
  return unitFormat(locale, 'megabyte', Math.max(1, Math.round(bytes / MB)), 'short');
}

/** A length cap in the page locale, short units (minutes, hours). Null when not positive (no cap). */
export function formatUploadLength(seconds: number, locale: string): string | null {
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  if (seconds >= 3600 && seconds % 3600 === 0) return unitFormat(locale, 'hour', seconds / 3600, 'short');
  if (seconds >= 60) return unitFormat(locale, 'minute', Math.round(seconds / 60), 'short');
  return unitFormat(locale, 'second', seconds, 'short');
}

/** A retention window in the page locale, units spelled out (hours, or days from two days up). */
export function formatRetentionPeriod(hours: number, locale: string): string | null {
  if (!Number.isFinite(hours) || hours <= 0) return null;
  if (hours >= 48 && hours % 24 === 0) return unitFormat(locale, 'day', hours / 24, 'long');
  return unitFormat(locale, 'hour', hours, 'long');
}

/** The length kind an `accept` list implies (`video/*` -> video, `audio/*` -> audio, both -> media). */
export function lengthKindForAccept(accept: string | undefined): UploadLengthKind {
  const list = (accept ?? '').toLowerCase();
  const video = list.includes('video');
  const audio = list.includes('audio');
  if (video && audio) return 'media';
  if (video) return 'video';
  if (audio) return 'audio';
  return null;
}

const LENGTH_KEY: Record<Exclude<UploadLengthKind, null>, string> = {
  video: UPLOAD_LIMITS_KEYS.videoLength,
  audio: UPLOAD_LIMITS_KEYS.audioLength,
  media: UPLOAD_LIMITS_KEYS.mediaLength,
};

const DAILY_KEY: Partial<Record<UsageMetric, string>> = {
  ops: UPLOAD_LIMITS_KEYS.ops,
  ai_ops: UPLOAD_LIMITS_KEYS.aiOps,
};

interface Facts {
  size: string | null;
  length: string | null;
  daily: string | null;
  guestRetention: string | null;
}

function buildText(
  facts: Facts,
  guest: boolean,
  length: UploadLengthKind,
  metric: UploadDailyMetric,
  keepsFiles: boolean,
  t: UploadLimitsTranslate,
): string {
  const parts: string[] = [];
  if (facts.size) parts.push(t(UPLOAD_LIMITS_KEYS.size, { size: facts.size }));
  if (length && facts.length) parts.push(t(LENGTH_KEY[length], { duration: facts.length }));
  const dailyKey = metric ? DAILY_KEY[metric] : undefined;
  if (dailyKey && facts.daily) parts.push(t(dailyKey, { value: facts.daily }));
  if (guest) {
    if (keepsFiles && facts.guestRetention) {
      parts.push(t(UPLOAD_LIMITS_KEYS.guestDeleted, { period: facts.guestRetention }));
    }
    parts.push(t(UPLOAD_LIMITS_KEYS.noAccount));
  } else if (keepsFiles) {
    // Signed in, retention is the user's own choice (MM26), not a plan limit: the plan's
    // resultRetentionHours is only the server default and is never printed as a promise.
    parts.push(t(UPLOAD_LIMITS_KEYS.accountKept));
  }
  return parts.join(UPLOAD_LIMITS_SEPARATOR);
}

/** The line while the limits are unknown: the retention sentence, or nothing where no file is kept. */
export function uploadLimitsPending(t: UploadLimitsTranslate, keepsFiles = true): string {
  return keepsFiles ? t(UPLOAD_LIMITS_KEYS.pending) : '';
}

/**
 * The visible line. Pending (auth resolving, or limits unknown / failed): the retention
 * sentence alone, no number. Guest: size, length (video/audio only), daily allowance,
 * "deleted after <guest window>", "no account needed". Signed in: the same from their plan,
 * with "kept for the time you chose in Account" in place of the guest window.
 */
export function uploadLimitsCopy(input: UploadLimitsCopyInput): UploadLimitsCopy {
  const { limits, tier, ready, length, metric, locale, t, keepsFiles = true } = input;
  if (!ready || !limits) {
    const text = uploadLimitsPending(t, keepsFiles);
    return { state: 'pending', text, retention: text || null };
  }
  const guest = tier === 'anonymous';
  const dailyValue = metric === 'ai_ops' ? limits.aiOpsPerDay : metric === 'ops' ? limits.opsPerDay : 0;
  const facts: Facts = {
    size: formatUploadSize(limits.maxFileBytes, locale),
    length: formatUploadLength(limits.maxVideoSeconds, locale),
    // Unlimited (operator, the server's negative sentinel) and zero allowances print nothing:
    // neither is a number to promise.
    daily: metric && dailyValue > 0 ? countFormat(locale, dailyValue) : null,
    // The guest window is the anonymous tier's resultRetentionHours (internal/tiers; by default
    // the same window as internal/retention.GuestHours).
    guestRetention: guest ? formatRetentionPeriod(limits.resultRetentionHours, locale) : null,
  };
  const retention = !keepsFiles
    ? null
    : guest
      ? facts.guestRetention
        ? t(UPLOAD_LIMITS_KEYS.guestDeleted, { period: facts.guestRetention })
        : null
      : t(UPLOAD_LIMITS_KEYS.accountKept);
  return { state: guest ? 'guest' : 'account', text: buildText(facts, guest, length, metric, keepsFiles, t), retention };
}

/** MM193: where the retention fact links to (How it works, "What happens to your file"). */
export const YOUR_FILES_PATH = '/how-it-works#your-files';

/**
 * Splits the line at its retention fact so the fact alone can be a link. Null when the line
 * states no retention or the fact is not in it.
 */
export function splitAtRetention(copy: Pick<UploadLimitsCopy, 'text' | 'retention'>): { before: string; fact: string; after: string } | null {
  if (!copy.retention) return null;
  const at = copy.text.indexOf(copy.retention);
  if (at < 0) return null;
  return { before: copy.text.slice(0, at), fact: copy.retention, after: copy.text.slice(at + copy.retention.length) };
}

/**
 * Invisible stand-ins that hold the line's height (MM178 decision 5). Each is the longest
 * text that state can show, with fixed-width placeholder numbers and the upsell link, so the
 * stacked line never grows when the limits arrive. Built with the same `t` and locale as the
 * visible line, by the live panel and by the server shell alike.
 */
export function uploadLimitsSizers(args: {
  length: UploadLengthKind;
  metric: UploadDailyMetric;
  keepsFiles?: boolean;
  locale: string;
  t: UploadLimitsTranslate;
}): { guest: string; account: string } {
  const { length, metric, locale, t, keepsFiles = true } = args;
  const wide = 8888;
  const facts: Facts = {
    size: unitFormat(locale, 'megabyte', wide, 'short'),
    length: unitFormat(locale, 'minute', wide, 'short'),
    daily: countFormat(locale, wide),
    guestRetention: unitFormat(locale, 'hour', wide, 'long'),
  };
  const guest =
    buildText(facts, true, length, metric, keepsFiles, t) + UPLOAD_LIMITS_SEPARATOR + t(UPLOAD_LIMITS_KEYS.moreFree);
  const account =
    buildText({ ...facts, guestRetention: null }, false, length, metric, keepsFiles, t) +
    UPLOAD_LIMITS_SEPARATOR +
    t(UPLOAD_LIMITS_KEYS.morePremium);
  return { guest, account };
}
