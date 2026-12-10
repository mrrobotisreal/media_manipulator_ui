/**
 * MM184: the Darkroom agent spike's REST calls (API `internal/mcpspike`). Operator only and dark:
 * with `MCP_SPIKE_ENABLED` off, or for anyone who is not an operator, every route is the API
 * router's 404, which these calls read as "the spike is not here" (null), never as an error.
 */
import { authedFetch } from '@/lib/auth/authedFetch';
import { getBaseURL } from '@/lib/utils';

export interface McpSpikeLinkInfo {
  projectId: string;
  linkedAt: string;
}

export interface McpSpikeStatus {
  enabled: true;
  hasToken: boolean;
  tokenCreatedAt?: string;
  links: McpSpikeLinkInfo[];
}

export interface McpSpikeMinted {
  /** The connector address. The API never returns it again. */
  url: string;
  createdAt: string;
}

/** The tab's answer to one command (`POST /api/mcp-spike/result`). */
export interface McpSpikeResult {
  linkId: string;
  callId: string;
  applied: boolean;
  errors: string[];
  digest?: string;
}

export const mcpSpikeURL = (path: string) => `${getBaseURL()}/mcp-spike${path}`;

/** null = the spike is off for this caller (404); throws on anything else that is not 200. */
export async function fetchMcpSpikeStatus(): Promise<McpSpikeStatus | null> {
  const res = await authedFetch(mcpSpikeURL('/status'), { cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Status request failed (${res.status})`);
  const body = (await res.json()) as Partial<McpSpikeStatus>;
  return body.enabled === true ? { enabled: true, hasToken: body.hasToken === true, tokenCreatedAt: body.tokenCreatedAt, links: body.links ?? [] } : null;
}

/** A new connector address; the previous one stops working. */
export async function mintMcpSpikeToken(): Promise<McpSpikeMinted> {
  const res = await authedFetch(mcpSpikeURL('/token'), { method: 'POST' });
  if (!res.ok) throw new Error(`Could not make an address (${res.status})`);
  const body = (await res.json()) as Partial<McpSpikeMinted>;
  if (!body.url) throw new Error('The API returned no address.');
  return { url: body.url, createdAt: body.createdAt ?? '' };
}

export async function revokeMcpSpikeToken(): Promise<boolean> {
  const res = await authedFetch(mcpSpikeURL('/token'), { method: 'DELETE' });
  if (!res.ok) throw new Error(`Could not revoke the address (${res.status})`);
  const body = (await res.json().catch(() => ({}))) as { revoked?: boolean };
  return body.revoked === true;
}

export async function postMcpSpikeResult(result: McpSpikeResult): Promise<boolean> {
  const res = await authedFetch(mcpSpikeURL('/result'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(result),
  });
  return res.ok;
}
