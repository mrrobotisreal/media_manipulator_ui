// MM175: our own numbers on a comparison page (`/alternatives/<slug>`), read live.
//
// A comparison page states our limits and prices next to another product's, so a
// literal would be a second source of truth that drifts the first time a TIER_* value is
// retuned. Content in content/alternatives.ts writes them as tokens instead, and this
// module fills them from the same GET /api/tiers body /pricing renders:
//
//   {anonymous.opsPerDay}        a tier's numeric limit (formatted by its field name)
//   {free.maxFileBytes}          bytes  -> "1 GB"
//   {anonymous.resultRetentionHours} hours -> "24 hours" / "7 days"
//   {anonymous.maxVideoSeconds}  seconds -> "5 minutes" / "2 hours" (MM187)
//   {price.premium.monthly}      a served USD price -> "$8"
//   {tool.inputFormats}          the tool page's own input list -> "JPG, PNG or WebP"
//
// A `LiveText` that cannot be filled completely (API unreachable at build, a tier or field
// missing, a daily allowance of zero) renders its `fallback` instead: a sentence with no
// number in it. Nothing here invents or defaults a value.

import type { TierLimits, TiersResponse } from '@/lib/auth/accountApi';
import { formatBytes } from '@/lib/auth/formatLimits';
import { formatPrice, planPrices } from '@/lib/billing/price';

/** Copy that carries at least one live token, with a number-free sentence to show instead. */
export interface LiveText {
  live: string;
  fallback: string;
}

/** A piece of page copy: plain text, or text with live tokens. */
export type Copy = string | LiveText;

export interface LiveContext {
  tiers: TiersResponse | null;
  /** The tool page's `supportedFormats.supportedInputFormats` (content/toolPages.ts). */
  inputFormats: readonly string[];
}

export const LIVE_TOKEN = /\{([a-zA-Z]+(?:\.[a-zA-Z]+)+)\}/g;

const TIER_NAMES = new Set(['anonymous', 'free', 'premium', 'pro']);

export function isLiveText(copy: Copy): copy is LiveText {
  return typeof copy === 'object' && copy !== null && 'live' in copy;
}

/** "24 hours", "1 hour", "7 days": a retention window in words, from hours. */
export function hoursInWords(hours: number): string | null {
  if (!Number.isFinite(hours) || hours <= 0) return null;
  if (hours < 48) return hours === 1 ? '1 hour' : `${hours} hours`;
  const days = Math.round(hours / 24);
  return `${days} days`;
}

/** "5 minutes", "20 minutes", "2 hours", "90 seconds": a length limit in words, from seconds. */
export function secondsInWords(seconds: number): string | null {
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  if (seconds % 3600 === 0) {
    const hours = seconds / 3600;
    return hours === 1 ? '1 hour' : `${hours} hours`;
  }
  if (seconds % 60 === 0) {
    const minutes = seconds / 60;
    return minutes === 1 ? '1 minute' : `${minutes} minutes`;
  }
  return `${seconds} seconds`;
}

/** "JPG, PNG or WebP" from ['jpg', 'jpeg', 'png', 'webp'] (jpeg folds into JPG). */
export function formatList(formats: readonly string[]): string | null {
  const names: string[] = [];
  for (const raw of formats) {
    const key = raw.toLowerCase() === 'jpeg' ? 'jpg' : raw.toLowerCase();
    const name = key === 'webp' ? 'WebP' : key.toUpperCase();
    if (!names.includes(name)) names.push(name);
  }
  if (names.length === 0) return null;
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}

function tierValue(tiers: TiersResponse | null, tier: string, field: string): string | null {
  if (!tiers || !TIER_NAMES.has(tier)) return null;
  const limits = tiers.tiers?.find((t) => t.tier === tier)?.limits as TierLimits | undefined;
  const value = limits?.[field as keyof TierLimits];
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (field.endsWith('Bytes')) return value > 0 ? formatBytes(value) : null;
  if (field.endsWith('Hours')) return hoursInWords(value);
  if (field.endsWith('Seconds')) return secondsInWords(value);
  if (field.endsWith('PerDay')) {
    if (value < 0) return 'unlimited';
    // An allowance of zero would turn "you can run N a day" into a false sentence.
    return value > 0 ? `${value}` : null;
  }
  return value >= 0 ? `${value}` : null;
}

/** The display value of one token (without braces), or null when it cannot be filled. */
export function resolveToken(token: string, ctx: LiveContext): string | null {
  const [head, ...rest] = token.split('.');
  if (head === 'tool') {
    return rest.length === 1 && rest[0] === 'inputFormats' ? formatList(ctx.inputFormats) : null;
  }
  if (head === 'price') {
    const [plan, interval] = rest;
    if ((plan !== 'premium' && plan !== 'pro') || (interval !== 'monthly' && interval !== 'yearly')) return null;
    const amount = planPrices(ctx.tiers, plan, 'usd')[interval];
    return typeof amount === 'number' && amount > 0 ? formatPrice(amount, 'usd') : null;
  }
  if (rest.length !== 1) return null;
  return tierValue(ctx.tiers, head, rest[0]);
}

/** Fill every token of `template`, or null when any one of them cannot be filled. */
export function fillTokens(template: string, ctx: LiveContext): string | null {
  let complete = true;
  const out = template.replace(LIVE_TOKEN, (_match, token: string) => {
    const value = resolveToken(token, ctx);
    if (value === null) complete = false;
    return value ?? '';
  });
  return complete ? out : null;
}

/** The text a reader sees for `copy`. */
export function resolveCopy(copy: Copy, ctx: LiveContext): string {
  if (!isLiveText(copy)) return copy;
  return fillTokens(copy.live, ctx) ?? copy.fallback;
}

/** Every string a piece of copy can render (both forms of a LiveText), for tests and audits. */
export function copyForms(copy: Copy): string[] {
  return isLiveText(copy) ? [copy.live, copy.fallback] : [copy];
}

/** The text with each token replaced by a neutral marker, for sentence comparisons. */
export function withoutTokens(text: string): string {
  return text.replace(LIVE_TOKEN, 'N');
}
