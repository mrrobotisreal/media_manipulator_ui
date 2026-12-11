// Server-side read of the public tier matrix (GET /api/tiers) for pages that
// render it into their prerendered HTML: /pricing and /tools/motion (MM48),
// and of the public switches: (MM209) the rows they add to /pricing and (MM207)
// whether /voices leads with the voice tools.
//
// Returns null instead of throwing: the API being unreachable during a build
// or a revalidation must degrade the one page, never fail the deploy.

import type { TiersResponse } from '@/lib/auth/accountApi';

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || 'https://api.media-manipulator.com/api'
).replace(/\/$/, '');

/** `revalidate` is the caller's route-segment interval (the API caches for 5 minutes). */
export async function loadPublicTiers(revalidate: number): Promise<TiersResponse | null> {
  try {
    const response = await fetch(`${API_BASE}/tiers`, { next: { revalidate } });
    if (!response.ok) return null;
    const body = (await response.json()) as TiersResponse;
    return Array.isArray(body?.tiers) && body.tiers.length > 0 ? body : null;
  } catch {
    return null;
  }
}

/** The public switches a prerendered page reads; a field an older API omits reads as off. */
export interface ServerFeatures {
  /** MM209: MCP_PUBLIC with the connector mounted (/pricing's daily row). */
  connector: boolean;
  /** MM207: VOICES_ENABLED with a URL (/voices leads with the three voice tools). */
  voices: boolean;
}

/**
 * MM209: the public switches (GET /api/features) for a prerendered page, cached on the same
 * interval. Null when the API is unreachable or predates the route: every switch then reads off.
 */
export async function loadPublicFeatures(revalidate: number): Promise<ServerFeatures | null> {
  try {
    const response = await fetch(`${API_BASE}/features`, { next: { revalidate } });
    if (!response.ok) return null;
    const body = (await response.json()) as Record<string, unknown> | null;
    return body && typeof body === 'object' ? { connector: body.connector === true, voices: body.voices === true } : null;
  } catch {
    return null;
  }
}
