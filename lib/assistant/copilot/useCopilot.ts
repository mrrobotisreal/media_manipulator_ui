'use client';

/**
 * MM108: the copilot's conversation loop (design MEDI_ASSISTANT.md §5.2, §8.3), editor-agnostic.
 *
 *   send → (frame if allowed) → stream → `edits` → adapter.apply (ONE undo entry, all or nothing)
 *        → after `done {awaiting}` → editResult {applied, errors?, frameAfter?} (not charged)
 *        → the model confirms in a sentence or refines once (another single undo entry).
 *
 * MM210 "Build it" (editors with `adapter.builds`): a plan's steps run one after another, each a
 * message carrying `buildStep {index,total}` with a fresh digest, each ONE edit (one undo entry;
 * the API takes apply_edits away on the step's verify round). The build stops at the first step
 * that lands no edit (refused, discarded, answered with words only), at a stop, a limit or an
 * error, or when the user sends their own message. "Undo the whole build" walks the history back
 * to the state before the first step while the build's edits are still the newest steps.
 *
 * Frames: attached to a new message only when the adapter asks for it, the user left "Let Medi
 * see the preview" on, and the one-time disclosure is shown (sending a message with the notice
 * on screen acknowledges it); `frameAfter` on the verify loop under the same rule. Frames live in
 * memory for one request; nothing is stored. Analytics go through the caller's tracker (the
 * chromeless editors' consent-gated one).
 */
import * as React from 'react';

import { EVENTS } from '@/lib/analytics/events';
import type { AssistantActionKindProp, AssistantSurfaceProp, Tier } from '@/lib/analytics/events';
import { buildStepsBucket, undoBucket } from '@/lib/assistant/analytics';
import type { AssistantBuildOutcome, AssistantBuildStepsBucket } from '@/lib/analytics/events';
import { blobToBase64 } from '@/lib/assistant/frame';
import { metricsForBody, metricsFromBlob } from '@/lib/assistant/metrics';
import { useAssistantStream, type AssistantTrack } from '@/lib/assistant/useAssistantStream';
import type { StreamDeps } from '@/lib/assistant/stream';
import type { AssistantActionEvent, AssistantEditsEvent } from '@/schemas/assistant';

import { noteKeptCandidate, noteUndone } from './kept';
import { autoApplyEnabled, markNoticeSeen, noticeSeen, previewAllowed, setAutoApplyEnabled, setPreviewAllowed } from './preferences';
import type { CopilotAdapter, CopilotChangeLine, CopilotDiffLine, CopilotEditToken } from './types';

export interface AppliedEdit {
  callId: string;
  summary: string;
  token: CopilotEditToken;
  changes: string[];
  /** MM114: the batch reason, and the per-op lines (each with its own reason) the card lists. */
  reason?: string;
  lines?: CopilotChangeLine[];
  appliedAt: number;
  undone: boolean;
}

/** MM114: a batch waiting for Apply / Discard (auto-apply off). Nothing is in the document yet. */
export interface StagedEdit {
  callId: string;
  summary: string;
  reason?: string;
  ops: unknown;
  opCount: number;
  lines: CopilotDiffLine[];
  state: 'pending' | 'discarded';
}

/** An edit the adapter refused (nothing changed). Matched to its message by `callId`. */
export interface RejectedEdit {
  callId: string;
  errors: string[];
}

/** MM210: the most steps one build runs (the API's `MaxBuildSteps`). */
export const MAX_BUILD_STEPS = 20;

export type BuildStatus = 'running' | AssistantBuildOutcome;

/** MM210: what the panel shows of a build. `current` is the 1-based step running (or where it ended). */
export interface BuildView {
  total: number;
  current: number;
  done: number;
  status: BuildStatus;
  capped: boolean;
  undone: boolean;
  /** The last answer of a finished build (its card sits under it). */
  endKey: string | null;
}

