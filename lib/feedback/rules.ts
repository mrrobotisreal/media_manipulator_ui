/**
 * The pure rules of MM166's tool feedback UI (design TOOL_FEEDBACK.md §3, §6). No React, no
 * network: every branch is unit-tested in rules.test.ts. The API stays the source of truth
 * (internal/feedback: body 1000 runes after normalisation, general 10–1000, email ≤ 254).
 */

import type { PropsFor } from '@/lib/analytics/events';
import type { ResultSurface } from '@/lib/analytics/events';
import { charsBucket, normalizeReviewText, stripAllowed } from '@/lib/reviews/rules';

import type { FeedbackResultSurface, FeedbackVerdict, GeneralEntry, GeneralKind, JobFeedbackPut } from './api';
import type { ToolFamily } from './reasons';

/** The handler's limits (internal/feedback/feedback.go). */
export const FEEDBACK_BODY_MAX = 1000;
export const GENERAL_BODY_MIN = 10;
export const EMAIL_MAX = 254;

// ---------------------------------------------------------------------------
// Where feedback may render (design §3.1 "When it hides")
// ---------------------------------------------------------------------------

export interface FeedbackPlacement {
  pathname: string;
  readOnly?: boolean;
  resultSurface?: ResultSurface;
  translator?: boolean;
}

/**
 * The thumbs line and the failed disclosure hide on read-only, history and shared results,
 * on /embed, /dr and /lab, and on translator deployments: exactly where the review strip
 * never asks, so the two share one rule (lib/reviews/rules.ts `stripAllowed`).
 */
export function feedbackAllowed(p: FeedbackPlacement): boolean {
  return stripAllowed(p);
}

// ---------------------------------------------------------------------------
// The text, the email
// ---------------------------------------------------------------------------

/** The text as the server stores it: trimmed, whitespace collapsed. */
export const normalizeGeneralText = (s: string): string => normalizeReviewText(s);

/** Characters (code points) the server counts: trimmed, whitespace collapsed. */
export function feedbackTextLength(s: string): number {
  return Array.from(normalizeReviewText(s)).length;
}

const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

/** An empty email is fine (it is optional); a non-empty one must look like an address. */
export function emailOk(s: string): boolean {
  const v = s.trim();
  return v === '' || (v.length <= EMAIL_MAX && EMAIL_RE.test(v));
}

export type NoteError = 'tooLong' | 'email';

/** Null when the note can be sent. */
export function validateNote(d: { text: string; email: string }, guest: boolean): NoteError | null {
  if (feedbackTextLength(d.text) > FEEDBACK_BODY_MAX) return 'tooLong';
  if (guest && !emailOk(d.email)) return 'email';
  return null;
}

export type GeneralError = 'tooShort' | 'tooLong' | 'email';

/** Null when the general box can be sent (10–1000 characters). */
export function validateGeneral(d: { text: string; email: string }, guest: boolean): GeneralError | null {
  const n = feedbackTextLength(d.text);
  if (n < GENERAL_BODY_MIN) return 'tooShort';
  if (n > FEEDBACK_BODY_MAX) return 'tooLong';
  if (guest && !emailOk(d.email)) return 'email';
  return null;
}

// ---------------------------------------------------------------------------
// Request bodies
// ---------------------------------------------------------------------------

/** The bare vote: a partial upsert that keeps whatever reasons/note are stored. */
export function votePut(verdict: FeedbackVerdict, surface: FeedbackResultSurface, locale: string): JobFeedbackPut {
  return { verdict, surface, locale };
}

/**
 * "Send feedback" on a result or a failed job. Reasons ride only on 👎 / failed; the email
 * only for guests (the API drops it for a signed-in caller anyway).
 */
export function detailPut(
  d: { verdict: FeedbackVerdict; reasons: string[]; text: string; email: string },
  ctx: { surface: FeedbackResultSurface; locale: string; guest: boolean },
): JobFeedbackPut {
  const put: JobFeedbackPut = { verdict: d.verdict, surface: ctx.surface, locale: ctx.locale, body: normalizeReviewText(d.text) };
  if (d.verdict !== 'up') put.reasons = [...d.reasons];
  const email = d.email.trim();
  if (ctx.guest && email) put.reply_email = email;
  return put;
}

/** The current page path for the general box: no query, no hash, ≤ 200 characters. */
export function pagePathOf(pathname: string): string {
  const path = (pathname || '/').split(/[?#]/)[0] || '/';
  return Array.from(path.startsWith('/') ? path : `/${path}`).slice(0, 200).join('');
}

// ---------------------------------------------------------------------------
// Analytics payloads (design §6): never the text, never a reason name, never an email
// ---------------------------------------------------------------------------

export function givenProps(
  surface: FeedbackResultSurface,
  verdict: FeedbackVerdict,
  family: ToolFamily,
  previous: FeedbackVerdict | null | undefined,
): PropsFor<'result_feedback_given'> {
  return { surface, verdict, tool_family: family, changed: !!previous && previous !== verdict };
}

export function detailedProps(
  surface: FeedbackResultSurface,
  verdict: FeedbackVerdict,
  reasonsCount: number,
  text: string,
): PropsFor<'result_feedback_detailed'> {
  const n = feedbackTextLength(text);
  return { surface, verdict, reasons_count: reasonsCount, has_text: n > 0, chars_bucket: charsBucket(n) };
}

export function generalSentProps(entry: GeneralEntry, kind: GeneralKind, text: string): PropsFor<'general_feedback_sent'> {
  return { entry, general_kind: kind, chars_bucket: charsBucket(feedbackTextLength(text)) };
}

// ---------------------------------------------------------------------------
// The general box's draft (sessionStorage, until sent)
// ---------------------------------------------------------------------------

export const GENERAL_DRAFT_KEY = 'mm.feedback.generalDraft';

export interface GeneralDraft {
  kind: GeneralKind;
  text: string;
  email: string;
}

export const EMPTY_GENERAL_DRAFT: GeneralDraft = { kind: 'idea', text: '', email: '' };

const KINDS: readonly GeneralKind[] = ['idea', 'problem', 'other'];

export function readGeneralDraft(storage: Pick<Storage, 'getItem'> | null | undefined): GeneralDraft {
  try {
    const raw = storage?.getItem(GENERAL_DRAFT_KEY);
    if (!raw) return EMPTY_GENERAL_DRAFT;
    const v = JSON.parse(raw) as Partial<GeneralDraft>;
    return {
      kind: KINDS.includes(v.kind as GeneralKind) ? (v.kind as GeneralKind) : 'idea',
      text: typeof v.text === 'string' ? v.text.slice(0, 4000) : '',
      email: typeof v.email === 'string' ? v.email.slice(0, EMAIL_MAX) : '',
    };
  } catch {
    return EMPTY_GENERAL_DRAFT;
  }
}

export function writeGeneralDraft(storage: Pick<Storage, 'setItem' | 'removeItem'> | null | undefined, d: GeneralDraft | null): void {
  try {
    if (!d || (d.text === '' && d.email === '' && d.kind === 'idea')) storage?.removeItem(GENERAL_DRAFT_KEY);
    else storage?.setItem(GENERAL_DRAFT_KEY, JSON.stringify(d));
  } catch {
    // Private mode or a full quota: the draft simply is not kept.
  }
}
