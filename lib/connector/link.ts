/**
 * MM208 (from the MM184 spike): the AI app connector's link from this tab to the API (design doc
 * `docs/design/DARKROOM_AGENT_MCP.md` §3, private docs repo). A connected AI app (Claude, ChatGPT)
 * calls the API's MCP endpoint; the API sends the command down this tab's server-sent-event
 * stream (`GET /api/connector/link`), the tab answers with `POST /api/connector/result`.
 *
 * - `read`  → the digest Medi sends as context (`get_project`), or with `view: "transcript"` the
 *             captions as a transcript (`get_transcript`, MM209).
 * - `edits` → `applyAssistantOps` once: the op list is validated by the same schema as Medi's,
 *             lands all-or-nothing as one undo step labelled with the app's name (MM209 decision 2),
 *             and the autosave saves it like any other edit. A refusal (locked track, a drag in
 *             progress, a bad op) goes back to the AI app as text it can read.
 * - `plan`  → numbered steps for the "an AI app is editing" banner (`propose_plan`); changes nothing.
 * - `stopped` → the user pressed Stop (MM209 decision 3): this link ends and does not reconnect.
 *
 * Every command names its tool, the tool's group and the app (claude | chatgpt | other); the
 * banner's activity list and `connector_call` read them.
 *
 * One tab per project: when another tab links the same project the API sends `replaced` and this
 * link stops. Any other drop reconnects with backoff. 404 means the connector is off for this caller.
 */
import { authedFetch } from '@/lib/auth/authedFetch';
import { readSSEStream } from '@/lib/sse/parse';
import { studioStateDigest, type StudioCopilotState } from '@/lib/assistant/adapters/studio';
import { AGENT_HISTORY_PREFIX, type AgentHistoryPrefix, type StudioAssistantApplyResult } from '@/lib/studioStore';
import type { StudioCaptionCue, StudioProject } from '@/lib/studioTypes';
import { connectorURL, postConnectorResult, type ConnectorApp, type ConnectorResult } from './api';
import { isConnectorApp, isToolGroup, type ConnectorToolGroup } from './activity';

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
  /** MM209: the user pressed Stop; nothing reconnects until they let apps work here again. */
  | { kind: 'stopped' }
  /** 404: the connector is off for this caller. */
  | { kind: 'off' }
  | { kind: 'error'; message: string };

/** What the link reads from the Darkroom store, at call time. */
export interface ConnectorStoreState extends Pick<StudioCopilotState, 'project' | 'assets' | 'playhead' | 'selectedClipIds'> {
  applyAssistantOps: (
    summary: string,
    ops: unknown,
    opts?: { signedIn?: boolean; captionWordEdit?: boolean; historyPrefix?: AgentHistoryPrefix },
  ) => StudioAssistantApplyResult;
}

export interface ConnectorStore {
  getState: () => ConnectorStoreState;
}

/** What every tool command carries besides its own fields (MM209). */
export interface ConnectorCallMeta {
  callId: string;
  tool: string;
  group: ConnectorToolGroup;
  app: ConnectorApp;
}

export type ConnectorCommand =
  | { type: 'linked'; linkId: string; projectId: string }
  | ({ type: 'read'; view: 'project' | 'transcript'; fromSeconds?: number; toSeconds?: number } & ConnectorCallMeta)
  | ({ type: 'edits'; summary: string; ops: unknown } & ConnectorCallMeta)
  | ({ type: 'plan'; title: string; steps: string[] } & ConnectorCallMeta)
  | { type: 'replaced' }
  | { type: 'stopped' };

/** The step label in the undo history: `Agent|<app>|s:<summary>` or `Agent|<app>|t:<tool>`. */
export function connectorHistoryPrefix(app: ConnectorApp, kind: 's' | 't'): AgentHistoryPrefix {
  return `${AGENT_HISTORY_PREFIX}${app}|${kind}:`;
}

