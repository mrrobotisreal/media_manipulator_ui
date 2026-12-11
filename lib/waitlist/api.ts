// MM180: the app waitlist's client half. The API contract is media_manipulator_api
// internal/handlers/waitlist.go (POST /api/waitlist):
//   {email, platforms, locale, source, website} -> 202 {status:"accepted"} for a new,
//   repeated or already-confirmed address alike (it never says which), and for the honeypot;
//   400 {error:"invalid_waitlist", field: email | platforms | body};
//   503 {error:"waitlist_unavailable"} (no database or email switched off);
//   502 {error:"waitlist_send_failed"} (the provider refused the confirmation email);
//   429 from the `waitlist` limiter bucket.
// The confirm and unsubscribe links in the email land on `/<lang>/?waitlist=<state>`.
// Pure helpers live here so they are unit-testable; the component only renders.

import { isValidContactEmail } from '@/lib/contact';
import { getBaseURL } from '@/lib/utils';

/** Where the form was sent from (the API's `source`, the events' `placement`). */
export type WaitlistPlacement = 'home' | 'footer';

/** The ticked boxes, as the API reads them. */
export type WaitlistPlatform = 'android' | 'ios';

export interface WaitlistForm {
  email: string;
  android: boolean;
  ios: boolean;
  /** Honeypot. Humans never see it; a filled value means a bot. */
  website: string;
}

export type WaitlistField = 'email' | 'platforms';

/** The first invalid field, in the API's order, or null when the form can be sent. */
export function validateWaitlist(form: WaitlistForm): WaitlistField | null {
  if (!isValidContactEmail(form.email)) return 'email';
  if (!form.android && !form.ios) return 'platforms';
  return null;
}

export function waitlistPlatforms(form: Pick<WaitlistForm, 'android' | 'ios'>): WaitlistPlatform[] {
  const out: WaitlistPlatform[] = [];
  if (form.android) out.push('android');
  if (form.ios) out.push('ios');
  return out;
}

/** The `platforms` analytics prop: the boxes ticked, never anything typed. */
export function platformsProp(form: Pick<WaitlistForm, 'android' | 'ios'>): 'android' | 'ios' | 'android_ios' {
  if (form.android && form.ios) return 'android_ios';
  return form.ios ? 'ios' : 'android';
}

export type WaitlistOutcome =
  | { kind: 'sent' }
  | { kind: 'invalid'; field: WaitlistField }
  /** The confirmation email was refused (502), or the API refused the body: check and resend. */
  | { kind: 'error' }
  /** Not reachable, switched off (503) or rate-limited (429): nothing the visitor can fix now. */
  | { kind: 'try_later' };

/** Map an API response (status + parsed body) onto what the form shows. */
export function waitlistOutcome(status: number, body: unknown): WaitlistOutcome {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  if (status === 202) return { kind: 'sent' };
  if (status === 400 && (b.field === 'email' || b.field === 'platforms')) {
    return { kind: 'invalid', field: b.field };
  }
  if (status === 429 || status === 503 || (status >= 500 && status !== 502)) return { kind: 'try_later' };
  return { kind: 'error' };
}

export interface JoinWaitlistInput {
  form: WaitlistForm;
  placement: WaitlistPlacement;
  /** The page language (`de-DE`); the API keeps it for the emails' language. */
  locale: string;
  sessionId?: string;
}

/**
 * POST the form. Never throws: a network error is `try_later`. The session header feeds the
 * API's per-session `waitlist` bucket. The address is trimmed; the API lower-cases it.
 */
export async function joinWaitlist(
  input: JoinWaitlistInput,
  opts: { fetchImpl?: typeof fetch } = {},
): Promise<WaitlistOutcome> {
  const doFetch = opts.fetchImpl ?? fetch;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (input.sessionId) headers['X-MM-Session-ID'] = input.sessionId;
  try {
    const res = await doFetch(`${getBaseURL()}/waitlist`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        email: input.form.email.trim(),
        platforms: waitlistPlatforms(input.form),
        locale: input.locale,
        source: input.placement,
        website: input.form.website,
      }),
    });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return waitlistOutcome(res.status, body);
  } catch {
    return { kind: 'try_later' };
  }
}

/** The `?waitlist=` states the API's confirm and unsubscribe redirects carry. */
export const LINK_STATES = ['confirmed', 'expired', 'removed', 'unknown'] as const;
export type WaitlistLinkState = (typeof LINK_STATES)[number];

/** The link state in a query string (`?waitlist=confirmed`), or null. */
export function readLinkState(search: string): WaitlistLinkState | null {
  const v = new URLSearchParams(search).get('waitlist');
  return (LINK_STATES as readonly string[]).includes(v ?? '') ? (v as WaitlistLinkState) : null;
}

/** The same URL without the `waitlist` parameter (so a reload does not repeat the notice). */
export function withoutLinkState(href: string): string {
  const url = new URL(href);
  url.searchParams.delete('waitlist');
  return url.pathname + url.search + url.hash;
}
