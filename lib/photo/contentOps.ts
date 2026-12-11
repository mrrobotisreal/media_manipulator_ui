/**
 * Pure document edits for content layers: text (MM221, design APERTURE_CONTENT_LAYERS.md §5-§6)
 * and shapes (MM222, §7).
 * Like `layerOps.ts`: no I/O, no store; each returns a new document (or the same one).
 *
 * Shaping is injected (`Shaper`): the editor passes the browser shaper (`browserText.ts`), tests
 * pass the Node one. A text edit stores the new `shaped` block in the same step when the faces are
 * loaded; otherwise `shaped` keeps its old value until `reshapeStale` runs (the save path and the
 * text panel's font load call it), so a doc is never saved with outlines that do not match.
 */
import { SHAPE_MAX_POINTS, contentLayerSchema, isContentLayer, isShapeLayer, isTextLayer, textLayers, type ContentBox, type ContentLayer, type PhotoDoc, type PhotoLayer, type ShapeKind, type ShapeLayer, type ShapeParams, type ShapedText, type TextLayer, type TextParams } from '@/lib/photo/photoTypes';
import { shapedIsCurrent, type ShapeResult } from '@/lib/photo/text/shape';
import { uniqueLayerId } from './layerOps';

/** Synchronous shaping over loaded faces; null when the engines are not loaded yet. */
export type Shaper = (input: { params: TextParams; box: ContentBox; aspect: number }) => ShapeResult | null;

/** Box position presets (Medi's `add_text` and the Text tool's first placement). */
export const TEXT_POSITIONS = ['top', 'center', 'bottom', 'top_left', 'top_right', 'bottom_left', 'bottom_right'] as const;
export type TextPosition = (typeof TEXT_POSITIONS)[number];

/** Centre of a box of `w`×`h` (fractions) at a preset, 4 % in from the edges. */
export function positionBox(pos: TextPosition, w: number, h: number): Pick<ContentBox, 'x' | 'y'> {
  const m = 0.04;
  const left = m + w / 2;
  const right = 1 - m - w / 2;
  const top = m + h / 2;
  const bottom = 1 - m - h / 2;
  switch (pos) {
    case 'top':
      return { x: 0.5, y: top };
    case 'bottom':
      return { x: 0.5, y: bottom };
    case 'top_left':
      return { x: left, y: top };
    case 'top_right':
      return { x: right, y: top };
    case 'bottom_left':
      return { x: left, y: bottom };
    case 'bottom_right':
      return { x: right, y: bottom };
    default:
      return { x: 0.5, y: 0.5 };
  }
}

/** The alignment a preset implies (text hugs the edge it sits on). */
export const alignFor = (pos: TextPosition): TextParams['align'] => (pos.endsWith('_left') ? 'left' : pos.endsWith('_right') ? 'right' : 'center');

const withShaped = (layer: TextLayer, aspect: number, shape: Shaper | null): TextLayer => {
  if (!shape) return layer;
  const r = shape({ params: layer.params, box: layer.box, aspect });
  return r && r.ok ? { ...layer, shaped: r.shaped } : layer;
};

/** A new text layer (schema defaults filled), shaped when the faces are loaded. */
export function newTextLayer(doc: Pick<PhotoDoc, 'layers'>, init: { params?: Partial<TextParams>; box?: Partial<ContentBox>; name?: string }, aspect: number, shape: Shaper | null): TextLayer {
  const id = uniqueLayerId(doc, 'text');
  const base = contentLayerSchema.parse({ id, kind: 'text', params: init.params ?? {}, box: init.box ?? {}, ...(init.name ? { name: init.name } : {}) }) as TextLayer;
  return withShaped(base, aspect, shape);
}

/** Append a text layer at the top of the stack; returns the new id. */
export function addTextLayer(doc: PhotoDoc, init: Parameters<typeof newTextLayer>[1], aspect: number, shape: Shaper | null): { doc: PhotoDoc; id: string } {
  const layer = newTextLayer(doc, init, aspect, shape);
  return { doc: { ...doc, layers: [...doc.layers, layer] }, id: layer.id };
}

