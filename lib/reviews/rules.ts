/**
 * The pure rules of MM151's review collection (design REVIEWS.md §3-§4, §7). No React, no
 * network: every branch is unit-tested in rules.test.ts. The server stays the source of truth
 * for who is asked (GET /api/reviews/me `prompt.eligible`); these rules only decide where the
 * strip may render, validate a draft before the PUT, and shape the analytics payloads.
 */

import { stripLocalePrefix } from '@/i18n/locales';
import type { PropsFor } from '@/lib/analytics/events';
import type { ResultSurface } from '@/lib/analytics/events';
import type { Review, ReviewDisplayMode, ReviewPut, ReviewSurface, ReviewsMe } from './api';
import { ReviewApiError } from './api';

/** The handler's limits (internal/reviews/text.go). */
export const REVIEW_BODY_MIN = 20;
export const REVIEW_BODY_MAX = 500;
export const REVIEW_ROLE_MAX = 40;

// ---------------------------------------------------------------------------
// Where the strip may render (design §3.2)
// ---------------------------------------------------------------------------

/** Routes that never ask: the CreaTV embed, the Double Raven portal, the lab. */
const NEVER_ASK_PREFIXES = ['/embed', '/dr', '/lab'];

export interface StripPlacement {
  /** The browser path (locale prefix allowed). */
  pathname: string;
  /** ResultPanel's `readOnly` (the public /r/[token] page). */
  readOnly?: boolean;
  /** ResultPanel's analytics surface; `history` and `shared` reopen stored results. */
  resultSurface?: ResultSurface;
  /** Translator deployments hide every irreversible write (design §2.15 of TRANSLATOR). */
  translator?: boolean;
}

/** Whether a strip may exist here at all, before eligibility is known. */
export function stripAllowed(p: StripPlacement): boolean {
  if (p.readOnly || p.translator) return false;
  if (p.resultSurface === 'history' || p.resultSurface === 'shared') return false;
  const path = stripLocalePrefix(p.pathname || '/');
  return !NEVER_ASK_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix + '/'));
}

/** The server said ask, and there is nothing answered yet. A missing body (404) never asks. */
export function isPromptEligible(me: ReviewsMe | null | undefined): boolean {
  return !!me && me.prompt.eligible && me.review === null;
}

// ---------------------------------------------------------------------------
// The draft (design §4.2)
// ---------------------------------------------------------------------------