interface BuildRun {
  messages: string[];
  index: number;
  phase: 'sending' | 'waiting' | 'over';
  sentCount: number;
  landed: boolean;
  discarded: boolean;
  tokens: CopilotEditToken[];
  callIds: string[];
  appliedAt: number[];
  capped: boolean;
}

interface PendingResult {
  callId: string;
  applied: boolean;
  errors?: string[];
  visual: boolean;
}

export interface UseCopilotOptions {
  adapter: CopilotAdapter;
  locale: string;
  track: AssistantTrack;
  tier: Tier;
  deps?: StreamDeps;
  now?: () => number;
  /** Wait for the preview to repaint after an edit before grabbing frameAfter. */
  waitForPaint?: () => Promise<void>;
}

const twoFrames = () =>
  new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame !== 'function') return resolve();
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 60)));
  });

export function useCopilot({ adapter, locale, track, tier, deps, now = Date.now, waitForPaint = twoFrames }: UseCopilotOptions) {
  const surface = adapter.surface as AssistantSurfaceProp;
  const adapterRef = React.useRef(adapter);
  React.useEffect(() => {
    adapterRef.current = adapter;
  }, [adapter]);

  const [applied, setApplied] = React.useState<AppliedEdit[]>([]);
  const [rejected, setRejected] = React.useState<RejectedEdit[]>([]);
  // The panel is client-only (loaded with ssr:false), so storage can be read on the first render.
  const [preview, setPreviewState] = React.useState(previewAllowed);
  const [notice, setNotice] = React.useState(() => !noticeSeen());

  const pending = React.useRef<PendingResult | null>(null);
  const autoApplyRef = React.useRef(autoApplyEnabled());
  const roundsThisTurn = React.useRef(0);
  // MM115: the last meters taken of the preview (at send, then after each edit): the next edit's "before".
  const lastMetrics = React.useRef<Record<string, number> | undefined>(undefined);
  const [tick, setTick] = React.useState(0);
  const stagedRef = React.useRef<StagedEdit[]>([]);

  const [staged, setStaged] = React.useState<StagedEdit[]>([]);
  const [autoApply, setAutoApplyState] = React.useState(autoApplyEnabled);
  React.useEffect(() => {
    stagedRef.current = staged;
  }, [staged]);

  const buildRef = React.useRef<BuildRun | null>(null);
  const [build, setBuild] = React.useState<BuildView | null>(null);

  /** Apply `ev` to the document now (one undo entry) and queue the editResult. */
  const applyNow = React.useCallback(
    (ev: AssistantEditsEvent): boolean => {
      const a = adapterRef.current;
      const res = a.apply(ev.summary, ev.ops);
      if (res.ok) {
        roundsThisTurn.current += 1;
        const round = (Math.min(2, roundsThisTurn.current) as 1 | 2);
        track(EVENTS.ASSISTANT_EDITS_APPLIED, { surface, op_count: Math.min(res.opCount, 99), op_kinds: res.opKinds.slice(0, 8).join(','), round });
        noteKeptCandidate(ev.callId, surface, track);
        const run = buildRef.current;
        // (`sending` too: a fast stream can deliver the step's edit before `send` resolves.)
        if (run && run.phase !== 'over' && !run.landed) {
          run.landed = true;
          run.tokens.push(res.token);
          run.callIds.push(ev.callId);
          run.appliedAt.push(now());
          setBuild((b) => (b ? { ...b, done: run.tokens.length } : b));
        }
        setApplied((l) => [...l, { callId: ev.callId, summary: ev.summary, token: res.token, changes: res.changes, ...(ev.reason ? { reason: ev.reason } : {}), ...(res.lines ? { lines: res.lines } : {}), appliedAt: now(), undone: false }]);
        pending.current = { callId: ev.callId, applied: true, visual: a.isVisual ? a.isVisual(ev.ops) : true };
      } else {
        track(EVENTS.ASSISTANT_EDITS_REJECTED, { surface, reason: res.reason });
        setRejected((l) => [...l, { callId: ev.callId, errors: res.errors }]);
        pending.current = { callId: ev.callId, applied: false, errors: res.errors.slice(0, 8), visual: false };
      }
      return res.ok;
    },
    [surface, track, now],
  );

  const onEdits = React.useCallback(
    (ev: AssistantEditsEvent) => {
      const a = adapterRef.current;
      // MM114: with auto-apply off the batch is staged as a diff card; nothing touches the document
      // until Apply. An adapter that cannot preview applies directly (the default path).
      if (!autoApplyRef.current && a.preview) {
        const dry = a.preview(ev.ops);
        if (!dry.ok) {
          track(EVENTS.ASSISTANT_EDITS_REJECTED, { surface, reason: dry.reason });
          setRejected((l) => [...l, { callId: ev.callId, errors: dry.errors }]);
          pending.current = { callId: ev.callId, applied: false, errors: dry.errors.slice(0, 8), visual: false };
          return;
        }
        const opCount = Array.isArray(ev.ops) ? ev.ops.length : dry.lines.length;
        setStaged((l) => [...l, { callId: ev.callId, summary: ev.summary, ...(ev.reason ? { reason: ev.reason } : {}), ops: ev.ops, opCount, lines: dry.lines, state: 'pending' }]);
        return;
      }
      applyNow(ev);
    },
    [surface, track, applyNow],
  );

  const chat = useAssistantStream({ surface: adapter.surface, locale, onEdits, track, deps });
  const messagesRef = React.useRef(chat.messages);
  React.useEffect(() => {
    messagesRef.current = chat.messages;
  }, [chat.messages]);
  const lastAssistant = [...chat.messages].reverse().find((m) => m.role === 'assistant');

  // A limit refusal shows the panel's limit card (until the next message) and is reported once.
  const lastError = lastAssistant?.status === 'error' ? lastAssistant.errorCode : null;
  const limitHit = lastError === 'limit';
  const seenLimitKey = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!limitHit || !lastAssistant || seenLimitKey.current === lastAssistant.key) return;
    seenLimitKey.current = lastAssistant.key;
    track(EVENTS.ASSISTANT_LIMIT_HIT, { surface, tier });
  }, [limitHit, lastAssistant, surface, tier, track]);

  // The verify loop: once the stream that carried the edit is done and the API awaits a result.
  React.useEffect(() => {
    const p = pending.current;
    if (!p || chat.streaming) return;
    const last = lastAssistant;
    if (!last || last.status !== 'complete' || !last.awaiting) {
      if (last && last.status !== 'streaming') pending.current = null;
      return;
    }
    pending.current = null;
    let alive = true;
    void (async () => {
      let frameAfter: { jpegBase64: string } | undefined;
      let metricsAfter: Record<string, number> | undefined;
      if (p.applied && p.visual && previewAllowed() && noticeSeen()) {
        try {
          await waitForPaint();
          const a = adapterRef.current;
          const blob = await a.captureFrame();
          if (blob) frameAfter = { jpegBase64: await blobToBase64(blob) };
          metricsAfter = metricsForBody(a.metrics ? a.metrics() : blob ? await metricsFromBlob(blob) : null);
        } catch {
          frameAfter = undefined;
        }
      }
      if (!alive) return;
      const metricsBefore = metricsAfter ? lastMetrics.current : undefined;
      if (metricsAfter) lastMetrics.current = metricsAfter;
      const run = buildRef.current;
      chat.continueEdit(
        {
          callId: p.callId,
          applied: p.applied,
          ...(p.errors?.length ? { errors: p.errors } : {}),
          ...(frameAfter ? { frameAfter } : {}),
          ...(metricsBefore && metricsAfter ? { metricsBefore, metricsAfter } : metricsAfter ? { metricsAfter } : {}),
        },
        'copilot',
        // A build step's verify round only confirms (the API offers no second edit).
        run && run.phase !== 'over' ? { index: run.index + 1, total: run.messages.length } : undefined,
      );
    })();
    return () => {
      alive = false;
    };
    // `tick` re-runs this when an edit lands after the stream already settled.
  }, [chat.streaming, chat, lastAssistant, tick, waitForPaint]);

  /** Apply a staged batch (the existing one-undo path), then report the result like any applied edit. */
  const applyStaged = React.useCallback(
    (callId: string) => {
      const st = stagedRef.current.find((x) => x.callId === callId && x.state === 'pending');
      if (!st) return;
      track(EVENTS.ASSISTANT_EDITS_STAGED_DECISION, { surface, decision: 'applied', op_count: Math.min(st.opCount, 99) });
      setStaged((l) => l.filter((x) => x.callId !== callId));
      applyNow({ type: 'edits', callId: st.callId, summary: st.summary, ...(st.reason ? { reason: st.reason } : {}), ops: st.ops });
      setTick((n) => n + 1);
    },
    [surface, track, applyNow],
  );
  const discardStaged = React.useCallback(
    (callId: string) => {
      const st = stagedRef.current.find((x) => x.callId === callId && x.state === 'pending');
      if (!st) return;
      track(EVENTS.ASSISTANT_EDITS_STAGED_DECISION, { surface, decision: 'discarded', op_count: Math.min(st.opCount, 99) });
      setStaged((l) => l.map((x) => (x.callId === callId ? { ...x, state: 'discarded' as const } : x)));
      if (buildRef.current && buildRef.current.phase !== 'over') buildRef.current.discarded = true;
      pending.current = { callId, applied: false, errors: ['user discarded'], visual: false };
      setTick((n) => n + 1);
    },
    [surface, track],
  );
  const setAutoApply = React.useCallback(
    (on: boolean) => {
      setAutoApplyEnabled(on);
      autoApplyRef.current = on;
      setAutoApplyState(on);
      track(EVENTS.ASSISTANT_AUTO_APPLY_TOGGLED, { surface, enabled: on });
    },
    [surface, track],
  );

  const finishBuild = React.useCallback(
    (outcome: AssistantBuildOutcome, endKey: string | null) => {
      const run = buildRef.current;
      if (!run || run.phase === 'over') return;
      run.phase = 'over';
      const done = run.tokens.length;
      track(EVENTS.ASSISTANT_BUILD_COMPLETED, {
        surface,
        steps_bucket: buildStepsBucket(run.messages.length) as Exclude<AssistantBuildStepsBucket, '0'>,
        done_bucket: buildStepsBucket(done),
        outcome,
      });
      // Stopped by the user's own message: the card stays under the step's last answer.
      const key = endKey ?? [...messagesRef.current].reverse().find((m) => m.role === 'assistant')?.key ?? null;
      setBuild((b) => (b ? { ...b, status: outcome, done, current: Math.min(run.index + 1, run.messages.length), endKey: key } : b));
    },
    [surface, track],
  );

  const send = React.useCallback(
    async (text: string, opts: { plan?: boolean; buildStep?: { index: number; total: number } } = {}): Promise<boolean> => {
      if (!text.trim() || chat.streaming) return false;
      // The user's own message ends a running build where it is.
      if (!opts.buildStep && buildRef.current && buildRef.current.phase !== 'over') finishBuild('stopped', null);
      const a = adapterRef.current;
      roundsThisTurn.current = 0;
      setStaged((l) => l.filter((x) => x.state === 'discarded'));
      let frame: { jpegBase64: string } | undefined;
      let metrics: Record<string, number> | undefined;
      lastMetrics.current = undefined;
      const mayFrame = a.frameOnMessage && previewAllowed();
      if (mayFrame && !noticeSeen()) {
        markNoticeSeen();
        setNotice(false);
      }
      // Meters ride along wherever the preview may be read: with the frame, or (Motion, whose frame
      // goes only on the verify round) once the disclosure has been acknowledged.
      if (mayFrame || (previewAllowed() && noticeSeen())) {
        try {
          const blob = mayFrame || !a.metrics ? await a.captureFrame() : null;
          if (mayFrame && blob) frame = { jpegBase64: await blobToBase64(blob) };
          metrics = metricsForBody(a.metrics ? a.metrics() : blob ? await metricsFromBlob(blob) : null);
        } catch {
          frame = undefined;
        }
      }
      lastMetrics.current = metrics;
      const pid = a.projectId();
      const ok = chat.send(text, {
        plan: !!opts.plan,
        ...(opts.buildStep ? { buildStep: opts.buildStep } : {}),
        context: { digest: a.digest(), ...(pid ? { projectId: pid } : {}), ...(metrics ? { metrics } : {}) },
        ...(frame ? { frame } : {}),
      });
      setTick((n) => n + 1);
      return ok;
    },
    [chat, finishBuild],
  );
  const sendRef = React.useRef(send);
  React.useEffect(() => {
    sendRef.current = send;
  }, [send]);

  /** Send step `run.index` of the build (a fresh digest and frame, like any message). */
  const sendStep = React.useCallback(
    (run: BuildRun) => {
      run.phase = 'sending';
      run.landed = false;
      run.discarded = false;
      run.sentCount = messagesRef.current.length;
      setBuild((b) => (b ? { ...b, current: run.index + 1 } : b));
      void sendRef.current(run.messages[run.index], { buildStep: { index: run.index + 1, total: run.messages.length } }).then((ok) => {
        if (buildRef.current !== run || run.phase !== 'sending') return;
        if (!ok) return finishBuild('stopped', null);
        run.phase = 'waiting';
        setTick((n) => n + 1);
      });
    },
    [finishBuild],
  );

  /**
   * MM210 "Build it": run `stepMessages` (the plan's steps, already worded as messages) one by one.
   * `capped`: the plan was longer and the build runs only what today's edits allow.
   */
  const startBuild = React.useCallback(
    (stepMessages: string[], opts: { capped?: boolean } = {}): boolean => {
      const a = adapterRef.current;
      const msgs = stepMessages.filter((m) => m.trim()).slice(0, MAX_BUILD_STEPS);
      if (!a.builds || !msgs.length || chat.streaming || (buildRef.current && buildRef.current.phase !== 'over')) return false;
      const run: BuildRun = { messages: msgs, index: 0, phase: 'sending', sentCount: 0, landed: false, discarded: false, tokens: [], callIds: [], appliedAt: [], capped: !!opts.capped || stepMessages.length > msgs.length };
      buildRef.current = run;
      setBuild({ total: msgs.length, current: 1, done: 0, status: 'running', capped: run.capped, undone: false, endKey: null });
      track(EVENTS.ASSISTANT_BUILD_STARTED, {
        surface,
        steps_bucket: buildStepsBucket(msgs.length) as Exclude<AssistantBuildStepsBucket, '0'>,
        capped: run.capped,
        auto_apply: autoApplyRef.current,
      });
      sendStep(run);
      return true;
    },
    [chat.streaming, sendStep, surface, track],
  );

  // A step's turn is over (its verify round included): next step, or the build ends here.
  const turnSettled = !chat.streaming && !!lastAssistant && lastAssistant.status !== 'streaming' && !(lastAssistant.status === 'complete' && lastAssistant.awaiting);
  React.useEffect(() => {
    const run = buildRef.current;
    if (!run || run.phase !== 'waiting' || !turnSettled || !lastAssistant) return;
    if (chat.messages.length <= run.sentCount || chat.messages.indexOf(lastAssistant) < run.sentCount) return;
    if (pending.current || stagedRef.current.some((x) => x.state === 'pending')) return;
    if (lastAssistant.status === 'stopped') return finishBuild('stopped', lastAssistant.key);
    if (lastAssistant.status === 'error') return finishBuild(lastAssistant.errorCode === 'limit' ? 'limit' : 'error', lastAssistant.key);
    if (!run.landed) return finishBuild(run.discarded ? 'discarded' : 'step_failed', lastAssistant.key);
    if (run.index + 1 >= run.messages.length) return finishBuild('completed', lastAssistant.key);
    run.index += 1;
    sendStep(run);
  }, [turnSettled, lastAssistant, chat.messages, finishBuild, sendStep, tick]);

  /** Whether "Undo the whole build" can act now (the build's edits are still the newest steps). */
  const canUndoBuild = (): boolean => {
    const run = buildRef.current;
    const a = adapterRef.current;
    return !!run && run.phase === 'over' && !build?.undone && run.tokens.length > 0 && !!a.canUndoChain?.(run.tokens);
  };
  const undoBuild = React.useCallback((): boolean => {
    const run = buildRef.current;
    const a = adapterRef.current;
    if (!run || run.phase !== 'over' || !run.tokens.length || !a.undoChain?.(run.tokens)) return false;
    const ids = new Set(run.callIds);
    run.callIds.forEach((id, i) => {
      track(EVENTS.ASSISTANT_EDITS_UNDONE, { surface, within_seconds_bucket: undoBucket(now() - run.appliedAt[i]) });
      noteUndone(id);
    });
    setApplied((l) => l.map((x) => (ids.has(x.callId) ? { ...x, undone: true } : x)));
    setBuild((b) => (b ? { ...b, undone: true } : b));
    return true;
  }, [surface, track, now]);

  const undo = React.useCallback(
    (edit: AppliedEdit): boolean => {
      if (edit.undone || !adapterRef.current.undo(edit.token)) return false;
      track(EVENTS.ASSISTANT_EDITS_UNDONE, { surface, within_seconds_bucket: undoBucket(now() - edit.appliedAt) });
      noteUndone(edit.callId);
      setApplied((l) => l.map((x) => (x === edit ? { ...x, undone: true } : x)));
      return true;
    },
    [surface, track, now],
  );

  const runAction = React.useCallback(
    async (a: AssistantActionEvent): Promise<boolean> => {
      const handler = adapterRef.current.suggest[a.kind];
      if (!handler) return false;
      track(EVENTS.ASSISTANT_ACTION_CLICKED, { surface, kind: a.kind as AssistantActionKindProp });
      await handler(a.params ?? {});
      return true;
    },
    [surface, track],
  );

  const setPreview = React.useCallback((on: boolean) => {
    setPreviewAllowed(on);
    setPreviewState(on);
  }, []);
  const dismissNotice = React.useCallback(() => {
    markNoticeSeen();
    setNotice(false);
  }, []);
  const reset = React.useCallback(() => {
    if (buildRef.current && buildRef.current.phase !== 'over') finishBuild('stopped', null);
    buildRef.current = null;
    setBuild(null);
    chat.reset();
    pending.current = null;
    setApplied([]);
    setRejected([]);
    setStaged([]);
  }, [chat, finishBuild]);

  return {
    messages: chat.messages,
    streaming: chat.streaming,
    stop: chat.stop,
    send,
    reset,
    applied,
    rejected,
    staged,
    autoApply,
    setAutoApply,
    applyStaged,
    discardStaged,
    undo,
    canUndo: (e: AppliedEdit) => !e.undone && adapterRef.current.canUndo(e.token),
    build,
    startBuild,
    undoBuild,
    canUndoBuild,
    runAction,
    preview,
    setPreview,
    notice,
    dismissNotice,
    limitHit,
    lastError,
  };
}

/** Numbered steps of a "Plan my edit" answer (`1. …` / `1) …` lines). */
export function planSteps(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split('\n')) {
    const m = /^\s*(\d{1,2})[.)]\s+(.+?)\s*$/.exec(line);
    if (m && Number(m[1]) === out.length + 1) out.push(m[2].replace(/\*\*/g, ''));
  }
  return out.length >= 2 ? out : [];
}
