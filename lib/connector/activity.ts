/**
 * MM209 decision 3: what a connected AI app did in this Darkroom tab, for the "an AI app is
 * editing" banner. Session only (nothing persisted): which app, the steps it proposed
 * (`propose_plan`), each call it made, and which undo step each edit produced so "Undo its last
 * change" can undo exactly that step while it is still the latest. Zustand, like the editor.
 */
import { create } from 'zustand';

import type { StudioProject } from '@/lib/studioTypes';
import type { ConnectorApp } from './api';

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
  /** The user pressed Stop; the banner offers to let apps work here again. */
  stopped: boolean;
  /** Answered calls this session (the connector_stopped calls_bucket). */
  calls: number;
  record: (e: Omit<ConnectorActivityEntry, 'id' | 'at'>, app: ConnectorApp | null) => void;
  setPlan: (plan: Omit<ConnectorPlan, 'at'>, app: ConnectorApp | null) => void;
  highlight: (clipIds: string[]) => void;
  setStopped: (stopped: boolean) => void;
  dismissPlan: () => void;
  reset: () => void;
}

let seq = 0;
let highlightTimer: ReturnType<typeof setTimeout> | null = null;

const empty = { app: null, entries: [], plan: null, highlighted: [], stopped: false, calls: 0 };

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
    set({ highlighted: clipIds });
    highlightTimer = setTimeout(() => {
      highlightTimer = null;
      set({ highlighted: [] });
    }, HIGHLIGHT_MS);
  },
  setStopped: (stopped) => set({ stopped }),
  dismissPlan: () => set({ plan: null }),
  reset: () => {
    if (highlightTimer) clearTimeout(highlightTimer);
    highlightTimer = null;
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

/** The newest successful edit, if it is still the latest step in the editor's history. */
export function undoableAppEdit(entries: readonly ConnectorActivityEntry[], current: StudioProject | null): ConnectorActivityEntry | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e.outcome === 'ok' && e.after) return current !== null && e.after === current ? e : null;
  }
  return null;
}
