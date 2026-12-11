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
  /**
   * AI_UPSCALE_8X_ENABLED (MM195): the AI image upscaler accepts 8x, so the form offers it. An API
   * from before MM195 omits it, which reads as off.
   */
  upscale8x: boolean;
  /**
   * How each upscale model makes 8x while it is on (MM195): `x4x2` (4x, then the model's own 2x)
   * or `x4x4half` (4x twice, then halved with a Lanczos filter, for a model with no 2x weights).
   * Empty while 8x is off and on an older API.
   */
  upscale8xMethod: Record<string, Upscale8xMethod>;
  /**
   * AI_UPSCALE_MAX_OUTPUT_PIXELS (MM195): the largest upscale result in pixels, so the form can
   * grey out a size the API would refuse. Null on an API from before MM195: the form then sets
   * no limit of its own and the API's answer stands.
   */
  upscaleMaxOutputPixels: number | null;
}

export type Upscale8xMethod = 'x4x2' | 'x4x4half';

const isUpscale8xMethod = (v: unknown): v is Upscale8xMethod => v === 'x4x2' || v === 'x4x4half';

function readUpscale8xMethods(value: unknown): Record<string, Upscale8xMethod> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter(([, m]) => isUpscale8xMethod(m))) as Record<string, Upscale8xMethod>;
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
  const { reviews, feedback, stems6, speakers, connector, upscale8x, upscale8xMethod, upscaleMaxOutputPixels } = body as Record<string, unknown>;
  return {
    reviews: reviews === true,
    feedback: feedback === true,
    stems6: stems6 === true,
    speakers: speakers === true,
    connector: connector === true,
    upscale8x: upscale8x === true,
    upscale8xMethod: upscale8x === true ? readUpscale8xMethods(upscale8xMethod) : {},
    upscaleMaxOutputPixels:
      typeof upscaleMaxOutputPixels === 'number' && Number.isFinite(upscaleMaxOutputPixels) && upscaleMaxOutputPixels > 0
        ? upscaleMaxOutputPixels
        : null,
  };
}
