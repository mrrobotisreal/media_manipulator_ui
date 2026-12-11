/**
 * MM208: the AI app connector's REST calls (API `internal/connector`, RUNBOOK §4.25).
 *
 * An outside AI app (Claude, ChatGPT) signs in through the API's OAuth server, which sends the
 * browser to the consent page (`/connect/authorize?session=`). The page reads what the app asks
 * for and posts Allow or Deny; the API answers with the address that finishes the sign-in.
 * "Connected apps" lists and disconnects grants. The tab link (`./link.ts`) carries the app's tool
 * calls to the open Darkroom project.
 *
 * While `MCP_PUBLIC` is false, everyone but an operator gets the router's 404 from every route
 * here, which these calls read as "the connector is not here" (null), never as an error.
 */
import { authedFetch } from '@/lib/auth/authedFetch';
import { getBaseURL } from '@/lib/utils';

/** The three permissions an app can hold (the API's OAuth scopes, ticket decision 5). */
export const CONNECTOR_PERMISSIONS = ['darkroom:read', 'darkroom:edit', 'tools:run'] as const;
export type ConnectorPermission = (typeof CONNECTOR_PERMISSIONS)[number];

/** The closed app vocabulary the API derives from the client's address (never its free-text name). */
export type ConnectorApp = 'claude' | 'chatgpt' | 'other';

export interface ConsentRequest {
  app: ConnectorApp;
  /** The name the app's metadata document gives (shown, never trusted alone: the host is shown too). */
  appName: string;
  clientId: string;
  /** Where the browser goes after Allow. */
  redirectHost: string;
  /** The app is sent back to this computer (a desktop or command-line app). */
  loopback: boolean;
  permissions: ConnectorPermission[];
  expiresAt: string;
}

export interface ConnectedApp {
  id: string;
  app: ConnectorApp;
  appName: string;
  redirectHost: string;
  permissions: ConnectorPermission[];
  connectedAt: string;
  lastUsedAt: string | null;
}

export interface ConnectorLinkInfo {
  projectId: string;
  linkedAt: string;
}

export interface ConnectorStatus {
  enabled: true;
  /** MM209: MCP_PUBLIC is on (any signed-in account may connect); false while operators only. */
  public: boolean;
  /** MM209: the connector's address, the one thing a user pastes into the AI app. */
  address: string;
  /** How many apps this account has connected; the tab links only when there is one. */
  connectedApps: number;
  links: ConnectorLinkInfo[];
}

/** The tab's answer to one command (`POST /api/connector/result`). */
export interface ConnectorResult {
  linkId: string;
  callId: string;
  applied: boolean;
  errors: string[];
  digest?: string;
}

/** Thrown when the sign-in in progress is unknown, used or expired (the API's 404 with a JSON body). */
export class ConsentGoneError extends Error {
  constructor() {
    super('sign_in_not_found');
    this.name = 'ConsentGoneError';
  }
}

export const connectorURL = (path: string) => `${getBaseURL()}/connector${path}`;

const isApp = (v: unknown): v is ConnectorApp => v === 'claude' || v === 'chatgpt' || v === 'other';
const permissionsOf = (v: unknown): ConnectorPermission[] =>
  Array.isArray(v) ? v.filter((p): p is ConnectorPermission => (CONNECTOR_PERMISSIONS as readonly string[]).includes(p)) : [];

/**
 * The router's 404 (plain text) means the connector is off for this caller. A 404 with the
 * API's JSON body is a real answer (for example a sign-in that has expired).
 */
async function isRouterNotFound(res: Response): Promise<boolean> {
  if (res.status !== 404) return false;
  const body = await res.clone().text().catch(() => '');
  return !body.trim().startsWith('{');
}