/** Splits a stored undo label back into the app and what the step names (null for any other label). */
export function parseConnectorHistoryLabel(label: string): { app: ConnectorApp; summary?: string; tool?: string } | null {
  if (!label.startsWith(AGENT_HISTORY_PREFIX)) return null;
  const rest = label.slice(AGENT_HISTORY_PREFIX.length);
  const m = /^(claude|chatgpt|other)\|([st]):([\s\S]*)$/.exec(rest);
  // A label from before MM209 (`Agent|Add text "Hi"`): an unnamed app with its summary.
  if (!m) return { app: 'other', summary: rest };
  const app = m[1] as ConnectorApp;
  return m[2] === 's' ? { app, summary: m[3] } : { app, tool: m[3] };
}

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
  const num = (k: string) => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? (o[k] as number) : undefined);
  // The MCP tool that sent the command, its group and the app (MM208/MM209: the API names them;
  // anything that is not a plain identifier or a known value never reaches analytics or the UI).
  const meta = (fallbackTool: string, fallbackGroup: ConnectorToolGroup): ConnectorCallMeta => ({
    callId: str('callId'),
    tool: /^[a-z][a-z0-9_]{0,63}$/.test(str('tool')) ? str('tool') : fallbackTool,
    group: isToolGroup(o.group) ? o.group : fallbackGroup,
    app: isConnectorApp(o.app) ? o.app : 'other',
  });
  switch (o.type) {
    case 'linked':
      return str('linkId') ? { type: 'linked', linkId: str('linkId'), projectId: str('projectId') } : null;
    case 'read':
      if (!str('callId')) return null;
      return o.view === 'transcript'
        ? { type: 'read', view: 'transcript', fromSeconds: num('fromSeconds'), toSeconds: num('toSeconds'), ...meta('get_transcript', 'read') }
        : { type: 'read', view: 'project', ...meta('get_project', 'read') };
    case 'edits':
      return str('callId') ? { type: 'edits', summary: str('summary'), ops: o.ops, ...meta('edit', 'cut') } : null;
    case 'plan': {
      if (!str('callId') || !Array.isArray(o.steps)) return null;
      const steps = o.steps.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.slice(0, 200)).slice(0, 12);
      return steps.length ? { type: 'plan', title: str('title').slice(0, 80), steps, ...meta('propose_plan', 'plan') } : null;
    }
    case 'replaced':
      return { type: 'replaced' };
    case 'stopped':
      return { type: 'stopped' };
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
  /** The plan's per-word caption editor (Medi's `set_caption_words`). */
  captionWordEdit?: () => boolean;
  /**
   * MM209: the user pressed Stop. From that moment the tab answers every command with this
   * refusal, before the API has even ended the link.
   */
  stopped?: () => boolean;
}

/** What a command gets once the user has pressed Stop (the model reads it). */
export const STOPPED_REFUSAL = 'the user pressed Stop in Darkroom; AI app access to this tab has ended';

/** The most characters a transcript answer carries (the API's digest cap applies on top). */
export const TRANSCRIPT_MAX_CHARS = 20_000;

const sec = (n: number) => n.toFixed(2);

/**
 * `get_transcript` (MM209): the captions as lines the model can cut from, each cue's id, times and
 * text, and for word-timed cues each word's position and times. Only cues that overlap the window.
 * When it does not fit, it says where it stopped so the model can ask for the rest.
 */
export function studioTranscript(captions: readonly StudioCaptionCue[], fromSeconds?: number, toSeconds?: number): string {
  if (!captions.length) return 'This project has no captions. Ask the user to press Generate captions on the caption lane in Darkroom (one AI job), then read the transcript again.';
  const cues = [...captions]
    .sort((a, b) => a.startSeconds - b.startSeconds)
    .filter((c) => (fromSeconds === undefined || c.endSeconds > fromSeconds) && (toSeconds === undefined || c.startSeconds < toSeconds));
  if (!cues.length) return 'No captions in that time range.';
  const lines: string[] = [];
  let used = 0;
  for (const c of cues) {
    const words = c.words?.length ? ` | words: ${c.words.map((w, i) => `${i}:${w.text}@${sec(w.startSeconds)}-${sec(w.endSeconds)}`).join(' ')}` : '';
    const line = `cue ${c.id} ${sec(c.startSeconds)}-${sec(c.endSeconds)}: ${c.text.replace(/\s+/g, ' ').trim()}${words}`;
    if (used + line.length + 1 > TRANSCRIPT_MAX_CHARS) {
      lines.push(`[cut here: ${cues.length - lines.length} more cues from ${sec(c.startSeconds)} s; call get_transcript with fromSeconds ${sec(c.startSeconds)}]`);
      break;
    }
    lines.push(line);
    used += line.length + 1;
  }
  return lines.join('\n');
}

/**
 * The tab's answer to a `read` or `edits` command, or null for any other command. Pure apart from
 * the store write an `edits` command makes (one undo entry, or nothing on a refusal).
 */
export function answerConnectorCommand(cmd: ConnectorCommand, ctx: ConnectorCommandContext): ConnectorResult | null {
  return answerWithTouched(cmd, ctx)?.result ?? null;
}

