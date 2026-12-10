/**
 * Node-only helpers for the MM221 goldens: shape every text layer of a doc
 * body (golden docs are committed SHAPED, so renderers only fill), and produce
 * the shaping golden of one case. Used by `scripts/photo-goldens.ts` and the
 * tests; never by app code.
 */
import { textParamsSchema, type ContentBox, type ShapedText } from '@/lib/photo/photoTypes';
import { nodeEngines, nodeFaceProvider } from './nodeFaces';
import { shapeText } from './shape';
import { shapingBox, type ShapingCase } from './shapingCases';

/** Golden fixture photo size (lib/photo/fixtures/images): text layout uses the doc's output aspect. */
export const GOLDEN_ASPECT = 256 / 192;

export async function shapeCase(c: ShapingCase): Promise<ShapedText> {
  const engines = await nodeEngines();
  const provide = await nodeFaceProvider();
  const params = textParamsSchema.parse(c.params);
  const r = shapeText({ params, box: shapingBox(c), aspect: c.aspect ?? GOLDEN_ASPECT }, engines, provide);
  if (!r.ok) throw new Error(`fonts missing: ${JSON.stringify(r.missing)}`);
  return r.shaped;
}

/** A doc body with every `kind: 'text'` layer's `shaped` filled in (box and params parsed with defaults). */
export async function shapeBody(body: Record<string, unknown>, aspect: number): Promise<Record<string, unknown>> {
  const engines = await nodeEngines();
  const provide = await nodeFaceProvider();
  const layers = ((body.layers as Record<string, unknown>[]) ?? []).map((l) => {
    if (l.kind !== 'text') return l;
    const params = textParamsSchema.parse(l.params ?? {});
    const box = { x: 0.5, y: 0.5, w: 0.6, h: 0.12, rotate: 0, ...(l.box as Partial<ContentBox>) } as ContentBox;
    const r = shapeText({ params, box, aspect }, engines, provide);
    if (!r.ok) throw new Error(`fonts missing: ${JSON.stringify(r.missing)}`);
    return { ...l, box, params, shaped: r.shaped };
  });
  return { ...body, layers };
}
