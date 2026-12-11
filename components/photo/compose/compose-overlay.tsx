'use client';

/**
 * MM221: Compose mode's canvas layer. With the Move tool, a click selects the topmost text or shape
 * layer under the pointer (locked layers are skipped; a line is hit near its stroke, not across
 * its whole box) and the selected layer shows its box with eight scale handles and a rotate
 * handle; dragging the box moves it. With the Text tool, a click places a new text layer there.
 *
 * MM222: the shape tools draw. Rectangle, Ellipse and Line: drag from corner to corner (Shift keeps
 * a square, a circle, or a 15° line; a click without a drag places a default-sized shape). Polygon:
 * click each point; click the first point, double-click, or press Enter to close; Escape cancels;
 * Shift snaps each edge to 15°. A selected shape with a gradient fill shows the gradient's two ends
 * as handles. Every drag is one undo step (a store gesture). Positions are normalised to the
 * output, so the overlay works at any zoom.
 */
import * as React from 'react';

import { useLocalization } from '@/i18n/useLocalization';
import { boxCorners, boxPoint, dragBox, fromBoxLocal, hitBox, segmentDistancePx, snapAngle, squareCorner, toBoxPoint, type BoxHandle, type Pt } from '@/lib/photo/composeMath';
import { SHAPE_MIN_SIDE, boxAroundPoints, patchContentBox, patchShape } from '@/lib/photo/contentOps';
import { usePhotoStore } from '@/lib/photo/photoStore';
import { SHAPE_MAX_POINTS, contentLayers, type ContentBox, type ContentLayer } from '@/lib/photo/photoTypes';
import { isShapeTool, useToolStore } from '@/lib/photo/toolStore';
import { toImage, type View } from '@/lib/photo/view';
import { cn } from '@/lib/utils';
import { useCompose, type DrawnShape } from './compose-context';

const HANDLES: BoxHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const HANDLE_LOCAL: Record<Exclude<BoxHandle, 'move' | 'rotate'>, [number, number]> = { nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0] };
const ROTATE_GAP_PX = 28;
/** A drag shorter than this (screen px) is a click: the shape tools place a default-sized shape. */
const CLICK_PX = 4;
/** Screen px within which a click closes a polygon on its first point, or hits a line. */
const SNAP_PX = 8;
/** Default size of a clicked (not dragged) shape, as fractions of the output. */
const CLICK_SIZE = { w: 0.3, h: 0.2 };