/** The answer plus, for an applied edit, the clips it changed (the banner's highlight) and the document it made. */
export function answerWithTouched(
  cmd: ConnectorCommand,
  ctx: ConnectorCommandContext,
): { result: ConnectorResult; touched: string[]; after?: StudioProject } | null {
  if (cmd.type !== 'read' && cmd.type !== 'edits' && cmd.type !== 'plan') return null;
  const base = { linkId: ctx.linkId, callId: cmd.callId };
  if (ctx.stopped?.()) return { result: { ...base, applied: false, errors: [STOPPED_REFUSAL] }, touched: [] };
  const s = ctx.store.getState();
  if (!s.project || s.project.id !== ctx.projectId) {
    return { result: { ...base, applied: false, errors: ['the linked project is no longer open in this tab'] }, touched: [] };
  }
  if (cmd.type === 'plan') return { result: { ...base, applied: true, errors: [] }, touched: [] };
  if (cmd.type === 'read') {
    const text = cmd.view === 'transcript' ? studioTranscript(s.project.captions ?? [], cmd.fromSeconds, cmd.toSeconds) : studioStateDigest(s);
    return { result: { ...base, applied: true, errors: [], digest: clipUtf8(text, CONNECTOR_DIGEST_MAX_BYTES) }, touched: [] };
  }
  const summary = cmd.summary.trim();
  const res = s.applyAssistantOps(summary || cmd.tool, cmd.ops, {
    signedIn: true, // only a signed-in account can link a tab (the API's requireUser)
    captionWordEdit: ctx.captionWordEdit?.() ?? false,
    historyPrefix: connectorHistoryPrefix(cmd.app, summary ? 's' : 't'),
  });
  return res.ok
    ? { result: { ...base, applied: true, errors: [] }, touched: res.touched, after: res.project }
    : { result: { ...base, applied: false, errors: res.errors.length ? res.errors : [res.reason] }, touched: [] };
}

export interface ConnectorLinkOptions {
  projectId: string;
  store: ConnectorStore;
  signal: AbortSignal;
  captionWordEdit?: () => boolean;
  /** MM209: true once the user pressed Stop (every command is refused from then on). */
  stopped?: () => boolean;
  onState?: (s: ConnectorLinkState) => void;
  /**
   * Called once per answered tool call with the tool's fixed name, its group, the app and how the
   * tab answered (ok, or refused when the tab said no). The `connector_call` analytics event and
   * the banner's activity list: never the arguments, the project or the result. `label` and
   * `after` are the undo step an applied edit made; `touched` the clips it changed.
   */
  onCall?: (call: {
    tool: string;
    group: ConnectorToolGroup;
    app: ConnectorApp;
    outcome: 'ok' | 'refused' | 'error';
    kind: 'read' | 'edits' | 'plan';
    label?: string;
    touched?: string[];
    after?: StudioProject;
  }) => void;
  /** MM209: a `propose_plan` reached the tab. */
  onPlan?: (plan: { title: string; steps: string[]; app: ConnectorApp }) => void;
  /** The project's name, sent in a header (never the query) for `list_projects`. */
  projectName?: () => string;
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

type StreamEnd = 'dropped' | 'replaced' | 'stopped' | 'off' | { error: string };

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
    if (end === 'replaced' || end === 'stopped' || end === 'off') {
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
    const headers: Record<string, string> = { Accept: 'text/event-stream' };
    const name = opts.projectName?.().trim();
    if (name) headers['X-MM-Project-Name'] = encodeURIComponent(name.slice(0, 120));
    res = await authedFetch(connectorURL(`/link?projectId=${encodeURIComponent(projectId)}`), {
      headers,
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
  let ended: 'replaced' | 'stopped' | null = null;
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
      if (cmd.type === 'replaced' || cmd.type === 'stopped') {
        ended = cmd.type;
        return;
      }
      if (!linkId || ended) return;
      const ctx = { projectId, linkId, store: opts.store, captionWordEdit: opts.captionWordEdit, stopped: opts.stopped };
      queue = queue.then(async () => {
        const answered = answerWithTouched(cmd, ctx);
        if (!answered) return;
        const { result, touched, after } = answered;
        if (cmd.type === 'plan' && result.applied) opts.onPlan?.({ title: cmd.title, steps: cmd.steps, app: cmd.app });
        const delivered = await postConnectorResult(result).catch(() => false);
        if (cmd.type === 'read' || cmd.type === 'edits' || cmd.type === 'plan') {
          opts.onCall?.({
            tool: cmd.tool,
            group: cmd.group,
            app: cmd.app,
            kind: cmd.type,
            outcome: !delivered ? 'error' : result.applied ? 'ok' : 'refused',
            label: cmd.type === 'edits' ? cmd.summary.trim() || undefined : undefined,
            touched: cmd.type === 'edits' && result.applied ? touched : undefined,
            after,
          });
        }
      });
    });
  } catch {
    // A dropped connection or an abort; the loop decides which.
  }
  await queue;
  return ended ?? 'dropped';
}
