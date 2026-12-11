'use client';

/**
 * MM221: Compose mode's canvas layer. With the Move tool, a click selects the topmost text layer
 * under the pointer (locked layers are skipped) and the selected layer shows its box with eight
 * scale handles and a rotate handle; dragging the box moves it. With the Text tool, a click places
 * a new text layer there. Every drag is one undo step (a store gesture). Positions are normalised
 * to the output, so the overlay works at any zoom.
 */
import * as React from 'react';

import { useLocalization } from '@/i18n/useLocalization';
import { boxCorners, dragBox, fromBoxLocal, hitBox, type BoxHandle, type Pt } from '@/lib/photo/composeMath';
import { patchTextBox } from '@/lib/photo/contentOps';
import { usePhotoStore } from '@/lib/photo/photoStore';
import { contentLayers, type ContentBox, type TextLayer } from '@/lib/photo/photoTypes';
import { useToolStore } from '@/lib/photo/toolStore';
import { toImage, type View } from '@/lib/photo/view';
import { cn } from '@/lib/utils';
import { useCompose } from './compose-context';

const HANDLES: BoxHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const HANDLE_LOCAL: Record<Exclude<BoxHandle, 'move' | 'rotate'>, [number, number]> = { nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0] };
const ROTATE_GAP_PX = 28;

export interface ComposeOverlayProps {
  view: View;
  iw: number;
  ih: number;
  wrap: HTMLDivElement | null;
}

export function ComposeOverlay({ view, iw, ih, wrap }: ComposeOverlayProps) {
  const { t } = useLocalization('interface');
  const compose = useCompose();
  const { outW: W, outH: H } = compose;
  const tool = useToolStore((s) => s.composeTool);
  const doc = usePhotoStore((s) => s.doc);
  const selection = usePhotoStore((s) => s.selection);
  const drag = React.useRef<{ handle: BoxHandle; start: Pt; box0: ContentBox; id: string } | null>(null);

  const texts = React.useMemo(() => (doc ? contentLayers(doc.layers) : []), [doc]);
  const selected = texts.find((l) => l.id === selection) ?? null;

  const toNorm = (e: React.PointerEvent): Pt => {
    const r = wrap?.getBoundingClientRect();
    const p = toImage(view, e.clientX - (r?.left ?? 0), e.clientY - (r?.top ?? 0), iw, ih);
    return { x: p.nx, y: p.ny };
  };
  const px = (p: Pt) => ({ x: view.x + p.x * iw * view.zoom, y: view.y + p.y * ih * view.zoom });
  /** Output pixels per screen pixel (for hit padding). */
  const outPerScreen = W / Math.max(1, iw * view.zoom);

  const begin = (e: React.PointerEvent, handle: BoxHandle, layer: TextLayer) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { handle, start: toNorm(e), box0: layer.box, id: layer.id };
    usePhotoStore.getState().beginGesture(handle === 'move' ? 'text.move' : handle === 'rotate' ? 'text.rotate' : 'text.scale');
  };

  const down = (e: React.PointerEvent) => {
    const p = toNorm(e);
    if (tool === 'text') {
      e.stopPropagation();
      compose.addText(p);
      return;
    }
    const hit = [...texts].reverse().find((l) => !l.lock && l.enabled && hitBox(l.box, p, W, H, 6 * outPerScreen));
    if (!hit) {
      // Empty canvas: let the canvas pan (and keep the selection).
      return;
    }
    usePhotoStore.getState().setSelection(hit.id);
    begin(e, 'move', hit);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    e.stopPropagation();
    const box = dragBox(d.box0, d.handle, d.start, toNorm(e), W, H, { keep: e.shiftKey, snap: e.shiftKey });
    usePhotoStore.getState().mutate('Move text', (doc0) => patchTextBox(doc0, d.id, box, W / H, compose.shape));
  };
  const up = (e: React.PointerEvent) => {
    if (!drag.current) return;
    e.stopPropagation();
    drag.current = null;
    usePhotoStore.getState().endGesture();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (!selected) return;
    const step = (e.shiftKey ? 10 : 1) / Math.max(W, H);
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    usePhotoStore.getState().mutate('Move text', (doc0) => patchTextBox(doc0, selected.id, { x: selected.box.x + d[0], y: selected.box.y + d[1] }, W / H, compose.shape));
  };

  const corners = selected ? boxCorners(selected.box, W, H).map(px) : null;
  const handleAt = (h: Exclude<BoxHandle, 'move' | 'rotate'>) => {
    const [sx, sy] = HANDLE_LOCAL[h];
    return px(fromBoxLocal(selected!.box, { x: (sx * selected!.box.w * W) / 2, y: (sy * selected!.box.h * H) / 2 }, W, H));
  };
  const rotateAt = selected ? px(fromBoxLocal(selected.box, { x: 0, y: -(selected.box.h * H) / 2 - ROTATE_GAP_PX * outPerScreen }, W, H)) : null;
  const topMid = selected ? handleAt('n') : null;

  return (
    <div
      className={cn('absolute inset-0 z-10', tool === 'text' ? 'cursor-text' : 'cursor-default')}
      data-testid="compose-overlay"
      data-tool={tool}
      tabIndex={-1}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={onKey}
      style={{ touchAction: 'none', pointerEvents: tool === 'text' || selected || texts.length ? 'auto' : 'none' }}
    >
      <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
        {texts
          .filter((l) => l.id !== selection && l.enabled)
          .map((l) => (
            <polygon key={l.id} points={boxCorners(l.box, W, H).map(px).map((c) => `${c.x},${c.y}`).join(' ')} fill="none" stroke="currentColor" strokeOpacity={0.25} strokeDasharray="4 4" className="text-white" />
          ))}
        {corners ? <polygon points={corners.map((c) => `${c.x},${c.y}`).join(' ')} fill="none" stroke="var(--primary, #4f8cff)" strokeWidth={1.5} /> : null}
        {topMid && rotateAt ? <line x1={topMid.x} y1={topMid.y} x2={rotateAt.x} y2={rotateAt.y} stroke="var(--primary, #4f8cff)" strokeWidth={1} /> : null}
      </svg>
      {selected && !selected.lock
        ? (
            <>
              {HANDLES.map((h) => {
                const c = handleAt(h as Exclude<BoxHandle, 'move' | 'rotate'>);
                return (
                  <button
                    key={h}
                    type="button"
                    aria-label={t('photo.compose.scaleHandle')}
                    data-handle={h}
                    className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-sm border border-primary bg-background"
                    style={{ left: c.x, top: c.y, cursor: `${h}-resize` }}
                    onPointerDown={(e) => begin(e, h, selected)}
                    onPointerMove={move}
                    onPointerUp={up}
                    onPointerCancel={up}
                  />
                );
              })}
              {rotateAt ? (
                <button
                  type="button"
                  aria-label={t('photo.compose.rotateHandle')}
                  data-handle="rotate"
                  className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-primary bg-background"
                  style={{ left: rotateAt.x, top: rotateAt.y, cursor: 'grab' }}
                  onPointerDown={(e) => begin(e, 'rotate', selected)}
                  onPointerMove={move}
                  onPointerUp={up}
                  onPointerCancel={up}
                />
              ) : null}
            </>
          )
        : null}
    </div>
  );
}