const findText = (doc: PhotoDoc, id: string): TextLayer | null => {
  const l = doc.layers.find((x) => x.id === id);
  return isTextLayer(l) ? l : null;
};
const findShape = (doc: PhotoDoc, id: string): ShapeLayer | null => {
  const l = doc.layers.find((x) => x.id === id);
  return isShapeLayer(l) ? l : null;
};
const findContent = (doc: PhotoDoc, id: string): ContentLayer | null => {
  const l = doc.layers.find((x) => x.id === id);
  return isContentLayer(l) ? l : null;
};

/** Schema-clamp a layer with a patch, without re-validating (or copying) its stored outlines. */
function clampLayer(l: TextLayer, patch: Partial<Pick<TextLayer, 'params' | 'box'>>): TextLayer | null {
  const parsed = contentLayerSchema.safeParse({ ...l, ...patch, shaped: null });
  return parsed.success ? ({ ...(parsed.data as TextLayer), shaped: l.shaped } as TextLayer) : null;
}

const replace = (doc: PhotoDoc, id: string, next: PhotoLayer): PhotoDoc => ({ ...doc, layers: doc.layers.map((l) => (l.id === id ? next : l)) });

/** Patch a text layer's params (schema-clamped) and re-shape. */
export function patchTextParams(doc: PhotoDoc, id: string, patch: Partial<TextParams>, aspect: number, shape: Shaper | null): PhotoDoc {
  const l = findText(doc, id);
  if (!l) return doc;
  const next = clampLayer(l, { params: { ...l.params, ...patch } });
  if (!next) return doc;
  if (JSON.stringify(next.params) === JSON.stringify(l.params)) return doc;
  return replace(doc, id, withShaped(next, aspect, shape));
}

/**
 * Move, scale or rotate a text layer's box (schema-clamped). Positions in `shaped` hang on the
 * anchor, so a move or a rotate keeps the outlines; a width change re-shapes only when the text
 * wraps to the box.
 */
export function patchTextBox(doc: PhotoDoc, id: string, patch: Partial<ContentBox>, aspect: number, shape: Shaper | null): PhotoDoc {
  const l = findText(doc, id);
  if (!l) return doc;
  const next = clampLayer(l, { box: { ...l.box, ...patch } });
  if (!next) return doc;
  if (JSON.stringify(next.box) === JSON.stringify(l.box)) return doc;
  const rewrap = l.params.wrap === 'box' && next.box.w !== l.box.w;
  return replace(doc, id, rewrap ? withShaped(next, aspect, shape) : next);
}

/** Lock or unlock a content layer on the canvas (editor only; `lock` is absent when false). */
export function setContentLock(doc: PhotoDoc, id: string, lock: boolean): PhotoDoc {
  const l = findContent(doc, id);
  if (!l || !!l.lock === lock) return doc;
  const { lock: _drop, ...rest } = l;
  void _drop;
  return replace(doc, id, (lock ? { ...rest, lock: true } : rest) as ContentLayer);
}

/** MM221 name, kept for the text panel. */
export const setTextLock = setContentLock;

/** Move, scale or rotate any content layer's box (text keeps its outlines unless it re-wraps). */
export function patchContentBox(doc: PhotoDoc, id: string, patch: Partial<ContentBox>, aspect: number, shape: Shaper | null): PhotoDoc {
  return findShape(doc, id) ? patchShape(doc, id, { box: patch }) : patchTextBox(doc, id, patch, aspect, shape);
}

/** Text layers whose stored outlines do not match their params, box and the output aspect. */
export function staleTextLayers(doc: Pick<PhotoDoc, 'layers'>, aspect: number): TextLayer[] {
  return textLayers(doc.layers).filter((l) => l.params.text.length > 0 && !shapedIsCurrent(l, aspect));
}

// ---------------------------------------------------------------------------
// MM222: shape layers. Geometry is computed from params (`content/shapePath.ts`); nothing to shape.
// ---------------------------------------------------------------------------

/** The style a new shape starts with (the Shape panel edits it afterwards). */
export function defaultShapeParams(shape: ShapeKind): Partial<ShapeParams> {
  if (shape === 'line') return { shape, fill: null, stroke: { color: '#ffffff', alpha: 1, width: 0.006, dash: 'solid' }, arrow: 'end' };
  return { shape, fill: { color: '#ffffff', alpha: 0.35, gradient: null }, stroke: { color: '#ffffff', alpha: 1, width: 0.004, dash: 'solid' } };
}