type DragHandle = BoxHandle | 'gfrom' | 'gto';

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
  const drag = React.useRef<{ handle: DragHandle; start: Pt; box0: ContentBox; id: string } | null>(null);
  /** A rectangle, ellipse or line being drawn (start and current pointer, normalised). */
  const [draw, setDraw] = React.useState<{ start: Pt; now: Pt; shift: boolean } | null>(null);
  /** A polygon being drawn: its points and where the pointer is. */
  const [poly, setPoly] = React.useState<{ points: Pt[]; hover: Pt | null }>({ points: [], hover: null });
  const rootRef = React.useRef<HTMLDivElement>(null);

  const layers = React.useMemo(() => (doc ? contentLayers(doc.layers) : []), [doc]);
  const selected = layers.find((l) => l.id === selection) ?? null;
  const shapeTool = isShapeTool(tool);

  // Leaving the polygon tool drops an unfinished polygon (adjusted during render, React's pattern for state derived from a prop).
  const [seenTool, setSeenTool] = React.useState(tool);
  if (seenTool !== tool) {
    setSeenTool(tool);
    if (tool !== 'polygon' && poly.points.length) setPoly({ points: [], hover: null });
    if (!isShapeTool(tool) && draw) setDraw(null);
  }

  const toNorm = (e: { clientX: number; clientY: number }): Pt => {
    const r = wrap?.getBoundingClientRect();
    const p = toImage(view, e.clientX - (r?.left ?? 0), e.clientY - (r?.top ?? 0), iw, ih);
    return { x: p.nx, y: p.ny };
  };
  const px = (p: Pt) => ({ x: view.x + p.x * iw * view.zoom, y: view.y + p.y * ih * view.zoom });
  /** Output pixels per screen pixel (for hit padding). */
  const outPerScreen = W / Math.max(1, iw * view.zoom);
  const screenDist = (a: Pt, b: Pt) => Math.hypot((a.x - b.x) * iw * view.zoom, (a.y - b.y) * ih * view.zoom);

  const kindOf = (id: string) => layers.find((l) => l.id === id)?.kind ?? 'text';
  const begin = (e: React.PointerEvent, handle: DragHandle, layer: ContentLayer) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { handle, start: toNorm(e), box0: layer.box, id: layer.id };
    const verb = handle === 'move' ? 'move' : handle === 'rotate' ? 'rotate' : handle === 'gfrom' || handle === 'gto' ? 'gradient' : 'scale';
    usePhotoStore.getState().beginGesture(`${layer.kind}.${verb}`);
  };

  const beginGradient = (e: React.PointerEvent, h: 'gfrom' | 'gto') => {
    if (selected) begin(e, h, selected);
  };

  /** Whether a click at `p` hits the layer: a line near its stroke, anything else inside its box. */
  const hits = (l: ContentLayer, p: Pt) => {
    if (l.kind === 'shape' && l.params.shape === 'line') {
      const pts = l.params.points?.length === 2 ? l.params.points : [{ x: 0, y: 0 }, { x: 1, y: 1 }];
      const reach = (l.params.stroke ? (l.params.stroke.width * H) / 2 : 0) + SNAP_PX * outPerScreen;
      return segmentDistancePx(p, boxPoint(l.box, pts[0], W, H), boxPoint(l.box, pts[1], W, H), W, H) <= reach;
    }
    return hitBox(l.box, p, W, H, 6 * outPerScreen);
  };

  const finishPolygon = (points: Pt[]) => {
    setPoly({ points: [], hover: null });
    if (points.length < 3) return;
    const r = boxAroundPoints(points, W, H);
    compose.addShape({ shape: 'polygon', box: r.box, points: r.points });
  };

  const down = (e: React.PointerEvent) => {
    const p = toNorm(e);
    if (tool === 'text') {
      e.stopPropagation();
      compose.addText(p);
      return;
    }
    if (tool === 'polygon') {
      e.stopPropagation();
      const pts = poly.points;
      const last = pts[pts.length - 1];
      const q = e.shiftKey && last ? snapAngle(last, p, W, H) : p;
      if (pts.length >= 3 && screenDist(p, pts[0]) <= SNAP_PX) return finishPolygon(pts);
      if (last && screenDist(q, last) < 1) return;
      const next = [...pts, q];
      if (next.length >= SHAPE_MAX_POINTS) return finishPolygon(next);
      setPoly({ points: next, hover: q });
      rootRef.current?.focus();
      return;
    }
    if (shapeTool) {
      e.stopPropagation();
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      setDraw({ start: p, now: p, shift: e.shiftKey });
      return;
    }
    const hit = [...layers].reverse().find((l) => !l.lock && l.enabled && hits(l, p));
    if (!hit) {
      // Empty canvas: let the canvas pan (and keep the selection).
      return;
    }
    usePhotoStore.getState().setSelection(hit.id);
    begin(e, 'move', hit);
  };

  const drawnEnd = (start: Pt, now: Pt, shift: boolean): Pt => {
    if (!shift) return now;
    return tool === 'line' ? snapAngle(start, now, W, H) : squareCorner(start, now, W, H);
  };

  const move = (e: React.PointerEvent) => {
    if (tool === 'polygon' && poly.points.length) {
      const p = toNorm(e);
      const last = poly.points[poly.points.length - 1];
      setPoly((s) => ({ ...s, hover: e.shiftKey && last ? snapAngle(last, p, W, H) : p }));
      return;
    }
    if (draw) {
      e.stopPropagation();
      setDraw({ ...draw, now: toNorm(e), shift: e.shiftKey });
      return;
    }
    const d = drag.current;
    if (!d) return;
    e.stopPropagation();
    const now = toNorm(e);
    if (d.handle === 'gfrom' || d.handle === 'gto') {
      const l = layers.find((x) => x.id === d.id);
      if (!l || l.kind !== 'shape' || !l.params.fill?.gradient) return;
      const fill = l.params.fill;
      const gradient = fill.gradient!;
      const bp = toBoxPoint(l.box, now, W, H);
      const at = { x: Math.round(bp.x * 1e4) / 1e4, y: Math.round(bp.y * 1e4) / 1e4 };
      usePhotoStore.getState().mutate('Gradient', (doc0) => patchShape(doc0, d.id, { params: { fill: { ...fill, gradient: { ...gradient, [d.handle === 'gfrom' ? 'from' : 'to']: at } } } }));
      return;
    }
    const box = dragBox(d.box0, d.handle as BoxHandle, d.start, now, W, H, { keep: e.shiftKey, snap: e.shiftKey });
    usePhotoStore.getState().mutate(kindOf(d.id) === 'shape' ? 'Move shape' : 'Move text', (doc0) => patchContentBox(doc0, d.id, box, W / H, compose.shape));
  };

  const up = (e: React.PointerEvent) => {
    if (draw) {
      e.stopPropagation();
      const end = drawnEnd(draw.start, toNorm(e), e.shiftKey);
      setDraw(null);
      const kind = tool as Exclude<DrawnShape['shape'], 'polygon'>;
      if (screenDist(draw.start, end) < CLICK_PX) {
        // A click: a default-sized shape centred there (a line runs corner to corner of it).
        const h = kind === 'line' ? CLICK_SIZE.h * 0.75 : CLICK_SIZE.h;
        compose.addShape({ shape: kind, box: { x: draw.start.x, y: draw.start.y, w: CLICK_SIZE.w, h } });
        return;
      }
      if (kind === 'line') {
        const r = boxAroundPoints([draw.start, end], W, H);
        compose.addShape({ shape: 'line', box: r.box, points: r.points });
        return;
      }
      const minW = (SHAPE_MIN_SIDE * Math.min(W, H)) / W;
      const minH = (SHAPE_MIN_SIDE * Math.min(W, H)) / H;
      compose.addShape({ shape: kind, box: { x: (draw.start.x + end.x) / 2, y: (draw.start.y + end.y) / 2, w: Math.max(minW, Math.abs(end.x - draw.start.x)), h: Math.max(minH, Math.abs(end.y - draw.start.y)) } });
      return;
    }
    if (!drag.current) return;
    e.stopPropagation();
    drag.current = null;
    usePhotoStore.getState().endGesture();
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (tool !== 'polygon') return;
    e.stopPropagation();
    // The double-click's second press already added a point at the same spot (skipped as a duplicate).
    finishPolygon(poly.points);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (tool === 'polygon' && poly.points.length) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPoly({ points: [], hover: null });
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        finishPolygon(poly.points);
        return;
      }
    }
    if (!selected) return;
    const step = (e.shiftKey ? 10 : 1) / Math.max(W, H);
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    usePhotoStore.getState().mutate(selected.kind === 'shape' ? 'Move shape' : 'Move text', (doc0) => patchContentBox(doc0, selected.id, { x: selected.box.x + d[0], y: selected.box.y + d[1] }, W / H, compose.shape));
  };

  const corners = selected ? boxCorners(selected.box, W, H).map(px) : null;
  const handleAt = (h: Exclude<BoxHandle, 'move' | 'rotate'>) => {
    const [sx, sy] = HANDLE_LOCAL[h];
    return px(fromBoxLocal(selected!.box, { x: (sx * selected!.box.w * W) / 2, y: (sy * selected!.box.h * H) / 2 }, W, H));
  };
  const rotateAt = selected ? px(fromBoxLocal(selected.box, { x: 0, y: -(selected.box.h * H) / 2 - ROTATE_GAP_PX * outPerScreen }, W, H)) : null;
  const topMid = selected ? handleAt('n') : null;
  const gradient = selected && selected.kind === 'shape' && !selected.lock ? selected.params.fill?.gradient ?? null : null;
  const gFrom = gradient && selected ? px(boxPoint(selected.box, gradient.from, W, H)) : null;
  const gTo = gradient && selected ? px(boxPoint(selected.box, gradient.to, W, H)) : null;

  // The shape being drawn, as screen geometry for the preview.
  const preview = (() => {
    if (!draw) return null;
    const end = drawnEnd(draw.start, draw.now, draw.shift);
    const a = px(draw.start);
    const b = px(end);
    if (tool === 'line') return <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--primary, #4f8cff)" strokeWidth={2} strokeLinecap="round" />;
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    const w = Math.abs(b.x - a.x);
    const h = Math.abs(b.y - a.y);
    if (tool === 'ellipse') return <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} fill="var(--primary, #4f8cff)" fillOpacity={0.12} stroke="var(--primary, #4f8cff)" strokeWidth={1.5} />;
    return <rect x={x} y={y} width={w} height={h} fill="var(--primary, #4f8cff)" fillOpacity={0.12} stroke="var(--primary, #4f8cff)" strokeWidth={1.5} />;
  })();
  const polyPts = poly.points.map(px);
  const polyHover = poly.hover ? px(poly.hover) : null;
  const closeReady = poly.points.length >= 3 && !!poly.hover && screenDist(poly.hover, poly.points[0]) <= SNAP_PX;

  return (
    <div
      ref={rootRef}
      className={cn('absolute inset-0 z-10 outline-none', tool === 'text' ? 'cursor-text' : shapeTool ? 'cursor-crosshair' : 'cursor-default')}
      data-testid="compose-overlay"
      data-tool={tool}
      data-polygon-points={poly.points.length || undefined}
      tabIndex={-1}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={onDoubleClick}
      onKeyDown={onKey}
      style={{ touchAction: 'none', pointerEvents: tool === 'text' || shapeTool || selected || layers.length ? 'auto' : 'none' }}
    >
      <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
        {layers
          .filter((l) => l.id !== selection && l.enabled)
          .map((l) => (
            <polygon key={l.id} points={boxCorners(l.box, W, H).map(px).map((c) => `${c.x},${c.y}`).join(' ')} fill="none" stroke="currentColor" strokeOpacity={0.25} strokeDasharray="4 4" className="text-white" />
          ))}
        {corners ? <polygon points={corners.map((c) => `${c.x},${c.y}`).join(' ')} fill="none" stroke="var(--primary, #4f8cff)" strokeWidth={1.5} /> : null}
        {topMid && rotateAt ? <line x1={topMid.x} y1={topMid.y} x2={rotateAt.x} y2={rotateAt.y} stroke="var(--primary, #4f8cff)" strokeWidth={1} /> : null}
        {gFrom && gTo ? <line x1={gFrom.x} y1={gFrom.y} x2={gTo.x} y2={gTo.y} stroke="var(--primary, #4f8cff)" strokeWidth={1} strokeDasharray="3 3" /> : null}
        {preview}
        {polyPts.length ? (
          <>
            <polyline points={[...polyPts, ...(polyHover ? [polyHover] : [])].map((c) => `${c.x},${c.y}`).join(' ')} fill="var(--primary, #4f8cff)" fillOpacity={0.08} stroke="var(--primary, #4f8cff)" strokeWidth={1.5} strokeLinejoin="round" />
            {polyPts.map((c, i) => (
              <circle key={i} cx={c.x} cy={c.y} r={i === 0 ? (closeReady ? 7 : 5) : 3} fill={i === 0 && closeReady ? 'var(--primary, #4f8cff)' : 'var(--background, #000)'} stroke="var(--primary, #4f8cff)" strokeWidth={1.5} />
            ))}
          </>
        ) : null}
      </svg>
      {selected && !selected.lock && !shapeTool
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
              {gFrom && gTo ? (
                <>
                  <GradientHandle handle="gfrom" at={gFrom} label={t('photo.compose.gradientStart')} onDown={beginGradient} onMove={move} onUp={up} />
                  <GradientHandle handle="gto" at={gTo} label={t('photo.compose.gradientEnd')} onDown={beginGradient} onMove={move} onUp={up} />
                </>
              ) : null}
            </>
          )
        : null}
    </div>
  );
}

/** MM222: one end of a selected shape's gradient, dragged on the photo (start hollow, end filled). */
function GradientHandle({ handle, at, label, onDown, onMove, onUp }: { handle: 'gfrom' | 'gto'; at: { x: number; y: number }; label: string; onDown: (e: React.PointerEvent, h: 'gfrom' | 'gto') => void; onMove: (e: React.PointerEvent) => void; onUp: (e: React.PointerEvent) => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-handle={handle}
      className={cn('absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary', handle === 'gfrom' ? 'bg-background' : 'bg-primary')}
      style={{ left: at.x, top: at.y, cursor: 'move' }}
      onPointerDown={(e) => onDown(e, handle)}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    />
  );
}