/** null = the connector is off for this caller; throws ConsentGoneError for an unknown sign-in. */
export async function fetchConsentRequest(session: string, signal?: AbortSignal): Promise<ConsentRequest | null> {
  const res = await authedFetch(connectorURL(`/consent?session=${encodeURIComponent(session)}`), { cache: 'no-store', signal });
  if (await isRouterNotFound(res)) return null;
  if (res.status === 404) throw new ConsentGoneError();
  if (!res.ok) throw new Error(`Consent request failed (${res.status})`);
  const b = (await res.json()) as Partial<ConsentRequest>;
  return {
    app: isApp(b.app) ? b.app : 'other',
    appName: typeof b.appName === 'string' ? b.appName : '',
    clientId: typeof b.clientId === 'string' ? b.clientId : '',
    redirectHost: typeof b.redirectHost === 'string' ? b.redirectHost : '',
    loopback: b.loopback === true,
    permissions: permissionsOf(b.permissions),
    expiresAt: typeof b.expiresAt === 'string' ? b.expiresAt : '',
  };
}

/** Allow or Deny; resolves to the address the browser goes to next (on the API). */
export async function decideConsent(session: string, decision: 'approve' | 'deny'): Promise<string> {
  const res = await authedFetch(connectorURL('/consent'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session, decision }),
  });
  if (res.status === 404) throw new ConsentGoneError();
  if (!res.ok) throw new Error(`Consent answer failed (${res.status})`);
  const b = (await res.json()) as { redirect?: unknown };
  if (typeof b.redirect !== 'string' || !isSameOriginAsAPI(b.redirect)) throw new Error('The API returned no address.');
  return b.redirect;
}

/**
 * The finish address must be on the API's own origin: the consent page never sends the browser
 * anywhere else, whatever the response says.
 */
export function isSameOriginAsAPI(address: string): boolean {
  try {
    const api = new URL(getBaseURL(), typeof window === 'undefined' ? 'https://localhost' : window.location.href);
    return new URL(address).origin === api.origin;
  } catch {
    return false;
  }
}

/** null = the connector is off for this caller. */
export async function fetchConnectedApps(signal?: AbortSignal): Promise<ConnectedApp[] | null> {
  const res = await authedFetch(connectorURL('/grants'), { cache: 'no-store', signal });
  if (await isRouterNotFound(res)) return null;
  if (!res.ok) throw new Error(`Connected apps request failed (${res.status})`);
  const b = (await res.json()) as { grants?: Partial<ConnectedApp>[] };
  return (b.grants ?? []).map((g) => ({
    id: String(g.id ?? ''),
    app: isApp(g.app) ? g.app : 'other',
    appName: typeof g.appName === 'string' ? g.appName : '',
    redirectHost: typeof g.redirectHost === 'string' ? g.redirectHost : '',
    permissions: permissionsOf(g.permissions),
    connectedAt: typeof g.connectedAt === 'string' ? g.connectedAt : '',
    lastUsedAt: typeof g.lastUsedAt === 'string' ? g.lastUsedAt : null,
  }));
}

export async function disconnectApp(id: string): Promise<void> {
  const res = await authedFetch(connectorURL(`/grants/${encodeURIComponent(id)}`), { method: 'DELETE' });
  if (!res.ok) throw new Error(`Disconnect failed (${res.status})`);
}

/** null = the connector is off for this caller (404); throws on anything else that is not 200. */
export async function fetchConnectorStatus(): Promise<ConnectorStatus | null> {
  const res = await authedFetch(connectorURL('/status'), { cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Status request failed (${res.status})`);
  const b = (await res.json()) as Partial<ConnectorStatus>;
  if (b.enabled !== true) return null;
  return {
    enabled: true,
    public: b.public === true,
    address: typeof b.address === 'string' && /^https:\/\//.test(b.address) ? b.address : '',
    connectedApps: typeof b.connectedApps === 'number' ? b.connectedApps : 0,
    links: b.links ?? [],
  };
}

/** MM209: Stop on the AI app banner ends this tab's link at once. True when the API ended it. */
export async function stopConnectorLink(linkId: string): Promise<boolean> {
  const res = await authedFetch(connectorURL('/stop'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ linkId }),
  });
  return res.ok;
}

export async function postConnectorResult(result: ConnectorResult): Promise<boolean> {
  const res = await authedFetch(connectorURL('/result'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(result),
  });
  return res.ok;
}
