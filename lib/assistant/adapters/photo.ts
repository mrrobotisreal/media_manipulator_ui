/**
 * MM108: the Aperture copilot adapter (design MEDI_ASSISTANT.md §8.3, ticket decision 3).
 *
 * Binds the pure op engine (`lib/assistant/ops/applyPhoto.ts`) to the editor's store:
 * validate + apply all-or-nothing on a copy, then ONE `mutate('Medi|<summary>', () => next)`
 * (never `replaceDoc`, `load` or `restoreDraft`, which clear history), so the History panel shows
 * "Medi: <summary>" and one Undo restores the previous document byte for byte. The undo token
 * only acts while that edit is still the latest step, so it can never undo the user's own work.
 */
import { LAYER_TYPES, isContentLayer, shapeParamsSchema, textParamsSchema, type ContentLayer, type LayerType, type PhotoDoc, type PhotoLayer } from '@/lib/photo/photoTypes';
import type { PhotoState } from '@/lib/photo/photoStore';
import { metricsFromHistogram } from '@/lib/assistant/metrics';
import type { Histogram } from '@/lib/photo/gl/histogram';
import type { StoreApi, UseBoundStore } from 'zustand';

import type { CopilotAdapter, CopilotApplyResult, CopilotChangeLine, CopilotDiffLine, CopilotEditToken, CopilotPreviewResult } from '@/lib/assistant/copilot/types';
import { labelOr, leafChanges } from '@/lib/assistant/copilot/diff';
import { perOpLines } from '@/lib/assistant/copilot/lines';
import { photoRevealBridge } from '@/lib/assistant/copilot/revealBridges';
import { panelForLayer } from '@/components/photo/layers-panel';
import { defaultParams } from '@/lib/photo/layerOps';
import { photoDigest } from '@/lib/assistant/digest/photo';
import { applyPhotoOps } from '@/lib/assistant/ops/applyPhoto';
import { GREY_EXCEPT_NAMES, type PhotoOp } from '@/lib/assistant/ops/photo';

/** The history label prefix of a Medi edit (`lib/photo/history.ts` resolves it). */
export const MEDI_LABEL_PREFIX = 'Medi|';
export const mediLabel = (summary: string): string => `${MEDI_LABEL_PREFIX}${summary.trim().slice(0, 60)}`;

type Translate = (key: string, vars?: Record<string, unknown>) => string;

/** The plain-words "what I changed" lines of an applied op list (templated keys, never model text). */
export function describePhotoOps(ops: PhotoOp[], before: PhotoDoc, t: Translate): string[] {
  return ops.flatMap((op) => describePhotoOp(op, before, t));
}

/** One op's lines (the building block of both the flat list and the change card's per-op lines). */
export function describePhotoOp(op: PhotoOp, before: PhotoDoc, t: Translate): string[] {
  const typeName = (type: string) => ((LAYER_TYPES as readonly string[]).includes(type) ? t(`photo.layers.type.${type}`) : type);
  const layerName = (id: string) => {
    const l = before.layers.find((x) => x.id === id);
    return l ? l.name || (isContentLayer(l) ? contentLabel(l, t) : typeName(l.type)) : id;
  };
  const out: string[] = [];
  {
    switch (op.op) {
      case 'add_layer':
        out.push(t(op.mask ? 'assistant.copilot.change.addLayerMasked' : 'assistant.copilot.change.addLayer', { layer: typeName(op.type) }));
        break;
      case 'update_layer':
        out.push(t('assistant.copilot.change.updateLayer', { layer: layerName(op.layerId) }));
        break;
      case 'remove_layer':
        out.push(t('assistant.copilot.change.removeLayer', { layer: layerName(op.layerId) }));
        break;
      case 'move_layer':
        out.push(t('assistant.copilot.change.moveLayer', { layer: layerName(op.layerId) }));
        break;
      case 'grey_except': {
        const names = op.ranges.map((r) => (typeof r === 'string' && (GREY_EXCEPT_NAMES as string[]).includes(r) ? t(`assistant.copilot.colors.${r}`) : t('assistant.copilot.colors.custom')));
        out.push(t('assistant.copilot.change.greyExcept', { colors: Array.from(new Set(names)).join(', ') }));
        break;
      }
      case 'set_mask':
        out.push(t('assistant.copilot.change.setMask', { layer: layerName(op.layerId) }));
        break;
      case 'apply_preset':
        out.push(t('assistant.copilot.change.applyPreset', { preset: t(`photo.presets.name.${op.presetId}`) }));
        break;
      case 'auto_tone':
        out.push(t('assistant.copilot.change.autoTone'));
        break;
      case 'add_text':
        out.push(t('assistant.copilot.change.addText'));
        break;
      case 'update_content': {
        const l = before.layers.find((x) => x.id === op.layerId);
        out.push(t(isContentLayer(l) && l.kind === 'shape' ? 'assistant.copilot.change.updateShape' : 'assistant.copilot.change.updateText', { layer: layerName(op.layerId) }));
        break;
      }
      case 'add_shape':
        out.push(t(`assistant.copilot.change.addShape.${op.shape}`));
        break;
      case 'set_geometry':
        if (op.rotate) out.push(t('assistant.copilot.change.rotate', { degrees: op.rotate }));
        if (op.straighten !== undefined) out.push(t('assistant.copilot.change.straighten', { degrees: op.straighten }));
        if (op.flipH || op.flipV) out.push(t('assistant.copilot.change.flip'));
        if (op.crop === null) out.push(t('assistant.copilot.change.cropReset'));
        else if (op.crop && 'aspect' in op.crop) out.push(t('assistant.copilot.change.cropAspect', { aspect: op.crop.aspect === 'original' ? t('photo.geometry.original') : op.crop.aspect }));
        else if (op.crop) out.push(t('assistant.copilot.change.crop'));
        break;
    }
  }
  return out;
}


