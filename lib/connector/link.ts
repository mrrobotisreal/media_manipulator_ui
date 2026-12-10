/**
 * MM208 (from the MM184 spike): the AI app connector's link from this tab to the API (design doc
 * `docs/design/DARKROOM_AGENT_MCP.md` §3, private docs repo). A connected AI app (Claude, ChatGPT)
 * calls the API's MCP endpoint; the API sends the command down this tab's server-sent-event
 * stream (`GET /api/connector/link`), the tab answers with `POST /api/connector/result`.
 *
 * - `read`  → the digest Medi sends as context (`get_project`).
 * - `edits` → `applyAssistantOps` once: the op list is validated by the same schema as Medi's,
 *             lands all-or-nothing as one undo step labelled `Agent|<summary>`, and the autosave
 *             saves it like any other edit. A refusal (locked track, a drag in progress, a bad op)
 *             goes back to the AI app as text it can read.
 *
 * One tab per project: when another tab links the same project the API sends `replaced` and this
 * link stops. Any other drop reconnects with backoff. 404 means the connector is off for this caller.
 */
import { authedFetch } from '@/lib/auth/authedFetch';
import { readSSEStream } from '@/lib/sse/parse';
import { studioStateDigest, type StudioCopilotState } from '@/lib/assistant/adapters/studio';
import { AGENT_HISTORY_PREFIX, type StudioAssistantApplyResult } from '@/lib/studioStore';
import { connectorURL, postConnectorResult, type ConnectorResult } from './api';

/** The API's cap on a digest it relays (`internal/assistant` MaxDigestBytes, 24 KiB). */
export const CONNECTOR_DIGEST_MAX_BYTES = 24 * 1024;
const RETRY_MIN_MS = 1_000;
const RETRY_MAX_MS = 30_000;

export type ConnectorLinkState =
  | { kind: 'connecting' }
  | { kind: 'linked'; linkId: string }
  | { kind: 'retrying'; inMs: number }
  /** Another tab linked this project; this one stopped. */
  | { kind: 'replaced' }
  /** 404: the connector is off for this caller. */
  | { kind: 'off' }
  | { kind: 'error'; message: string };

/** What the link reads from the Darkroom store, at call time. */
export interface ConnectorStoreState extends Pick<StudioCopilotState, 'project' | 'assets' | 'playhead' | 'selectedClipIds'> {
  applyAssistantOps: (
    summary: string,
    ops: unknown,
    opts?: { signedIn?: boolean; captionWordEdit?: boolean; historyPrefix?: typeof AGENT_HISTORY_PREFIX },
  ) => StudioAssistantApplyResult;
}

export interface ConnectorStore {
  getState: () => ConnectorStoreState;
}

export type ConnectorCommand =
  | { type: 'linked'; linkId: string; projectId: string }
  | { type: 'read'; callId: string; tool: string }
  | { type: 'edits'; callId: string; summary: string; ops: unknown; tool: string }
  | { type: 'replaced' };

/** One SSE record → a command, or null for anything this tab does not understand. */
export function parseConnectorCommand(data: string): ConnectorCommand | null {
  let v: unknown;
  try {
    v = JSON.parse(data);
  } catch {
    return null;
  }
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const str = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : '');
  // The MCP tool that sent the command (MM208: the API names it; older APIs did not).
  const tool = (fallback: string) => (/^[a-z][a-z0-9_]{0,63}$/.test(str('tool')) ? str('tool') : fallback);
  switch (o.type) {
    case 'linked':
      return str('linkId') ? { type: 'linked', linkId: str('linkId'), projectId: str('projectId') } : null;
    case 'read':
      return str('callId') ? { type: 'read', callId: str('callId'), tool: tool('get_project') } : null;
    case 'edits':
      return str('callId') ? { type: 'edits', callId: str('callId'), summary: str('summary'), ops: o.ops, tool: tool('add_text') } : null;
    case 'replaced':
      return { type: 'replaced' };
    default:
      return null;
  }
}

/** Clip to at most `maxBytes` of UTF-8 without splitting a character. */
export function clipUtf8(s: string, maxBytes: number): string {
  const enc = new TextEncoder();
  if (enc.encode(s).length <= maxBytes) return s;
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (enc.encode(s.slice(0, mid)).length <= maxBytes) lo = mid;
    else hi = mid - 1;
  }
  const out = s.slice(0, lo);
  return /[\uD800-\uDBFF]$/.test(out) ? out.slice(0, -1) : out;
}

export interface ConnectorCommandContext {
  projectId: string;
  linkId: string;
  store: ConnectorStore;
  /** The plan's per-word caption editor (Medi's `set_caption_words`); today's tools never send it. */
  captionWordEdit?: () => boolean;
}

/**
 * The tab's answer to a `read` or `edits` command, or null for any other command. Pure apart from
 * the store write an `edits` command makes (one undo entry, or nothing on a refusal).
 */
