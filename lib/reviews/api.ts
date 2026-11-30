import { getBaseURL } from '@/lib/utils';

/**
 * Typed wrappers over the MM149 user routes (media_manipulator_api/internal/handlers/reviews.go,
 * design REVIEWS.md §6). The handler is the contract: every field here is one it writes, in its
 * snake_case. The routes mount only when the API runs with REVIEWS_ENABLED, so a 404 means "the
 * feature is off" and every review surface hides, silently (fetchMyReview returns null).
 */

/** Where an ask or a composer lives: the review's `source` and the prompt event's `surface`. */
export type ReviewSurface = 'result' | 'studio_export' | 'photo_export' | 'vector_export' | 'account' | 'link';
/** The automatic surfaces (the ladder counts them); account and link are passive. */
export type AutoReviewSurface = Extract<ReviewSurface, 'result' | 'studio_export' | 'photo_export' | 'vector_export'>;
export type ReviewDisplayMode = 'name_initial' | 'first_name' | 'anonymous';
export type ReviewStatus = 'pending' | 'approved' | 'rejected' | 'private';
export type ReviewRejectReason = 'spam' | 'personal_info' | 'off_topic' | 'abusive' | 'duplicate' | 'other';
export type PromptAction = 'shown' | 'not_now' | 'never' | 'abandoned';
export type PromptReason = 'ok' | 'not_qualified' | 'cooldown' | 'opted_out' | 'capped' | 'has_review' | 'unverified';

/** The author's own review (`reviewJSON`). */
export interface Review {
  id: string;
  rating: number;
  body: string | null;
  locale: string;
  tool: string | null;
  job_id: string | null;
  display_mode: ReviewDisplayMode;
  /** The rendered snapshot ("Mitch W."); null = Anonymous. */
  display_name: string | null;
  role: string | null;
  tier_at_submit: 'free' | 'premium' | 'pro';
  consent_public: boolean;
  status: ReviewStatus;
  reject_reason: ReviewRejectReason | null;
  featured: boolean;
  source: ReviewSurface;
  created_at: string;
  updated_at: string;
  edited_at: string | null;
}

/** GET /api/reviews/me (`reviewsMeJSON`). */
export interface ReviewsMe {
  review: Review | null;
  prompt: { eligible: boolean; reason: PromptReason; next_eligible_at: string | null };
  qualification: { completed_jobs: number; distinct_days: number; account_age_hours: number };
}

/** PUT /api/reviews/me body (`reviewPutBody`). Omitted optionals are not sent. */
export interface ReviewPut {
  rating: number;
  body?: string;
  tool?: string;
  job_id?: string;
  display_mode: ReviewDisplayMode;
  role?: string;
  consent_public: boolean;
  locale: string;
  source: ReviewSurface;
}

/** POST /api/reviews/prompt-events body (`promptEventBody`). */
export interface PromptEvent {
  action: PromptAction;
  surface: ReviewSurface;
  job_id?: string;
}

/** The fetch the wrappers use (authedFetch in the app, a fake in tests). */
export type ReviewFetcher = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * A refused review call. `code` is the handler's `error` string (`review_requires_usage`,
 * `invalid_review`, `sign_in_required`, …), `network` for a fetch that never answered, and
 * `http_<status>` for a body without one. `field` rides on a 422.
 */
export class ReviewApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field?: string;

  constructor(status: number, code: string, field?: string) {
    super(`reviews: ${code}`);
    this.name = 'ReviewApiError';
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

const url = (path: string) => `${getBaseURL()}/reviews${path}`;

async function call(fetcher: ReviewFetcher, path: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetcher(url(path), init);
  } catch {
    throw new ReviewApiError(0, 'network');
  }
}

async function refusal(response: Response): Promise<ReviewApiError> {
  const body = (await response.json().catch(() => null)) as { error?: unknown; field?: unknown } | null;
  const code = typeof body?.error === 'string' ? body.error : `http_${response.status}`;
  const field = typeof body?.field === 'string' ? body.field : undefined;
  return new ReviewApiError(response.status, code, field);
}

/** GET /api/reviews/me. Null when the routes are not mounted (404: REVIEWS_ENABLED is off). */
export async function fetchMyReview(fetcher: ReviewFetcher): Promise<ReviewsMe | null> {
  const response = await call(fetcher, '/me', { cache: 'no-store' });
  if (response.status === 404) return null;
  if (!response.ok) throw await refusal(response);
  return (await response.json()) as ReviewsMe;
}

/** PUT /api/reviews/me: create or edit. `keepalive` lets a star-only save outlive a navigation. */
export async function saveMyReview(fetcher: ReviewFetcher, body: ReviewPut, opts: { keepalive?: boolean } = {}): Promise<Review> {
  const response = await call(fetcher, '/me', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    keepalive: opts.keepalive,
  });
  if (!response.ok) throw await refusal(response);
  return (await response.json()) as Review;
}

/** DELETE /api/reviews/me (204; idempotent). */
export async function deleteMyReview(fetcher: ReviewFetcher): Promise<void> {
  const response = await call(fetcher, '/me', { method: 'DELETE' });
  if (!response.ok && response.status !== 404) throw await refusal(response);
}

/** POST /api/reviews/prompt-events (204). The server applies the cooldown ladder. */
export async function postPromptEvent(fetcher: ReviewFetcher, event: PromptEvent, opts: { keepalive?: boolean } = {}): Promise<void> {
  const response = await call(fetcher, '/prompt-events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(event),
    keepalive: opts.keepalive,
  });
  if (!response.ok) throw await refusal(response);
}