/** Per-op lines of the change card (MM114): text, the op's own reason, the raw op for "Show me". */
export function photoChangeLines(ops: PhotoOp[], before: PhotoDoc, t: Translate): CopilotChangeLine[] {
  return perOpLines(ops, (op) => describePhotoOp(op, before, t));
}

/** A content layer's generic label: "Text", or the shape's kind (MM222). */
const contentLabel = (l: ContentLayer, t: Translate) => (l.kind === 'shape' ? t(`photo.compose.shapeKind.${l.params.shape}`) : t('photo.compose.layerText'));
const layerLabel = (l: PhotoLayer, t: Translate) => l.name || (isContentLayer(l) ? contentLabel(l, t) : (LAYER_TYPES as readonly string[]).includes(l.type) ? t(`photo.layers.type.${l.type}`) : l.type);

/** `before → after` values of one op, read off the documents either side of it (MM114 diff card). */
export function photoValueChanges(prev: PhotoDoc, next: PhotoDoc, t: Translate) {
  const out: CopilotDiffLine['values'] = [];
  for (const layer of next.layers) {
    const old = prev.layers.find((l) => l.id === layer.id);
    const content = isContentLayer(layer);
    const fresh = content ? (layer.kind === 'shape' ? shapeParamsSchema.parse({ shape: layer.params.shape }) : textParamsSchema.parse({})) : defaultParams(layer.type as LayerType);
    const base = old ?? ({ ...layer, params: fresh, opacity: 1, blend: 'normal', enabled: true } as typeof layer);
    const name = layerLabel(layer, t);
    // MM221: a content layer's own fields and its box (never the outlines).
    const pick = (l: typeof layer) => ({ ...(l.params as Record<string, unknown>), ...(isContentLayer(l) ? { box: l.box } : {}), opacity: l.opacity, blend: l.blend, enabled: l.enabled });
    const labelKey = (path: string) => (content ? `photo.compose.param.${path.split('.')[0]}` : `photo.params.${layer.type}.${path}`);
    for (const c of leafChanges(pick(base), pick(layer), t, (path) => `${name}: ${labelOr((k) => t(k), labelKey(path), path)}`)) out.push(c);
  }
  if (JSON.stringify(prev.geometry) !== JSON.stringify(next.geometry)) {
    for (const c of leafChanges(prev.geometry, next.geometry, t, (path) => `${t('assistant.copilot.staged.geometry')}: ${path}`)) out.push(c);
  }
  return out.slice(0, 8);
}