export function answerConnectorCommand(cmd: ConnectorCommand, ctx: ConnectorCommandContext): ConnectorResult | null {
  if (cmd.type !== 'read' && cmd.type !== 'edits') return null;
  const base = { linkId: ctx.linkId, callId: cmd.callId };
  const s = ctx.store.getState();
  if (!s.project || s.project.id !== ctx.projectId) {
    return { ...base, applied: false, errors: ['the linked project is no longer open in this tab'] };
  }
  if (cmd.type === 'read') {
    return { ...base, applied: true, errors: [], digest: clipUtf8(studioStateDigest(s), CONNECTOR_DIGEST_MAX_BYTES) };
  }
  const res = s.applyAssistantOps(cmd.summary || 'Edit', cmd.ops, {
    signedIn: true, // only a signed-in account can link a tab (the API's requireUser)
    captionWordEdit: ctx.captionWordEdit?.() ?? false,
    historyPrefix: AGENT_HISTORY_PREFIX,
  });
  return res.ok ? { ...base, applied: true, errors: [] } : { ...base, applied: false, errors: res.errors.length ? res.errors : [res.reason] };
}

export interface ConnectorLinkOptions {
  projectId: string;
  store: ConnectorStore;
  signal: AbortSignal;
  captionWordEdit?: () => boolean;
  onState?: (s: ConnectorLinkState) => void;
  /**
   * Called once per answered tool call with the tool's fixed name and how the tab answered
   * (ok, or refused when the tab said no). The `connector_call` analytics event: never the
   * arguments, the project or the result.
   */
  onCall?: (call: { tool: string; outcome: 'ok' | 'refused' | 'error' }) => void;
  /** Test seam: the wait between reconnects. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

const abortableSleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(t);
      resolve();
    }, { once: true });
  });

type StreamEnd = 'dropped' | 'replaced' | 'off' | { error: string };

/**
 * Keep this tab linked until `signal` aborts, another tab takes the project over, or the API says
 * the connector is off. Commands are answered one at a time, in order.
 */
export async function runConnectorLink(opts: ConnectorLinkOptions): Promise<void> {
  const { signal } = opts;
  const sleep = opts.sleep ?? abortableSleep;
  const emit = (s: ConnectorLinkState) => {
    if (!signal.aborted) opts.onState?.(s);
  };
  let wait = RETRY_MIN_MS;
  while (!signal.aborted) {
    emit({ kind: 'connecting' });
    const end = await linkOnce(opts, emit, () => {
      wait = RETRY_MIN_MS;
    });
    if (signal.aborted) return;
    if (end === 'replaced' || end === 'off') {
      emit({ kind: end });
      return;
    }
    if (typeof end === 'object') {
      emit({ kind: 'error', message: end.error });
      return;
    }
    emit({ kind: 'retrying', inMs: wait });
    await sleep(wait, signal);
    wait = Math.min(wait * 2, RETRY_MAX_MS);
  }
}

async function linkOnce(opts: ConnectorLinkOptions, emit: (s: ConnectorLinkState) => void, onLinked: () => void): Promise<StreamEnd> {
  const { signal, projectId } = opts;
  let res: Response;
  try {
    res = await authedFetch(connectorURL(`/link?projectId=${encodeURIComponent(projectId)}`), {
      headers: { Accept: 'text/event-stream' },
      cache: 'no-store',
      signal,
    });
  } catch {
    return 'dropped';
  }
  if (res.status === 404) return 'off';
  if (res.status === 400 || res.status === 429) {
    const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
    return { error: body?.message ?? body?.error ?? `The API refused the link (${res.status}).` };
  }
  if (!res.ok || !res.body) return 'dropped';

  let linkId = '';
  let replaced = false;
  let queue = Promise.resolve();
  try {
    await readSSEStream(res.body, (data) => {
      const cmd = parseConnectorCommand(data);
      if (!cmd) return;
      if (cmd.type === 'linked') {
        linkId = cmd.linkId;
        onLinked();
        emit({ kind: 'linked', linkId });
        return;
      }
      if (cmd.type === 'replaced') {
        replaced = true;
        return;
      }
      if (!linkId) return;
      const ctx = { projectId, linkId, store: opts.store, captionWordEdit: opts.captionWordEdit };
      queue = queue.then(async () => {
        const result = answerConnectorCommand(cmd, ctx);
        if (!result) return;
        const delivered = await postConnectorResult(result).catch(() => false);
        if (cmd.type === 'read' || cmd.type === 'edits') {
          opts.onCall?.({ tool: cmd.tool, outcome: !delivered ? 'error' : result.applied ? 'ok' : 'refused' });
        }
      });
    });
  } catch {
    // A dropped connection or an abort; the loop decides which.
  }
  await queue;
  return replaced ? 'replaced' : 'dropped';
}
