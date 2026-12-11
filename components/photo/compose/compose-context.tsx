'use client';

/**
 * MM221: what Compose mode's overlay and panels share with the editor: the output size the
 * layout uses (aspect = W / H), the shaper over loaded faces, and the add path (which checks the
 * plan's content-layer cap and reports analytics). The editor provides it; nothing here is a
 * document field.
 */
import * as React from 'react';

import type { Shaper } from '@/lib/photo/contentOps';
import type { ContentBox, ShapeKind, TextParams } from '@/lib/photo/photoTypes';

/** MM222: a shape the overlay drew: its kind, unrotated box and (line, polygon) box-local points. */
export interface DrawnShape {
  shape: ShapeKind;
  box: Pick<ContentBox, 'x' | 'y' | 'w' | 'h'>;
  points?: { x: number; y: number }[];
}

export interface ComposeContextValue {
  /** Output (geometry-corrected) size in pixels. */
  outW: number;
  outH: number;
  shape: Shaper;
  /** Engines and the first faces are loading (the panel shows "Loading fonts…"). */
  fontsLoading: boolean;
  /** Load what the layer needs, then re-shape stale layers (no undo step). */
  refresh: () => void;
  /** Add a text layer at a normalised point (null = centred); false when the plan cap stops it. */
  addText: (at: { x: number; y: number } | null) => boolean;
  /** MM222: add a drawn shape (selected, Move tool back on); false when the plan cap stops it. */
  addShape: (drawn: DrawnShape) => boolean;
  /** The served cap, or null when the API has none (unknown or unlimited). */
  contentLimit: number | null;
  /** Shown when the cap stopped an add (the panel renders the upgrade line). */
  gated: boolean;
  upgrade: React.ReactNode;
  /** A text layer's text or style changed (debounced analytics). */
  onTextEdited: (layerId: string, params: TextParams) => void;
}

const Ctx = React.createContext<ComposeContextValue | null>(null);
export const ComposeProvider = Ctx.Provider;
export function useCompose(): ComposeContextValue {
  const v = React.useContext(Ctx);
  if (!v) throw new Error('useCompose outside ComposeProvider');
  return v;
}
export const useOptionalCompose = (): ComposeContextValue | null => React.useContext(Ctx);