/** Where "Show me" goes for an op: the panel that edits the layer, the layer, and the control keys to flash. */
export function photoRevealTarget(op: PhotoOp, doc: PhotoDoc): { panel: string | null; layerId?: string; keys: string[] } | null {
  const layerOf = (id: string) => doc.layers.find((l) => l.id === id);
  switch (op.op) {
    case 'add_layer': {
      const mine = [...doc.layers].reverse().find((l) => l.type === op.type);
      const first = op.params ? Object.keys(op.params)[0] : undefined;
      return { panel: panelForLayer(op.type), layerId: mine?.id, keys: first ? [`photo:${op.type}.${first}`, `photo:${op.type}`] : [`photo:${op.type}`] };
    }
    case 'update_layer': {
      const l = layerOf(op.layerId);
      if (!l) return null;
      const first = op.params ? Object.keys(op.params)[0] : undefined;
      return { panel: panelForLayer(l.type), layerId: l.id, keys: first ? [`photo:${l.type}.${first}`, `photo:${l.type}`] : op.opacity !== undefined ? ['photo:layer.opacity'] : [`photo:${l.type}`] };
    }
    case 'set_mask': {
      const l = layerOf(op.layerId);
      return l ? { panel: 'masks', layerId: l.id, keys: ['photo:masks'] } : null;
    }
    case 'move_layer':
    case 'remove_layer': {
      const l = layerOf(op.layerId);
      return l ? { panel: 'layers', layerId: l.id, keys: [`photo:layer.${l.id}`] } : null;
    }
    case 'grey_except':
      return { panel: 'hsl', layerId: op.layerId ?? [...doc.layers].reverse().find((l) => l.type === 'hsl')?.id, keys: ['photo:hsl'] };
    case 'apply_preset':
      return { panel: 'presets', keys: ['photo:presets'] };
    case 'auto_tone':
      return { panel: 'basic', keys: ['photo:basic'] };
    case 'set_geometry':
      return { panel: 'geometry', keys: ['photo:geometry'] };
    case 'add_text': {
      const mine = [...doc.layers].reverse().find((l) => isContentLayer(l) && l.kind === 'text');
      return { panel: 'text', layerId: mine?.id, keys: ['photo:text'] };
    }
    case 'add_shape': {
      const mine = [...doc.layers].reverse().find((l) => isContentLayer(l) && l.kind === 'shape');
      return { panel: 'shape', layerId: mine?.id, keys: ['photo:shape'] };
    }
    case 'update_content': {
      const l = layerOf(op.layerId);
      if (!l) return null;
      const shape = isContentLayer(l) && l.kind === 'shape';
      return { panel: shape ? 'shape' : 'text', layerId: l.id, keys: [shape ? 'photo:shape' : 'photo:text'] };
    }
  }
}

/** MM222: a content layer a Medi op added. */
export type PhotoContentAdded = { kind: 'text' } | { kind: 'shape'; shape: 'rect' | 'ellipse' | 'line' };

export interface PhotoAdapterDeps {
  store: UseBoundStore<StoreApi<PhotoState>>;
  t: Translate;
  histogram: () => Pick<Histogram, 'r' | 'g' | 'b' | 'luma'> | null;
  previewSize: () => { width: number; height: number } | null;
  captureFrame: () => Promise<Blob | null>;
  projectId: () => string | null;
  /** Suggested actions: each runs only on the user's click. */
  onSubjectMask: (layerId: string | null) => void | Promise<void>;
  onHeal: () => void;
  onExport: () => void;
  onOpenTool: (params: Record<string, unknown>) => void;
  /** MM221: the output aspect text is laid out for, and the plan's text-layer cap (null = none known). */
  textEnv?: () => { outputAspect: number; contentLimit: number | null };
  /**
   * MM221: a text (MM222: or shape) op landed; the editor switches to Compose and shapes any new
   * text. `added` lists the content layers the ops added (for `photo_content_layer_added`).
   */
  onTextOps?: (added: PhotoContentAdded[]) => void;
}

interface TokenState {
  id: number;
  after: PhotoDoc;
  depth: number;
}

let tokenSeq = 0;

