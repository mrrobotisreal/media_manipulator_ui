/**
 * MM196: the six template starters, shared by the live examples on `/tools/motion` (rendered on
 * the server) and the editor's `/motion/new?template=<kind>` link (in the browser), so the page
 * shows exactly the document the link opens.
 *
 * A starter is a blank document (`blankDoc`) with one template applied by `applyTemplate`, with
 * the same localized placeholder text the editor's Templates menu uses (`vector.templates.
 * placeholder.*`). Logo reveal animates artwork that is already there, so on an empty document
 * its starter first draws a sample mark (a ring and a play triangle, outlines only) for it to
 * draw on.
 *
 * Pure: no DOM, no browser API. `exportAnimatedSvgCss` is the editor's own animated-SVG export
 * (CSS keyframes, no script), so each example is the file a user would download.
 */
import { exportAnimatedSvgCss } from '@/lib/vector/export/css';
import { mapLayers } from '@/lib/vector/layerTree';
import { roundNum } from '@/lib/vector/num';
import { blankDoc } from '@/lib/vector/projects';
import { applyTemplate, TEMPLATE_DEFAULTS, TEMPLATE_KINDS, type TemplateKind, type TemplateOptions } from '@/lib/vector/templates';
import type { Layer, VectorDoc } from '@/lib/vector/vectorTypes';

/** `t` as both sides can supply it: the server adapts `getServerT`, the editor passes i18next's. */
export type Translate = (key: string, vars?: Record<string, unknown>) => string;

/** The query parameter the examples link with: `/motion/new?template=titlePop`. */
export const TEMPLATE_PARAM = 'template';

/** A known template kind, or null for anything else (absent, repeated, unknown, wrong case). */
export function parseTemplateParam(value: unknown): TemplateKind | null {
  return typeof value === 'string' && (TEMPLATE_KINDS as readonly string[]).includes(value) ? (value as TemplateKind) : null;
}

/** The editor URL that opens a new project on one template (the editor is not localized). */
export function templateEditorHref(kind: TemplateKind): string {
  return `/motion/new?${TEMPLATE_PARAM}=${encodeURIComponent(kind)}`;
}

/** `data-track` label for an example (`LABEL_RE` allows lowercase only): `motion.example:title-pop`. */
export function exampleTrackLabel(kind: TemplateKind): string {
  return `motion.example:${kind.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

/** The text a template starts with, from the Templates menu's localized placeholders. */
export function templateTextOptions(kind: TemplateKind, t: Translate): TemplateOptions {
  switch (kind) {
    case 'lowerThird':
      return { text: [t('vector.templates.placeholder.name'), t('vector.templates.placeholder.role')] };
    case 'titlePop':
      return { text: t('vector.templates.placeholder.title') };
    case 'bulletReveal':
      return { text: [1, 2, 3].map((n) => t('vector.templates.placeholder.bullet', { n })) };
    case 'counter':
      return { value: TEMPLATE_DEFAULTS.counter.value };
    case 'badgeBounce':
      return { text: t('vector.templates.placeholder.badge') };
    case 'logoReveal':
      return {};
  }
}

const MARK_ACCENT = '#ff5a36';
const MARK_LIGHT = '#ffffff';

/** A ring and a play triangle, outlines only, centred on the canvas (what Logo reveal draws on). */
export function withSampleMark(doc: VectorDoc): VectorDoc {
  const vb = doc.canvas.viewBox;
  const cx = vb.x + vb.width / 2;
  const cy = vb.y + vb.height / 2;
  const r = Math.min(vb.width, vb.height) * 0.29;
  const stroke = roundNum(Math.max(2, Math.min(vb.width, vb.height) * 0.03));
  const p = (x: number, y: number) => `${roundNum(x)} ${roundNum(y)}`;
  const tri = r * 0.42;
  const mark: Layer[] = [
    { type: 'ellipse', id: 'mark-ring', cx: roundNum(cx), cy: roundNum(cy), rx: roundNum(r), ry: roundNum(r), fill: 'none', stroke: MARK_ACCENT, strokeWidth: stroke, strokeLinecap: 'round' },
    {
      type: 'path',
      id: 'mark-play',
      d: `M ${p(cx - tri * 0.7, cy - tri)} L ${p(cx + tri, cy)} L ${p(cx - tri * 0.7, cy + tri)} Z`,
      fill: 'none',
      stroke: MARK_LIGHT,
      strokeWidth: stroke,
      strokeLinejoin: 'round',
    },
  ];
  return { ...doc, layers: [...doc.layers, ...mark] };
}

/**
 * `base` (a new, empty document by default) with one template applied, or null if the template
 * could not apply. Logo reveal gets the sample mark first when `base` has nothing to reveal.
 */
export function templateStarterDoc(kind: TemplateKind, t: Translate, base: VectorDoc = blankDoc()): VectorDoc | null {
  const doc = kind === 'logoReveal' && base.layers.length === 0 ? withSampleMark(base) : base;
  const r = applyTemplate(doc, kind, templateTextOptions(kind, t));
  return r.ok ? r.doc : null;
}

/**
 * Every layer id (and every track's `layerId`) with `prefix` in front. Six inline SVGs share one
 * HTML document, where ids and `@keyframes` names are global; prefixed, they never collide with
 * each other or with the page. Templates use no `defs`, so nothing else refers to a layer id.
 */
export function prefixLayerIds(doc: VectorDoc, prefix: string): VectorDoc {
  return {
    ...doc,
    layers: mapLayers(doc.layers, (l) => ({ ...l, id: `${prefix}${l.id}` }) as Layer),
    animations: doc.animations.map((tr) => ({ ...tr, layerId: `${prefix}${tr.layerId}` })),
  };
}

/**
 * The document without layer names. The exporter writes a name as `data-name`; the templates'
 * names are English labels for the editor's layer panel, and nobody reads them on the page.
 */
export function withoutLayerNames(doc: VectorDoc): VectorDoc {
  return {
    ...doc,
    layers: mapLayers(doc.layers, (l) => {
      if (!('name' in l) || l.name === undefined) return l;
      const rest: Record<string, unknown> = { ...l };
      delete rest.name;
      return rest as unknown as Layer;
    }),
  };
}

/** The id prefix of one example on the page. */
export const examplePrefix = (kind: TemplateKind) => `ex-${kind}-`;

/**
 * The example's markup: the starter exported as an animated SVG (CSS keyframes, loops), ids
 * prefixed, layer names and the generator comment dropped. Null when the starter or the export fails, so the
 * page shows the card without a stage instead of failing.
 */
export function templateExampleSvg(kind: TemplateKind, t: Translate): string | null {
  const doc = templateStarterDoc(kind, t);
  if (!doc) return null;
  try {
    const svg = exportAnimatedSvgCss(prefixLayerIds(withoutLayerNames(doc), examplePrefix(kind)));
    return svg.replace(/^<!--[^\n]*-->\n/, '').trim();
  } catch {
    return null;
  }
}
