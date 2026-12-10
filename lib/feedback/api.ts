import { fetchPublicFeatures, type FeaturesFetcher } from '@/lib/features/api';
import { getBaseURL } from '@/lib/utils';

/**
 * Typed wrappers over the MM164 user routes (media_manipulator_api/internal/handlers/feedback.go,
 * design TOOL_FEEDBACK.md §5 and §11 "As built"). The handler is the contract: every field here
 * is one it reads or writes, in its snake_case.
 *
 * The routes mount only when the API runs with FEEDBACK_ENABLED. Off, gin answers its own
 * plain-text `404 page not found`; on, a job that is not the caller's answers a JSON
 * `{"error":"Job not found"}`. The two are told apart by the body, so "the feature is off"
 * (hide every feedback surface for the session) is never confused with "not your job" (hide
 * this one line).
 */

export type FeedbackVerdict = 'up' | 'down' | 'failed';
/** Where a result answer was given (the API's `surface` for `kind=result`). */
export type FeedbackResultSurface = 'result' | 'studio_export' | 'photo_export' | 'vector_export' | 'failed';
export type GeneralKind = 'idea' | 'problem' | 'other';
/** Where the general box was opened from (the API's `surface` for `kind=general`). */
export type GeneralEntry = 'footer' | 'account';

/** The viewer's own record (`feedbackJSON`). */
export interface Feedback {
  id: string;
  kind: 'result' | 'general';
  job_id: string | null;
  verdict: FeedbackVerdict | null;
  reasons: string[];
  body: string | null;
  reply_email: string | null;
  /** The API tool id, copied from the job row by the server (`ai_remove_background`, …). */
  tool: string | null;
  surface: string;
  locale: string;
  created_at: string;
  updated_at: string;
}

/**
 * PUT /api/feedback/jobs/:jobId body (`feedbackPutBody`). A partial upsert: an omitted
 * `reasons` / `body` / `reply_email` keeps the stored value; a sent one replaces it (`""` and
 * `[]` clear). Reasons reset on the server when the verdict changes.
 */
export interface JobFeedbackPut {
  verdict: FeedbackVerdict;
  reasons?: string[];
  body?: string;
  reply_email?: string;
  surface: FeedbackResultSurface;
  locale: string;
}

/** POST /api/feedback/general body (`feedbackGeneralBody`). `website` is the honeypot. */
export interface GeneralFeedbackPost {
  general_kind: GeneralKind;
  body: string;
  reply_email?: string;
  page_path: string;
  locale: string;
  surface: GeneralEntry;
  website: string;
}

/** GET /api/feedback/jobs/:jobId, as the UI needs it. */
export type JobFeedbackState =
  /** FEEDBACK_ENABLED is off (or the API is unavailable): hide every surface. */
  | { status: 'off' }
  /** Not the caller's job (or a Lab job): hide this line only. */
  | { status: 'hidden' }
  | { status: 'ok'; feedback: Feedback | null };

/** The fetch the wrappers use (authedFetch in the app, a fake in tests). */
export type FeedbackFetcher = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * A refused feedback call. `code` is the handler's `error` string (`invalid_feedback`,
 * `verdict_mismatch`, `feedback_unavailable`, …), `network` for a fetch that never answered,
 * `off` for the unmounted route, and `http_<status>` otherwise. `field` rides on a 422.
 */
export class FeedbackApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field?: string;

  constructor(status: number, code: string, field?: string) {
    super(`feedback: ${code}`);
    this.name = 'FeedbackApiError';
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

// ---------------------------------------------------------------------------
// "Off for this session"
// ---------------------------------------------------------------------------

/**
 * Set once any call meets the unmounted route: the rest of the session makes no more
 * feedback calls and renders no feedback surface (the flag only flips on with a deploy, and
 * the next page load re-checks).
 */
let featureOff = false;
const PROBE_KEY = 'mm.feedback.enabled';

function storedOff(): boolean {
  try {
    return typeof window !== 'undefined' && window.sessionStorage.getItem(PROBE_KEY) === '0';
  } catch {
    return false;
  }
}

function markOff(): void {
  featureOff = true;
  try {
    window.sessionStorage.setItem(PROBE_KEY, '0');
  } catch {
    // Private mode: the module flag still holds for this page.
  }
}

export function isFeedbackOff(): boolean {
  if (!featureOff && storedOff()) featureOff = true;
  return featureOff;
}

/** Test seam. */
export function resetFeedbackApiForTests(): void {
  featureOff = false;
  try {
    window.sessionStorage.removeItem(PROBE_KEY);
  } catch {
    // No storage in this environment.
  }
}

const url = (path: string) => `${getBaseURL()}/feedback${path}`;

async function call(fetcher: FeedbackFetcher, path: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetcher(url(path), init);
  } catch {
    throw new FeedbackApiError(0, 'network');
  }
}

