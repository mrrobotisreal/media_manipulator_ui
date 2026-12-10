import { getBaseURL } from '@/lib/utils';

/**
 * GET /api/features (MM190, media_manipulator_api/internal/handlers/features.go): which
 * switches that change what any visitor sees are on. Public, always 200 on an API that has it,
 * `Cache-Control: public, max-age=300`. An API deployed before MM190 has no such route and
 * answers gin's plain 404: callers then fall back to their own check.
 */
export interface PublicFeatures {
  /** REVIEWS_ENABLED: /api/reviews/* is mounted. */
  reviews: boolean;
  /** FEEDBACK_ENABLED: /api/feedback/* is mounted. */
  feedback: boolean;
  /**
   * AI_DEMUCS_6S_ENABLED (MM201): the vocal remover's split accepts six stems. An API from
   * before MM201 omits it, which reads as off.
   */
  stems6: boolean;
  /**
   * TRANSCRIBE_SPEAKERS_ENABLED (MM200): the transcription pages may offer "Label speakers". An
   * API from before MM200 omits it, which reads as off.
   */
  speakers: boolean;
  /**
   * MCP_PUBLIC with the connector mounted (MM209): any signed-in account can connect an AI app, so
   * the pricing page shows its daily row and Darkroom its "Connect an AI app" panel. An API from
   * before MM209 omits it, which reads as off.
   */
  connector: boolean;
}

export type FeaturesFetcher = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * The default fetch: no identity at all. The endpoint takes none, and without custom headers
 * the cross-origin GET needs no preflight and the browser's HTTP cache can answer it.
 */
const publicFetch: FeaturesFetcher = (input, init) => fetch(input, { ...init, credentials: 'omit' });

/**
 * The switches, or null when this API has no /api/features (404). Throws on a network failure,
 * any other non-2xx, or a body that is not the contract: none of those says anything about a
 * switch.
 */
export async function fetchPublicFeatures(fetcher: FeaturesFetcher = publicFetch): Promise<PublicFeatures | null> {
  const response = await fetcher(`${getBaseURL()}/features`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`features: http_${response.status}`);
  const body: unknown = await response.json();
  if (!body || typeof body !== 'object' || typeof (body as Record<string, unknown>).feedback !== 'boolean') {
    throw new Error('features: malformed body');
  }
  const { reviews, feedback, stems6, speakers, connector } = body as Record<string, unknown>;
  return { reviews: reviews === true, feedback: feedback === true, stems6: stems6 === true, speakers: speakers === true, connector: connector === true };
}