/** A new shape layer (schema defaults filled). */
export function newShapeLayer(doc: Pick<PhotoDoc, 'layers'>, init: { params?: Partial<ShapeParams>; box?: Partial<ContentBox>; name?: string }): ShapeLayer {
  const id = uniqueLayerId(doc, 'shape');
  return contentLayerSchema.parse({ id, kind: 'shape', params: init.params ?? {}, box: init.box ?? {}, ...(init.name ? { name: init.name } : {}) }) as ShapeLayer;
}

/** Append a shape layer at the top of the stack; returns the new id. */
export function addShapeLayer(doc: PhotoDoc, init: Parameters<typeof newShapeLayer>[1]): { doc: PhotoDoc; id: string } {
  const layer = newShapeLayer(doc, init);
  return { doc: { ...doc, layers: [...doc.layers, layer] }, id: layer.id };
}

/** Patch a shape layer's params and/or box (schema-clamped); the same doc when nothing changes or the patch is invalid. */
export function patchShape(doc: PhotoDoc, id: string, patch: { params?: Partial<ShapeParams>; box?: Partial<ContentBox> }): PhotoDoc {
  const l = findShape(doc, id);
  if (!l) return doc;
  const parsed = contentLayerSchema.safeParse({ ...l, params: { ...l.params, ...patch.params }, box: { ...l.box, ...patch.box } });
  if (!parsed.success) return doc;
  const next = parsed.data as ShapeLayer;
  if (JSON.stringify(next.params) === JSON.stringify(l.params) && JSON.stringify(next.box) === JSON.stringify(l.box)) return doc;
  return replace(doc, id, next);
}

/** Patch a shape layer's params (schema-clamped). */
export const patchShapeParams = (doc: PhotoDoc, id: string, patch: Partial<ShapeParams>): PhotoDoc => patchShape(doc, id, { params: patch });

/** Smallest box side for a drawn line or a flat polygon, as a fraction of the output's shorter side, so the box stays grabbable. */
export const SHAPE_MIN_SIDE = 0.02;

/**
 * Points in normalised output coordinates (0..1 of W and H) → an unrotated box around them and the
 * points box-local (0..1). A side thinner than SHAPE_MIN_SIDE is widened about its centre.
 */
export function boxAroundPoints(pts: readonly { x: number; y: number }[], W: number, H: number): { box: Pick<ContentBox, 'x' | 'y' | 'w' | 'h' | 'rotate'>; points: { x: number; y: number }[] } {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  let x0 = Math.min(...xs);
  let x1 = Math.max(...xs);
  let y0 = Math.min(...ys);
  let y1 = Math.max(...ys);
  const minPx = SHAPE_MIN_SIDE * Math.min(W, H);
  if ((x1 - x0) * W < minPx) {
    const c = (x0 + x1) / 2;
    x0 = c - minPx / W / 2;
    x1 = c + minPx / W / 2;
  }
  if ((y1 - y0) * H < minPx) {
    const c = (y0 + y1) / 2;
    y0 = c - minPx / H / 2;
    y1 = c + minPx / H / 2;
  }
  const w = x1 - x0;
  const h = y1 - y0;
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
  return {
    box: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w, h, rotate: 0 },
    points: pts.slice(0, SHAPE_MAX_POINTS).map((p) => ({ x: r4((p.x - x0) / w), y: r4((p.y - y0) / h) })),
  };
}

/** Re-shape every stale text layer with what is loaded; returns the doc and the layers still stale. */
export function reshapeStale(doc: PhotoDoc, aspect: number, shape: Shaper): { doc: PhotoDoc; missing: { family: string; weight: 400 | 700 }[]; stale: number } {
  let out = doc;
  const missing = new Map<string, { family: string; weight: 400 | 700 }>();
  let stale = 0;
  for (const l of staleTextLayers(doc, aspect)) {
    const r = shape({ params: l.params, box: l.box, aspect });
    if (r && r.ok) out = replace(out, l.id, { ...l, shaped: r.shaped as ShapedText });
    else {
      stale += 1;
      if (r && !r.ok) for (const m of r.missing) missing.set(`${m.family}|${m.weight}`, m);
    }
  }
  return { doc: out, missing: [...missing.values()], stale };
}
