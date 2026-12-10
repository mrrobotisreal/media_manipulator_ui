/**
 * MM209 decision 3: what a connected AI app did in this Darkroom tab, for the "an AI app is
 * editing" banner. Session only (nothing persisted): which app, the steps it proposed
 * (`propose_plan`), each call it made, and which undo step each edit produced so "Undo its last
 * change" can undo exactly that step while it is still the latest. Zustand, like the editor.
 */
import { create } from 'zustand';

import type { StudioProject } from '@/lib/studioTypes';
import type { ConnectorApp } from './api';
import type { ConnectorLinkState } from './link';

/** The tool groups the API sends (the connector_call analytics `group`). */
export const CONNECTOR_TOOL_GROUPS = ['read', 'cut', 'look', 'frame', 'text', 'time', 'sound', 'marker', 'plan', 'build'] as const;
export type ConnectorToolGroup = (typeof CONNECTOR_TOOL_GROUPS)[number];

export const isToolGroup = (v: unknown): v is ConnectorToolGroup => (CONNECTOR_TOOL_GROUPS as readonly string[]).includes(v as string);
export const isConnectorApp = (v: unknown): v is ConnectorApp => v === 'claude' || v === 'chatgpt' || v === 'other';

/** The most calls the banner keeps (the oldest drop off). */
export const ACTIVITY_MAX = 50;
/** How long a changed clip stays highlighted on the timeline. */
export const HIGHLIGHT_MS = 1_600;

export interface ConnectorActivityEntry {
  id: number;
  at: number;
  tool: string;
  group: ConnectorToolGroup;
  outcome: 'ok' | 'refused' | 'error';
  /** The undo label's text (the app's summary or the tool's name), for edits. */
  label?: string;
  /** The document this edit produced: "Undo its last change" works while it is the current one. */
  after?: StudioProject;
}

export type ConnectorStopState = 'none' | 'stopping' | 'stopped';

export interface ConnectorPlan {
  title: string;
  steps: string[];
  at: number;
}

interface ConnectorActivityState {
  /** The app that last acted on this tab. */
  app: ConnectorApp | null;
  entries: ConnectorActivityEntry[];
  plan: ConnectorPlan | null;
  /** Clip ids an edit just changed, for a brief highlight; cleared after HIGHLIGHT_MS. */
  highlighted: string[];
  /** Bumped by each highlight, so a clip changed twice in a row flashes twice. */
  highlightSeq: number;
  /**
   * Stop on the banner: 'stopping' from the press until the API has ended the link (the tab
   * already refuses every command), then 'stopped' (the link is closed and never reconnects).
   * Kept for the whole tab, across projects; only "Let AI apps work here again" lifts it.
   */
  stopState: ConnectorStopState;
  /** Answered calls this session (the connector_stopped calls_bucket). */
  calls: number;
  /** The tab's link as `useConnectorLink` last reported it (null while off). */
  link: ConnectorLinkState | null;
  /** The open link's id (Stop names it), or null while not linked. */
  linkId: string | null;
  /** Bumped to restart the link ("Link this tab instead", "Let AI apps work here again"). */
  epoch: number;
  record: (e: Omit<ConnectorActivityEntry, 'id' | 'at'>, app: ConnectorApp | null) => void;
  setPlan: (plan: Omit<ConnectorPlan, 'at'>, app: ConnectorApp | null) => void;
  highlight: (clipIds: string[]) => void;
  setStopState: (stopState: ConnectorStopState) => void;
  setLink: (link: ConnectorLinkState | null) => void;
  /** Lift Stop and link again. */
  resume: () => void;
  /** Link again without touching anything else ("Link this tab instead"). */
  relink: () => void;
  dismissPlan: () => void;
  /** Another project opened in this tab: forget what the app did (Stop stays). */
  resetSession: () => void;
  /** Everything, Stop included (tests). */
  reset: () => void;
}

let seq = 0;
let highlightTimer: ReturnType<typeof setTimeout> | null = null;

const session = { app: null, entries: [], plan: null, highlighted: [], highlightSeq: 0, calls: 0 };
const empty = { ...session, stopState: 'none' as ConnectorStopState, link: null, linkId: null, epoch: 0 };

const clearHighlightTimer = () => {
  if (highlightTimer) clearTimeout(highlightTimer);
  highlightTimer = null;
};

export const useConnectorActivity = create<ConnectorActivityState>((set) => ({
  ...empty,
  record: (e, app) =>
    set((s) => ({
      app: app ?? s.app,
      calls: s.calls + 1,
      entries: [...s.entries, { ...e, id: ++seq, at: Date.now() }].slice(-ACTIVITY_MAX),
    })),
  setPlan: (plan, app) => set((s) => ({ app: app ?? s.app, plan: { ...plan, at: Date.now() } })),
  highlight: (clipIds) => {
    if (highlightTimer) clearTimeout(highlightTimer);
    set((s) => ({ highlighted: clipIds, highlightSeq: s.highlightSeq + 1 }));
    highlightTimer = setTimeout(() => {
      highlightTimer = null;
      set({ highlighted: [] });
    }, HIGHLIGHT_MS);
  },
  setStopState: (stopState) => set({ stopState }),
  // The id survives a drop (Stop still names the last link while it reconnects) until another link replaces it.
  setLink: (link) => set((s) => ({ link, linkId: link?.kind === 'linked' ? link.linkId : link === null ? null : s.linkId })),
  resume: () => set((s) => ({ stopState: 'none', epoch: s.epoch + 1 })),
  relink: () => set((s) => ({ epoch: s.epoch + 1 })),
  dismissPlan: () => set({ plan: null }),
  resetSession: () => {
    clearHighlightTimer();
    set({ ...session });
  },
  reset: () => {
    clearHighlightTimer();
    set({ ...empty });
  },
}));

/** connector_stopped's calls_bucket. */
export function callsBucket(n: number): '0' | '1' | '2-5' | '6-20' | '21+' {
  if (n <= 0) return '0';
  if (n === 1) return '1';
  if (n <= 5) return '2-5';
  if (n <= 20) return '6-20';
  return '21+';
}

/**
 * The app's edit that produced the document open now, or null. "Undo its last change" undoes that
 * step and nothing else: after any edit of the user's own the document is not one the app made,
 * so the button turns off. Two app edits in a row undo one at a time, newest first, and a redo
 * makes the step undoable again (snapshots are compared by identity, ADR ui/0001).
 */
export function undoableAppEdit(entries: readonly ConnectorActivityEntry[], current: StudioProject | null): ConnectorActivityEntry | null {
  if (!current) return null;
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e.outcome === 'ok' && e.after === current) return e;
  }
  return null;
}
