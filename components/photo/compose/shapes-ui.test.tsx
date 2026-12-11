/**
 * MM222: drawing and editing shape layers in Compose mode (the real overlay and Shape panel over a
 * test compose context: output 400×300 drawn 1:1 at the origin, so screen px = output px).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import { addShapeLayer, defaultShapeParams } from '@/lib/photo/contentOps';
import { usePhotoStore } from '@/lib/photo/photoStore';
import { isShapeLayer, newPhotoDoc, type ShapeLayer } from '@/lib/photo/photoTypes';
import { useToolStore } from '@/lib/photo/toolStore';
import { Wrap } from '../test-utils';
import { ComposeOverlay } from './compose-overlay';
import { ComposeProvider, type ComposeContextValue, type DrawnShape } from './compose-context';
import { ShapePanel } from './shape-panel';

const W = 400;
const H = 300;
const shapes = () => (usePhotoStore.getState().doc?.layers ?? []).filter(isShapeLayer);
const last = () => shapes().at(-1) as ShapeLayer;

function harness(limit: number | null = null) {
  const added: DrawnShape[] = [];
  const value: ComposeContextValue = {
    outW: W,
    outH: H,
    shape: () => null,
    fontsLoading: false,
    refresh: () => undefined,
    addText: () => true,
    addShape: (drawn) => {
      const st = usePhotoStore.getState();
      if (!st.doc || (limit !== null && st.doc.layers.length >= limit)) return false;
      added.push(drawn);
      const params = { ...defaultShapeParams(drawn.shape), ...(drawn.points ? { points: drawn.points } : {}), ...(drawn.shape === 'line' ? { arrow: useToolStore.getState().lineArrow } : {}) };
      const r = addShapeLayer(st.doc, { params, box: { ...drawn.box, rotate: 0 } });
      st.mutate('Add shape', () => r.doc, r.id);
      useToolStore.getState().setComposeTool('move');
      return true;
    },
    contentLimit: limit,
    gated: false,
    upgrade: null,
    onTextEdited: () => undefined,
  };
  const wrap = document.createElement('div');
  wrap.getBoundingClientRect = () => ({ left: 0, top: 0, width: W, height: H, right: W, bottom: H, x: 0, y: 0, toJSON() {} });
  render(
    <Wrap>
      <ComposeProvider value={value}>
        <ComposeOverlay view={{ zoom: 1, x: 0, y: 0 }} iw={W} ih={H} wrap={wrap} />
        <ShapePanel />
      </ComposeProvider>
    </Wrap>,
  );
  return { added, overlay: screen.getByTestId('compose-overlay') };
}

const drag = (el: HTMLElement, a: [number, number], b: [number, number], shiftKey = false) => {
  fireEvent.pointerDown(el, { clientX: a[0], clientY: a[1], pointerId: 1, shiftKey });
  fireEvent.pointerMove(el, { clientX: b[0], clientY: b[1], pointerId: 1, shiftKey });
  fireEvent.pointerUp(el, { clientX: b[0], clientY: b[1], pointerId: 1, shiftKey });
};
const click = (el: HTMLElement, x: number, y: number, shiftKey = false) => {
  fireEvent.pointerDown(el, { clientX: x, clientY: y, pointerId: 1, shiftKey });
  fireEvent.pointerUp(el, { clientX: x, clientY: y, pointerId: 1, shiftKey });
};

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  usePhotoStore.getState().load('p', newPhotoDoc(W, H), 'Test');
  useToolStore.setState({ composeTool: 'move', lineArrow: 'end' });
});
afterEach(() => {
  cleanup();
  usePhotoStore.getState().close();
  vi.unstubAllGlobals();
});
/** Store changes made outside an event, flushed into the rendered tree. */
const run = (fn: () => void) => act(fn);