export function createPhotoAdapter(deps: PhotoAdapterDeps): CopilotAdapter {
  const tokens = new Map<number, TokenState>();
  const live = (tok: CopilotEditToken): TokenState | null => {
    const st = tokens.get(tok.id);
    if (!st) return null;
    const s = deps.store.getState();
    return s.doc === st.after && s.past.length === st.depth && s.gestureDepth === 0 ? st : null;
  };
  return {
    surface: 'photo',
    frameOnMessage: true,
    digest() {
      const s = deps.store.getState();
      if (!s.doc) return '';
      return photoDigest({ doc: s.doc, selection: s.selection, histogram: deps.histogram(), previewSize: deps.previewSize() });
    },
    captureFrame: () => deps.captureFrame(),
    metrics() {
      const h = deps.histogram();
      return h ? metricsFromHistogram(h) : null;
    },
    projectId: () => deps.projectId(),
    apply(summary, ops): CopilotApplyResult {
      const s = deps.store.getState();
      if (!s.doc) return { ok: false, reason: 'validation', errors: ['no photo is open'] };
      if (s.gestureDepth > 0) return { ok: false, reason: 'locked', errors: ['the user is dragging a slider; try again'] };
      const before = s.doc;
      const res = applyPhotoOps(before, ops, {
        histogram: deps.histogram(),
        presetGroupName: (id) => deps.t('photo.presets.groupName', { name: deps.t(`photo.presets.name.${id}`) }),
        ...deps.textEnv?.(),
      });
      if (!res.ok) return res;
      const list = ops as PhotoOp[];
      if (res.doc === before || JSON.stringify(res.doc) === JSON.stringify(before)) {
        return { ok: false, reason: 'validation', errors: ['the edit changes nothing in this photo'] };
      }
      const select = res.touched.length ? res.touched[res.touched.length - 1] : undefined;
      deps.store.getState().mutate(mediLabel(summary), () => res.doc, select);
      if (list.some((o) => o.op === 'add_text' || o.op === 'update_content' || o.op === 'add_shape')) {
        deps.onTextOps?.(list.flatMap((o): PhotoContentAdded[] => (o.op === 'add_text' ? [{ kind: 'text' }] : o.op === 'add_shape' ? [{ kind: 'shape', shape: o.shape }] : [])));
      }
      const after = deps.store.getState();
      tokenSeq += 1;
      const token: CopilotEditToken = { id: tokenSeq };
      tokens.set(token.id, { id: token.id, after: after.doc as PhotoDoc, depth: after.past.length });
      return { ok: true, token, opCount: list.length, opKinds: Array.from(new Set(list.map((o) => o.op))), changes: describePhotoOps(list, before, deps.t), lines: photoChangeLines(list, before, deps.t) };
    },
    preview(ops): CopilotPreviewResult {
      const s = deps.store.getState();
      if (!s.doc) return { ok: false, reason: 'validation', errors: ['no photo is open'] };
      const list = ops as PhotoOp[];
      const env = {
        histogram: deps.histogram(),
        presetGroupName: (id: string) => deps.t('photo.presets.groupName', { name: deps.t(`photo.presets.name.${id}`) }),
        ...deps.textEnv?.(),
      };
      const whole = applyPhotoOps(s.doc, ops, env);
      if (!whole.ok) return whole;
      let running = s.doc;
      const lines: CopilotDiffLine[] = [];
      for (const op of list) {
        const step = applyPhotoOps(running, [op], env);
        if (!step.ok) return step;
        const text = describePhotoOp(op, running, deps.t).join('; ');
        if (text) lines.push({ text, op: op.op, raw: op, ...(op.reason ? { reason: op.reason } : {}), values: photoValueChanges(running, step.doc, deps.t) });
        running = step.doc;
      }
      return { ok: true, lines };
    },
    canReveal(op) {
      const doc = deps.store.getState().doc;
      return !!doc && !!photoRevealTarget(op as PhotoOp, doc);
    },
    reveal(op) {
      const doc = deps.store.getState().doc;
      const target = doc ? photoRevealTarget(op as PhotoOp, doc) : null;
      return target ? photoRevealBridge.request(target) : false;
    },
    canUndo: (tok) => live(tok) !== null,
    undo(tok) {
      if (!live(tok)) return false;
      deps.store.getState().undo();
      tokens.delete(tok.id);
      return true;
    },
    suggest: {
      subject_mask: (p) => deps.onSubjectMask(typeof p.layerId === 'string' ? p.layerId : null),
      heal: () => deps.onHeal(),
      export: () => deps.onExport(),
      open_tool: (p) => deps.onOpenTool(p),
    },
  };
}

export const isLayerType = (t: string): t is LayerType => (LAYER_TYPES as readonly string[]).includes(t);