async function readBody(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const text = await response.text();
    const parsed: unknown = text ? JSON.parse(text) : null;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * A 404 without a JSON `error` body is gin's own "no such route": FEEDBACK_ENABLED is off.
 * Remembered for the session.
 */
function isRouteOff(status: number, body: Record<string, unknown> | null): boolean {
  if (status !== 404) return false;
  if (typeof body?.error === 'string') return false;
  markOff();
  return true;
}

function refusal(status: number, body: Record<string, unknown> | null): FeedbackApiError {
  if (isRouteOff(status, body)) return new FeedbackApiError(404, 'off');
  const code = typeof body?.error === 'string' ? body.error : `http_${status}`;
  const field = typeof body?.field === 'string' ? body.field : undefined;
  return new FeedbackApiError(status, code, field);
}

/** GET /api/feedback/jobs/:jobId. Never throws for "off" or "not yours": those hide. */
export async function fetchJobFeedback(fetcher: FeedbackFetcher, jobId: string): Promise<JobFeedbackState> {
  if (isFeedbackOff()) return { status: 'off' };
  const response = await call(fetcher, `/jobs/${encodeURIComponent(jobId)}`, { cache: 'no-store' });
  if (response.ok) {
    const body = await readBody(response);
    const feedback = (body?.feedback ?? null) as Feedback | null;
    return { status: 'ok', feedback };
  }
  const body = await readBody(response);
  if (isRouteOff(response.status, body)) return { status: 'off' };
  if (response.status === 404) return { status: 'hidden' };
  // 503 feedback_unavailable (no store) and anything else: nothing to offer right now.
  if (response.status >= 500) return { status: 'off' };
  throw refusal(response.status, body);
}

/** PUT /api/feedback/jobs/:jobId: create or change the viewer's answer for one result. */
export async function saveJobFeedback(
  fetcher: FeedbackFetcher,
  jobId: string,
  body: JobFeedbackPut,
  opts: { keepalive?: boolean } = {},
): Promise<Feedback> {
  if (isFeedbackOff()) throw new FeedbackApiError(404, 'off');
  const response = await call(fetcher, `/jobs/${encodeURIComponent(jobId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    keepalive: opts.keepalive,
  });
  const parsed = await readBody(response);
  if (!response.ok) throw refusal(response.status, parsed);
  return parsed as unknown as Feedback;
}

/** POST /api/feedback/general (201 `{id}`). */
export async function sendGeneralFeedback(fetcher: FeedbackFetcher, body: GeneralFeedbackPost): Promise<{ id: string }> {
  if (isFeedbackOff()) throw new FeedbackApiError(404, 'off');
  const response = await call(fetcher, '/general', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const parsed = await readBody(response);
  if (!response.ok) throw refusal(response.status, parsed);
  return { id: typeof parsed?.id === 'string' ? parsed.id : '' };
}

/**
 * Whether the general box can be offered (the footer and Account links). One answer per tab
 * session, kept in sessionStorage (`mm.feedback.enabled`).
 *
 * MM190: asks the API's public `GET /api/features` (`{feedback}`, a 200 with a 5-minute HTTP
 * cache, sent without identity). An API from before MM190 answers that with a 404; then the
 * old probe runs (`legacyProbe`). Any other failure (network, 5xx, 429, a body that is not the
 * contract) says nothing about the flag: offer nothing now, ask again on the next page.
 *
 * `fetcher` is the identity-carrying fetch the legacy probe uses (authedFetch in the app);
 * `featuresFetcher` defaults to a plain fetch with no credentials.
 */
export async function probeFeedbackEnabled(fetcher: FeedbackFetcher, featuresFetcher?: FeaturesFetcher): Promise<boolean> {
  if (isFeedbackOff()) return false;
  try {
    const cached = window.sessionStorage.getItem(PROBE_KEY);
    if (cached === '1') return true;
    if (cached === '0') return false;
  } catch {
    // Storage blocked: ask the API.
  }
  let on = false;
  try {
    const features = await fetchPublicFeatures(featuresFetcher);
    on = features ? features.feedback : await legacyProbe(fetcher);
  } catch {
    // Not an answer about the flag: offer nothing now, ask again next page.
    return false;
  }
  if (!on) {
    markOff();
    return false;
  }
  try {
    window.sessionStorage.setItem(PROBE_KEY, '1');
  } catch {
    // Private mode: the next page asks again.
  }
  return true;
}

/**
 * The pre-MM190 check, for an API without /api/features: there is no job to read, so it asks
 * for a job id that cannot exist. Mounted routes answer the JSON 404, unmounted ones gin's
 * plain 404, a store-less API a 503 (treated as off). Throws on a network failure.
 */
const PROBE_JOB = 'feedback-probe';

async function legacyProbe(fetcher: FeedbackFetcher): Promise<boolean> {
  const state = await fetchJobFeedback(fetcher, PROBE_JOB);
  return state.status !== 'off';
}