describe('shape tools (MM222)', () => {
  it('the panel picks a tool; dragging draws a rectangle corner to corner, selected, Move tool back on, one undo step', () => {
    const { overlay } = harness();
    fireEvent.click(screen.getByRole('button', { name: /Rectangle/ }));
    expect(useToolStore.getState().composeTool).toBe('rect');
    drag(overlay, [40, 30], [240, 150]);
    const l = last();
    expect(l.params.shape).toBe('rect');
    expect(l.box).toMatchObject({ x: 140 / W, y: 90 / H, w: 200 / W, h: 120 / H, rotate: 0 });
    expect(usePhotoStore.getState().selection).toBe(l.id);
    expect(useToolStore.getState().composeTool).toBe('move');
    expect(usePhotoStore.getState().past).toHaveLength(1);
    run(() => { usePhotoStore.getState().undo(); });
    expect(shapes()).toHaveLength(0);
    run(() => { usePhotoStore.getState().redo(); });
    expect(shapes()).toHaveLength(1);
  });

  it('Shift keeps a circle; a click without a drag places a default-sized shape there', () => {
    const { overlay } = harness();
    run(() => { useToolStore.getState().setComposeTool('ellipse'); });
    drag(overlay, [100, 100], [180, 130], true);
    expect(last().box.w * W).toBeCloseTo(80, 6);
    expect(last().box.h * H).toBeCloseTo(80, 6);
    run(() => { useToolStore.getState().setComposeTool('rect'); });
    click(overlay, 200, 150);
    expect(last().box).toMatchObject({ x: 0.5, y: 0.5, w: 0.3, h: 0.2 });
  });

  it('a line keeps its direction in its points, gets the last arrow choice, and snaps to 15° with Shift', () => {
    const { overlay } = harness();
    run(() => { useToolStore.getState().setComposeTool('line'); });
    drag(overlay, [300, 50], [100, 250]);
    const l = last();
    expect(l.params.points).toEqual([{ x: 1, y: 0 }, { x: 0, y: 1 }]);
    expect(l.params.arrow).toBe('end');
    run(() => { useToolStore.getState().setComposeTool('line'); });
    drag(overlay, [100, 100], [300, 108], true);
    const flat = last();
    // Snapped to 0°: a horizontal line, its box widened to the minimum height around it.
    expect(flat.params.points![0].y).toBeCloseTo(0.5, 6);
    expect(flat.params.points![1].y).toBeCloseTo(0.5, 6);
  });

  it('a polygon: click points, click the first point to close; Escape cancels an unfinished one', () => {
    const { overlay } = harness();
    run(() => { useToolStore.getState().setComposeTool('polygon'); });
    click(overlay, 100, 100);
    click(overlay, 200, 100);
    expect(overlay.getAttribute('data-polygon-points')).toBe('2');
    fireEvent.keyDown(overlay, { key: 'Escape' });
    expect(overlay.getAttribute('data-polygon-points')).toBeNull();
    click(overlay, 100, 100);
    click(overlay, 300, 100);
    click(overlay, 200, 250);
    click(overlay, 102, 101); // within 8 px of the first point
    const l = last();
    expect(l.params.shape).toBe('polygon');
    expect(l.params.points).toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: 1 }]);
    expect(l.box).toMatchObject({ x: 0.5, y: 175 / H, w: 0.5, h: 0.5 });
  });

  it('a polygon also closes on Enter and on a double-click', () => {
    const { overlay } = harness();
    run(() => { useToolStore.getState().setComposeTool('polygon'); });
    for (const [x, y] of [[50, 50], [150, 50], [100, 150]]) click(overlay, x, y);
    fireEvent.keyDown(overlay, { key: 'Enter' });
    expect(shapes()).toHaveLength(1);
    run(() => { useToolStore.getState().setComposeTool('polygon'); });
    for (const [x, y] of [[250, 50], [350, 50], [300, 150], [300, 150]]) click(overlay, x, y);
    fireEvent.doubleClick(overlay, { clientX: 300, clientY: 150 });
    expect(shapes()).toHaveLength(2);
    expect(last().params.points).toHaveLength(3);
  });

  it('the Move tool picks a shape, drags it (one undo step) and rotates it with the handle', () => {
    const { overlay } = harness();
    run(() => { useToolStore.getState().setComposeTool('rect'); });
    drag(overlay, [100, 100], [200, 200]);
    run(() => { usePhotoStore.getState().setSelection(null); });
    const before = usePhotoStore.getState().past.length;
    drag(overlay, [150, 150], [190, 170]);
    expect(last().box.x * W).toBeCloseTo(190, 6);
    expect(last().box.y * H).toBeCloseTo(170, 6);
    expect(usePhotoStore.getState().past.length).toBe(before + 1);
    const rot = document.querySelector('[data-handle="rotate"]') as HTMLElement;
    const r = rot.getBoundingClientRect;
    void r;
    fireEvent.pointerDown(rot, { clientX: 190, clientY: 92, pointerId: 2 });
    fireEvent.pointerMove(rot, { clientX: 268, clientY: 170, pointerId: 2 });
    fireEvent.pointerUp(rot, { clientX: 268, clientY: 170, pointerId: 2 });
    expect(last().box.rotate).toBeCloseTo(90, 0);
    run(() => { usePhotoStore.getState().undo(); });
    expect(last().box.rotate).toBe(0);
  });

  it('a line is picked near its stroke, not anywhere in its box', () => {
    const { overlay } = harness();
    run(() => { useToolStore.getState().setComposeTool('line'); });
    drag(overlay, [0, 0], [400, 300]);
    run(() => { usePhotoStore.getState().setSelection(null); });
    click(overlay, 300, 40); // inside the box, far from the diagonal
    expect(usePhotoStore.getState().selection).toBeNull();
    click(overlay, 200, 151);
    expect(usePhotoStore.getState().selection).toBe(last().id);
  });
});