/** Whitespace-collapsed, trimmed: what the server's NormalizeText leaves of plain text. */
export function normalizeReviewText(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/** Characters (code points) the server will count. */
export function reviewTextLength(s: string): number {
  return Array.from(normalizeReviewText(s)).length;
}

export type DraftError = 'tooShort' | 'tooLong' | 'roleTooLong' | 'noRating';

/** Null when the draft can be posted. Empty text is a star-only answer, not an error. */
export function validateDraft(d: { rating: number | null; text: string; role: string }): DraftError | null {
  if (!d.rating || d.rating < 1 || d.rating > 5) return 'noRating';
  const n = reviewTextLength(d.text);
  if (n > 0 && n < REVIEW_BODY_MIN) return 'tooShort';
  if (n > REVIEW_BODY_MAX) return 'tooLong';
  if (Array.from(normalizeReviewText(d.role)).length > REVIEW_ROLE_MAX) return 'roleTooLong';
  return null;
}

/** Whether this draft saves as private feedback (no consent, or nothing written). */
export function isPrivateDraft(d: { text: string; consent: boolean }): boolean {
  return !d.consent || reviewTextLength(d.text) === 0;
}

/**
 * The names the display choice previews, rendered like the API's DisplayName ("Mitch W.",
 * "Mitch"). A one-word name has no initial form; no name at all leaves only Anonymous.
 */
export function displayNameOptions(fullName: string | null | undefined): Partial<Record<Exclude<ReviewDisplayMode, 'anonymous'>, string>> {
  const parts = normalizeReviewText(fullName ?? '').split(' ').filter(Boolean);
  if (parts.length === 0) return {};
  const first = Array.from(parts[0]).slice(0, 60).join('');
  if (parts.length === 1) return { first_name: first };
  const last = Array.from(parts[parts.length - 1])[0]?.toUpperCase() ?? '';
  return { name_initial: `${first} ${last}.`, first_name: first };
}

/** The default attribution: the initial form when there is a name, else Anonymous. */
export function defaultDisplayMode(fullName: string | null | undefined): ReviewDisplayMode {
  const o = displayNameOptions(fullName);
  return o.name_initial ? 'name_initial' : o.first_name ? 'first_name' : 'anonymous';
}

export interface ReviewDraft {
  rating: number | null;
  text: string;
  /** Whether the tool chip is still attached (false = a site-wide review). */
  toolAttached: boolean;
  displayMode: ReviewDisplayMode;
  role: string;
  consent: boolean;
}

/** The PUT body for a draft. Optional fields are left out when empty. */
export function buildReviewPut(
  d: ReviewDraft,
  ctx: { surface: ReviewSurface; locale: string; tool?: string | null; jobId?: string | null },
): ReviewPut {
  const text = normalizeReviewText(d.text);
  const role = normalizeReviewText(d.role);
  const put: ReviewPut = {
    rating: d.rating ?? 0,
    display_mode: d.displayMode,
    consent_public: d.consent,
    locale: ctx.locale.toLowerCase(),
    source: ctx.surface,
  };
  if (text) put.body = text;
  if (role) put.role = role;
  if (d.toolAttached && ctx.tool) put.tool = ctx.tool;
  if (ctx.jobId) put.job_id = ctx.jobId;
  return put;
}

// ---------------------------------------------------------------------------
// Analytics payloads (design §7): never the text, never a name
// ---------------------------------------------------------------------------

export function charsBucket(n: number): PropsFor<'review_submitted'>['chars_bucket'] {
  if (n <= 0) return '0';
  if (n < 100) return '1-99';
  if (n < 250) return '100-249';
  return '250+';
}

export const asRating = (n: number): 1 | 2 | 3 | 4 | 5 => Math.min(5, Math.max(1, Math.round(n))) as 1 | 2 | 3 | 4 | 5;

/** `review_submitted` for a successful PUT. */
export function submittedProps(put: ReviewPut, isEdit: boolean): PropsFor<'review_submitted'> {
  const n = put.body ? Array.from(put.body).length : 0;
  return {
    surface: put.source,
    rating: asRating(put.rating),
    has_text: n > 0,
    consent_public: put.consent_public,
    display_mode: put.display_mode,
    chars_bucket: charsBucket(n),
    has_tool: !!put.tool,
    is_edit: isEdit,
  };
}

/** The catalog's tier vocabulary for `review_prompt_shown` (free | premium | pro). */
export function reviewTierProp(tier: string | null | undefined): 'free' | 'premium' | 'pro' {
  // Operator accounts are staff (their reviews are never public); report them with the top
  // plan rather than inventing a fourth value the catalog does not document.
  if (tier === 'pro' || tier === 'operator') return 'pro';
  if (tier === 'premium') return 'premium';
  return 'free';
}

// ---------------------------------------------------------------------------
// The account deep link (design §4.4.2)
// ---------------------------------------------------------------------------

export type DeepLinkState = 'loading' | 'signin' | 'verify' | 'hidden' | 'needsJob' | 'compose';

/**
 * What `/account?tab=profile&review=1` shows. It bypasses the qualification thresholds but
 * still needs a signed-in, verified account with one completed job, so "Used X" stays true.
 * `hidden` = the routes are off (404) or the read failed: no surface at all.
 */
export function deepLinkState(input: {
  authLoading: boolean;
  signedIn: boolean;
  verified: boolean;
  me: ReviewsMe | null | undefined;
  meLoading: boolean;
  meError: boolean;
}): DeepLinkState {
  if (input.authLoading) return 'loading';
  if (!input.signedIn) return 'signin';
  if (!input.verified) return 'verify';
  if (input.meLoading) return 'loading';
  if (input.meError || !input.me) return 'hidden';
  if (input.me.review === null && input.me.qualification.completed_jobs < 1) return 'needsJob';
  return 'compose';
}

// ---------------------------------------------------------------------------
// Errors (design §4.2: inline, actionable)
// ---------------------------------------------------------------------------

export type ComposerErrorKey = DraftError | 'network' | 'usage' | 'verify' | 'rateLimited' | 'signIn' | 'failed';

export function composerErrorKey(err: unknown): ComposerErrorKey {
  if (!(err instanceof ReviewApiError)) return 'failed';
  if (err.code === 'network') return 'network';
  if (err.code === 'review_requires_usage') return 'usage';
  if (err.code === 'review_requires_verified_email') return 'verify';
  if (err.status === 429) return 'rateLimited';
  if (err.status === 401) return 'signIn';
  if (err.code === 'invalid_review' && err.field === 'body') return 'tooShort';
  if (err.code === 'invalid_review' && err.field === 'role') return 'roleTooLong';
  return 'failed';
}

// ---------------------------------------------------------------------------
// Session and browser memory (silent when storage is blocked)
// ---------------------------------------------------------------------------

const DRAFT_KEY = 'mm.reviewDraft';
const PROMPT_COUNT_KEY = 'mm.reviewPromptCount';

/** The unsent draft (design §4.2: the text is never lost until it posts). */
export function readDraft(): Partial<ReviewDraft> | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<ReviewDraft>;
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}

