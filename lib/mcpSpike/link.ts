/**
 * MM184: the Darkroom agent spike's link from this tab to the API (design doc
 * `docs/design/DARKROOM_AGENT_MCP.md` §3, private docs repo). An outside AI app (Claude, ChatGPT)
 * calls the API's MCP endpoint; the API sends the command down this tab's server-sent-event
 * stream (`GET /api/mcp-spike/link`), the tab answers with `POST /api/mcp-spike/result`.
 *
 * - `read`  → the digest Medi sends as context (`get_project`).
 * - `edits` → `applyAssistantOps` once: the op list is validated by the same schema as Medi's,
 *             lands all-or-nothing as one undo step labelled `Agent|<summary>`, and the autosave
 *             saves it like any other edit. A refusal (locked track, a drag in progress, a bad op)
 *             goes back to the AI app as text it can read.
 *
 * One tab per project: when another tab links the same project the API sends `replaced` and this
 * link stops. Any other drop reconnects with backoff. 404 means the spike is off for this caller.
 */
import { authedFetch } from '@/lib/auth/authedFetch';
import { readSSEStream } from '@/lib/sse/parse';
import { studioStateDigest, type StudioCopilotState } from '@/lib/assistant/adapters/studio';
import { AGENT_HISTORY_PREFIX, type StudioAssistantApplyResult } from '@/lib/studioStore';
import { mcpSpikeURL, postMcpSpikeResult, type McpSpikeResult } from './api';

/** The API's cap on a digest it relays (`internal/assistant` MaxDigestBytes, 24 KiB). */
export const MCP_SPIKE_DIGEST_MAX_BYTES = 24 * 1024;
const RETRY_MIN_MS = 1_000;
const RETRY_MAX_MS = 30_000;

export type McpSpikeLinkState =
  | { kind: 'connecting' }
  | { kind: 'linked'; linkId: string }
  | { kind: 'retrying'; inMs: number }
  /** Another tab linked this project; this one stopped. */
  | { kind: 'replaced' }
  /** 404: the spike is off for this caller. */
  | { kind: 'off' }
  | { kind: 'error'; message: string };

/** What the link reads from the Darkroom store, at call time. */
export interface McpSpikeStoreState extends Pick<StudioCopilotState, 'project' | 'assets' | 'playhead' | 'selectedClipIds'> {
  applyAssistantOps: (
    summary: string,
    ops: unknown,
    opts?: { signedIn?: boolean; captionWordEdit?: boolean; historyPrefix?: typeof AGENT_HISTORY_PREFIX },
  ) => StudioAssistantApplyResult;
}

export interface McpSpikeStore {
  getState: () => McpSpikeStoreState;
}

export type McpSpikeCommand =
  | { type: 'linked'; linkId: string; projectId: string }
  | { type: 'read'; callId: string }
  | { type: 'edits'; callId: string; summary: string; ops: unknown }
  | { type: 'replaced' };

/** One SSE record → a command, or null for anything this tab does not understand. */
export function parseMcpSpikeCommand(data: string): McpSpikeCommand | null {
  let v: unknown;
  try {
    v = JSON.parse(data);
  } catch {
    return null;
  }
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const str = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : '');
  switch (o.type) {
    case 'linked':
      return str('linkId') ? { type: 'linked', linkId: str('linkId'), projectId: str('projectId') } : null;
    case 'read':
      return str('callId') ? { type: 'read', callId: str('callId') } : null;
    case 'edits':
      return str('callId') ? { type: 'edits', callId: str('callId'), summary: str('summary'), ops: o.ops } : null;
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

export interface McpSpikeCommandContext {
  projectId: string;
  linkId: string;
  store: McpSpikeStore;
  /** The plan's per-word caption editor (Medi's `set_caption_words`); the spike's tools never send it. */
  captionWordEdit?: () => boolean;
}

/**
 * The tab's answer to a `read` or `edits` command, or null for any other command. Pure apart from
 * the store write an `edits` command makes (one undo entry, or nothing on a refusal).
 */
export function answerMcpSpikeCommand(cmd: McpSpikeCommand, ctx: McpSpikeCommandContext): McpSpikeResult | null {
  if (cmd.type !== 'read' && cmd.type !== 'edits') return null;
  const base = { linkId: ctx.linkId, callId: cmd.callId };
  const s = ctx.store.getState();
  if (!s.project || s.project.id !== ctx.projectId) {
    return { ...base, applied: false, errors: ['the linked project is no longer open in this tab'] };
  }
  if (cmd.type === 'read') {
    return { ...base, applied: true, errors: [], digest: clipUtf8(studioStateDigest(s), MCP_SPIKE_DIGEST_MAX_BYTES) };
  }
  const res = s.applyAssistantOps(cmd.summary || 'Edit', cmd.ops, {
    signedIn: true, // the spike is operator-only, and operators are signed in
    captionWordEdit: ctx.captionWordEdit?.() ?? false,
    historyPrefix: AGENT_HISTORY_PREFIX,
  });
  return res.ok ? { ...base, applied: true, errors: [] } : { ...base, applied: false, errors: res.errors.length ? res.errors : [res.reason] };
}

export interface McpSpikeLinkOptions {
  projectId: string;
  store: McpSpikeStore;
  signal: AbortSignal;
  captionWordEdit?: () => boolean;
  onState?: (s: McpSpikeLinkState) => void;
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
 * the spike is off. Commands are answered one at a time, in order.
 */
export async function runMcpSpikeLink(opts: McpSpikeLinkOptions): Promise<void> {
  const { signal } = opts;
  const sleep = opts.sleep ?? abortableSleep;
  const emit = (s: McpSpikeLinkState) => {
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

async function linkOnce(opts: McpSpikeLinkOptions, emit: (s: McpSpikeLinkState) => void, onLinked: () => void): Promise<StreamEnd> {
  const { signal, projectId } = opts;
  let res: Response;
  try {
    res = await authedFetch(mcpSpikeURL(`/link?projectId=${encodeURIComponent(projectId)}`), {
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
      const cmd = parseMcpSpikeCommand(data);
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
        const result = answerMcpSpikeCommand(cmd, ctx);
        if (result) await postMcpSpikeResult(result).catch(() => false);
      });
    });
  } catch {
    // A dropped connection or an abort; the loop decides which.
  }
  await queue;
  return replaced ? 'replaced' : 'dropped';
}
