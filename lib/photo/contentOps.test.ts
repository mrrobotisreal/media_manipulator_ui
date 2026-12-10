// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';

import { canonicalPhotoDoc, newPhotoDoc, parsePhotoDoc, type PhotoDoc, type TextLayer } from '@/lib/photo/photoTypes';
import { addTextLayer, alignFor, patchTextBox, patchTextParams, positionBox, reshapeStale, setTextLock, staleTextLayers, type Shaper } from './contentOps';
import { nodeEngines, nodeFaceProvider } from './text/nodeFaces';
import { shapeText, shapedIsCurrent, type FaceProvider, type TextEngines } from './text/shape';

const ASPECT = 1.5;
let shape: Shaper;
let engines: TextEngines;
let provide: FaceProvider;
beforeAll(async () => {
  engines = await nodeEngines();
  provide = await nodeFaceProvider();
  shape = (input) => shapeText(input, engines, provide);
});
const base = (): PhotoDoc => newPhotoDoc(3000, 2000);
const text = (d: PhotoDoc, id: string) => d.layers.find((l) => l.id === id) as TextLayer;

describe('text layer doc ops (MM221)', () => {
  it('adds a shaped text layer on top that round-trips the schema byte for byte', () => {
    const { doc, id } = addTextLayer(base(), { params: { text: 'Hello' } }, ASPECT, shape);
    const l = text(doc, id);
    expect(doc.layers.at(-1)?.id).toBe(id);
    expect(l.kind).toBe('text');
    expect(l.shaped && shapedIsCurrent(l, ASPECT)).toBe(true);
    const r = parsePhotoDoc(JSON.parse(canonicalPhotoDoc(doc)));
    expect(r.ok && canonicalPhotoDoc(r.doc)).toBe(canonicalPhotoDoc(doc));
  });

  it('a text edit re-shapes in the same step; without engines the outlines go stale and reshapeStale fixes them', () => {
    const { doc, id } = addTextLayer(base(), { params: { text: 'One' } }, ASPECT, shape);
    const typed = patchTextParams(doc, id, { text: 'One two' }, ASPECT, shape);
    expect(shapedIsCurrent(text(typed, id), ASPECT)).toBe(true);
    const offline = patchTextParams(typed, id, { text: 'One two three', family: 'Lora' }, ASPECT, null);
    expect(staleTextLayers(offline, ASPECT).map((l) => l.id)).toEqual([id]);
    const fixed = reshapeStale(offline, ASPECT, shape);
    expect(fixed.stale).toBe(0);
    expect(staleTextLayers(fixed.doc, ASPECT)).toEqual([]);
    expect(text(fixed.doc, id).shaped?.fonts[0].family).toBe('Lora');
  });

  it('reshapeStale reports the faces it still needs', () => {
    const { doc, id } = addTextLayer(base(), { params: { text: 'x' } }, ASPECT, null);
    const none: Shaper = (input) => shapeText(input, engines, () => null);
    const r = reshapeStale(doc, ASPECT, none);
    expect(r.stale).toBe(1);
    expect(r.missing).toEqual([{ family: 'Inter', weight: 400 }]);
    expect(text(r.doc, id).shaped).toBeNull();
  });

  it('params are clamped by the schema (unknown family → Inter, bold only where the file ships)', () => {
    const { doc, id } = addTextLayer(base(), { params: { text: 'A' } }, ASPECT, shape);
    expect(text(patchTextParams(doc, id, { family: 'Comic Sans' }, ASPECT, shape), id).params.family).toBe('Inter');
    expect(text(patchTextParams(doc, id, { family: 'Bebas Neue', weight: 700 }, ASPECT, shape), id).params.weight).toBe(400);
    expect(text(patchTextParams(doc, id, { size: 9 }, ASPECT, shape), id).params.size).toBe(0.5);
  });

  it('moving or rotating keeps the outlines; a width change re-wraps only a wrapping box', () => {
    const { doc, id } = addTextLayer(base(), { params: { text: 'A longer line of text that wraps' } }, ASPECT, shape);
    const before = text(doc, id).shaped;
    const moved = patchTextBox(doc, id, { x: 0.3, y: 0.2, rotate: 15 }, ASPECT, shape);
    expect(text(moved, id).shaped).toBe(before);
    const narrow = patchTextBox(moved, id, { w: 0.2 }, ASPECT, shape);
    expect(text(narrow, id).shaped?.runs.length).toBeGreaterThan(before!.runs.length);
    const none = patchTextParams(narrow, id, { wrap: 'none' }, ASPECT, shape);
    expect(text(patchTextBox(none, id, { w: 0.9 }, ASPECT, shape), id).shaped).toBe(text(none, id).shaped);
    expect(text(patchTextBox(doc, id, { rotate: 400 }, ASPECT, shape), id).box.rotate).toBe(180);
  });

  it('lock is absent unless set', () => {
    const { doc, id } = addTextLayer(base(), { params: { text: 'Hi' } }, ASPECT, shape);
    const locked = setTextLock(doc, id, true);
    expect(text(locked, id).lock).toBe(true);
    expect('lock' in text(setTextLock(locked, id, false), id)).toBe(false);
  });

  it('position presets sit 4 % in from the edges and set the alignment', () => {
    expect(positionBox('bottom_right', 0.4, 0.1)).toEqual({ x: 1 - 0.04 - 0.2, y: 1 - 0.04 - 0.05 });
    expect(positionBox('center', 0.4, 0.1)).toEqual({ x: 0.5, y: 0.5 });
    expect(alignFor('top_left')).toBe('left');
    expect(alignFor('bottom')).toBe('center');
  });
});