export function writeDraft(d: ReviewDraft): void {
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  } catch {
    /* blocked storage: the draft lives only in memory */
  }
}

export function clearDraft(): void {
  try {
    window.sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* nothing to clear */
  }
}

/**
 * `prompt_number` for `review_prompt_shown` (1..3). The API does not return its show count,
 * so this is the count of strips this browser opened for the account, capped at 3. A lower
 * bound across devices; the server's `mm_review_prompt_state.shows` is the real number.
 */
export function nextPromptNumber(uid: string): number {
  try {
    const raw = window.localStorage.getItem(PROMPT_COUNT_KEY);
    const map = (raw ? JSON.parse(raw) : {}) as Record<string, number>;
    const n = Math.min(3, Math.max(0, Number(map[uid]) || 0) + 1);
    map[uid] = n;
    window.localStorage.setItem(PROMPT_COUNT_KEY, JSON.stringify(map));
    return n;
  } catch {
    return 1;
  }
}

/** Last prompt number recorded for the account (for `review_prompt_dismissed`). */
export function currentPromptNumber(uid: string): number {
  try {
    const raw = window.localStorage.getItem(PROMPT_COUNT_KEY);
    const n = Number(((raw ? JSON.parse(raw) : {}) as Record<string, number>)[uid]);
    return n >= 1 && n <= 3 ? n : 1;
  } catch {
    return 1;
  }
}

// ---------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------

/** The low-rating help link: the contact form's bug subject, plus the tool slug. */
export function supportHref(tool: string | null | undefined): string {
  const params = new URLSearchParams({ subject: 'bug' });
  if (tool) params.set('tool', tool);
  return `/contact?${params.toString()}`;
}

/** The account entry that opens the composer (design §4.4.2). */
export const REVIEW_LINK_HREF = '/account?tab=profile&review=1';

/** The review's status line key (design §4.3). */
export function statusKey(r: Pick<Review, 'status' | 'featured'>): 'pending' | 'approved' | 'featured' | 'rejected' | 'private' {
  if (r.status === 'approved') return r.featured ? 'featured' : 'approved';
  return r.status;
}
