// MM194: the server-side read of GET /api/video-restore/capabilities, for the pages that state
// AI video restoration's limits in their prerendered HTML: the home page's feature card, the
// /tools featured card and the limits line at the top of /tools/ai-video-restoration.
//
// The same contract the restoration panel reads in the browser (`useRestoreCapabilities`,
// TanStack Query); this is its server twin, like `lib/auth/loadTiers.ts` is for /api/tiers.
// Returns null instead of throwing: the API being unreachable during a build or a
// revalidation must drop the numbers from one card, never fail the page. Nothing here
// invents or defaults a value; a field that is missing or malformed makes the whole body null.

import type { RestoreCapabilities, RestoreLongCapabilities, RestoreModelId, RestoreModelInfo } from '@/lib/restoreTypes';

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || 'https://api.media-manipulator.com/api'
).replace(/\/$/, '');

/**
 * Seconds between revalidations. The limits are server settings that change with a restart, not
 * per request, so an hour keeps three ISR pages from rebuilding every five minutes for them.
 */
export const RESTORE_CAPABILITIES_REVALIDATE = 3600;

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function parseModel(raw: unknown): RestoreModelInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.id !== 'string' || typeof m.available !== 'boolean') return null;
  return {
    id: m.id as RestoreModelInfo['id'],
    group: m.group === 'video' ? 'video' : 'frame',
    displayName: typeof m.displayName === 'string' ? m.displayName : m.id,
    scales: Array.isArray(m.scales) ? m.scales.filter(isNumber) : [],
    available: m.available,
    reason: typeof m.reason === 'string' ? m.reason : undefined,
    estSecondsPerFrame: isNumber(m.estSecondsPerFrame) ? m.estSecondsPerFrame : 0,
  };
}

/** MM236's `long` block; undefined when absent or malformed (an older API: no long mode). */
function parseLong(raw: unknown): RestoreLongCapabilities | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const l = raw as Record<string, unknown>;
  if (typeof l.offered !== 'boolean' || typeof l.allowed !== 'boolean' || !isNumber(l.maxSeconds)) return undefined;
  return {
    offered: l.offered,
    allowed: l.allowed,
    maxSeconds: l.maxSeconds,
    maxFrames: isNumber(l.maxFrames) ? l.maxFrames : 0,
    models: Array.isArray(l.models) ? (l.models.filter((m) => typeof m === 'string') as RestoreModelId[]) : [],
    maxSourceWidth: isNumber(l.maxSourceWidth) ? l.maxSourceWidth : 0,
    maxSourceHeight: isNumber(l.maxSourceHeight) ? l.maxSourceHeight : 0,
  };
}

/** The response body, checked field by field; null when it is not the capabilities contract. */
export function parseRestoreCapabilities(body: unknown): RestoreCapabilities | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (typeof b.enabled !== 'boolean' || !Array.isArray(b.models)) return null;
  const numbers = ['maxClipSeconds', 'recommendedClipSeconds', 'maxFrames', 'maxSourceWidth', 'maxSourceHeight', 'maxUploadSizeBytes', 'resultLinkTtlSeconds'] as const;
  if (!numbers.every((key) => isNumber(b[key]))) return null;
  const models = b.models.map(parseModel);
  if (models.some((m) => m === null)) return null;
  return {
    enabled: b.enabled,
    maxClipSeconds: b.maxClipSeconds as number,
    recommendedClipSeconds: b.recommendedClipSeconds as number,
    maxFrames: b.maxFrames as number,
    maxSourceWidth: b.maxSourceWidth as number,
    maxSourceHeight: b.maxSourceHeight as number,
    maxUploadSizeBytes: b.maxUploadSizeBytes as number,
    resultLinkTtlSeconds: b.resultLinkTtlSeconds as number,
    models: models as RestoreModelInfo[],
    aiJobSeconds: isNumber(b.aiJobSeconds) && b.aiJobSeconds > 0 ? b.aiJobSeconds : undefined,
    chunkFrames: isNumber(b.chunkFrames) && b.chunkFrames > 0 ? b.chunkFrames : undefined,
    long: parseLong(b.long),
  };
}

/**
 * GET /api/video-restore/capabilities with `next: { revalidate }` (ISR). Null on any non-2xx
 * (503 when restoration is not configured, 401 where the deployment requires a sign-in), a
 * network error or a malformed body.
 */
export async function loadRestoreCapabilities(
  revalidate: number = RESTORE_CAPABILITIES_REVALIDATE,
): Promise<RestoreCapabilities | null> {
  try {
    const response = await fetch(`${API_BASE}/video-restore/capabilities`, { next: { revalidate } });
    if (!response.ok) return null;
    return parseRestoreCapabilities(await response.json());
  } catch {
    return null;
  }
}