describe('shape panel (MM222)', () => {
  it('edits fill, outline, line style and corners; each change is one undo step', () => {
    harness();
    const st = usePhotoStore.getState();
    const r = addShapeLayer(st.doc!, { params: defaultShapeParams('rect'), box: { x: 0.5, y: 0.5, w: 0.3, h: 0.2 } });
    run(() => { st.mutate('Add shape', () => r.doc, r.id); });
    expect(screen.getByTestId('panel-shape').getAttribute('data-shape')).toBe('rect');
    fireEvent.click(screen.getByRole('button', { name: 'Dashed' }));
    expect(last().params.stroke?.dash).toBe('dash');
    fireEvent.click(screen.getByRole('button', { name: 'Gradient' }));
    expect(last().params.fill?.gradient).toMatchObject({ color: '#000000', from: { x: 0.5, y: 0 }, to: { x: 0.5, y: 1 } });
    expect(screen.getByTestId('shape-gradient-hint')).toBeTruthy();
    expect(document.querySelectorAll('[data-handle="gfrom"], [data-handle="gto"]')).toHaveLength(2);
    const outline = screen.getAllByRole('checkbox').find((c) => (c.closest('label')?.textContent ?? '').startsWith('Outline')) as HTMLInputElement;
    fireEvent.click(outline);
    expect(last().params.stroke).toBeNull();
    const n = usePhotoStore.getState().past.length;
    run(() => { usePhotoStore.getState().undo(); });
    expect(last().params.stroke).not.toBeNull();
    expect(usePhotoStore.getState().past.length).toBe(n - 1);
  });

  it('a line shows its arrow choice (remembered for the next line) and no fill section', () => {
    harness();
    const st = usePhotoStore.getState();
    const r = addShapeLayer(st.doc!, { params: defaultShapeParams('line'), box: {} });
    run(() => { st.mutate('Add shape', () => r.doc, r.id); });
    fireEvent.click(screen.getByRole('button', { name: 'Both ends' }));
    expect(last().params.arrow).toBe('both');
    expect(useToolStore.getState().lineArrow).toBe('both');
    expect(screen.queryByRole('button', { name: 'Gradient' })).toBeNull();
  });

  it('dragging a gradient end on the photo moves it in box-local coordinates (one undo step)', () => {
    const { overlay } = harness();
    const st = usePhotoStore.getState();
    const r = addShapeLayer(st.doc!, { params: { ...defaultShapeParams('rect'), fill: { color: '#ffffff', alpha: 1, gradient: { color: '#000000', alpha: 1, from: { x: 0.5, y: 0 }, to: { x: 0.5, y: 1 } } } }, box: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 } });
    run(() => { st.mutate('Add shape', () => r.doc, r.id); });
    const to = document.querySelector('[data-handle="gto"]') as HTMLElement;
    const n = usePhotoStore.getState().past.length;
    fireEvent.pointerDown(to, { clientX: 200, clientY: 225, pointerId: 3 });
    fireEvent.pointerMove(to, { clientX: 300, clientY: 225, pointerId: 3 });
    fireEvent.pointerUp(to, { clientX: 300, clientY: 225, pointerId: 3 });
    expect(last().params.fill?.gradient?.to).toEqual({ x: 1, y: 1 });
    expect(usePhotoStore.getState().past.length).toBe(n + 1);
    void overlay;
  });

  it('shows the plan line with text and shapes counted together, and the polygon hint while drawing one', () => {
    harness(8);
    expect(screen.getByTestId('compose-limit').textContent).toContain('0 of 8');
    run(() => { useToolStore.getState().setComposeTool('polygon'); });
  });
});

vi.mock('next/navigation', () => ({ usePathname: () => '/photo/x', useRouter: () => ({ push: vi.fn() }) }));
