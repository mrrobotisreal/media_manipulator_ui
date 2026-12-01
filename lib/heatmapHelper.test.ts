/**
 * MM172: the admin heatmap preview. The helper answers only inside a frame with `?heatmap=1`,
 * only to the admin origin, with every valid `[data-section]` box in document coordinates; and
 * while a page is that preview the analytics client captures nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isAllowedParentOrigin, isHeatmapPreview, resetHeatmapPreviewForTests } from './heatmapPreview';
import { PING_MESSAGE, SECTIONS_MESSAGE, measureSections, startHeatmapHelper } from './heatmapHelper';

const ADMIN = 'https://admin.media-manipulator.com';

function setUrl(search: string) {
  window.history.replaceState(null, '', `/pricing${search}`);
}

function framed(parentPost: ReturnType<typeof vi.fn>) {
  const parent = { postMessage: parentPost } as unknown as Window;
  vi.spyOn(window, 'parent', 'get').mockReturnValue(parent);
  return parent;
}

function box(el: HTMLElement, r: { left: number; top: number; width: number; height: number }) {
  el.getBoundingClientRect = () => ({ ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON: () => r }) as DOMRect;
}

beforeEach(() => {
  resetHeatmapPreviewForTests();
  document.body.innerHTML = '';
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  setUrl('');
});

describe('isHeatmapPreview', () => {
  it('needs both the flag and a parent frame', () => {
    setUrl('?heatmap=1');
    expect(isHeatmapPreview()).toBe(false); // top-level tab
    resetHeatmapPreviewForTests();
    framed(vi.fn());
    setUrl('?heatmap=0');
    expect(isHeatmapPreview()).toBe(false);
    resetHeatmapPreviewForTests();
    setUrl('');
    expect(isHeatmapPreview()).toBe(false); // e.g. CreaTV's /embed frame
    resetHeatmapPreviewForTests();
    setUrl('?utm_source=x&heatmap=1');
    expect(isHeatmapPreview()).toBe(true);
  });

  it('allows only the admin origin outside next dev', () => {
    expect(isAllowedParentOrigin(ADMIN)).toBe(true);
    expect(isAllowedParentOrigin('http://localhost:3172')).toBe(false);
    expect(isAllowedParentOrigin('https://admin.media-manipulator.com.evil.io')).toBe(false);
    expect(isAllowedParentOrigin('')).toBe(false);
  });
});

describe('measureSections', () => {
  it('reports valid, visible sections in document coordinates and document order', () => {
    document.body.innerHTML =
      '<header data-section="site-nav"></header><section data-section="home-hero"></section>' +
      '<section data-section="Bad Id"></section><section data-section="hidden"></section>';
    const [nav, hero, bad, hidden] = Array.from(document.querySelectorAll<HTMLElement>('[data-section]'));
    box(nav, { left: 0, top: -100, width: 1440, height: 64 });
    box(hero, { left: 0, top: 0, width: 1440, height: 600.04 });
    box(bad, { left: 0, top: 700, width: 10, height: 10 });
    box(hidden, { left: 0, top: 0, width: 0, height: 0 });
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(100);
    expect(measureSections()).toEqual([
      { id: 'site-nav', x: 0, y: 0, w: 1440, h: 64 },
      { id: 'home-hero', x: 0, y: 100, w: 1440, h: 600 },
    ]);
  });
});

describe('startHeatmapHelper', () => {
  it('posts the boxes to the admin origin and answers its pings only', () => {
    const post = vi.fn();
    const parent = framed(post);
    vi.spyOn(document, 'referrer', 'get').mockReturnValue(`${ADMIN}/pages/~`);
    document.body.innerHTML = '<section data-section="home-hero"></section>';
    box(document.querySelector('section')!, { left: 0, top: 0, width: 800, height: 400 });

    const stop = startHeatmapHelper();
    expect(post).toHaveBeenCalledTimes(1);
    const [msg, target] = post.mock.calls[0];
    expect(target).toBe(ADMIN);
    expect(msg).toMatchObject({ type: SECTIONS_MESSAGE, rects: [{ id: 'home-hero', x: 0, y: 0, w: 800, h: 400 }] });
    expect(typeof msg.docHeight).toBe('number');
    expect(typeof msg.viewportWidth).toBe('number');

    window.dispatchEvent(new MessageEvent('message', { data: { type: PING_MESSAGE }, origin: 'https://evil.io', source: parent }));
    expect(post).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new MessageEvent('message', { data: { type: PING_MESSAGE }, origin: ADMIN, source: window }));
    expect(post).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new MessageEvent('message', { data: { type: PING_MESSAGE }, origin: ADMIN, source: parent }));
    expect(post).toHaveBeenCalledTimes(2);
    stop();
  });

  it('stays silent for any other parent', () => {
    const post = vi.fn();
    framed(post);
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://evil.io/');
    startHeatmapHelper()();
    expect(post).not.toHaveBeenCalled();
  });
});

describe('analytics inside the preview', () => {
  it('the client neither starts nor captures', async () => {
    framed(vi.fn());
    setUrl('?heatmap=1');
    vi.resetModules();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const beacon = vi.fn(() => true);
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true });
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const { analytics } = await import('./analytics/client');
    const { EVENTS } = await import('./analytics/events');
    const stop = analytics.start();
    analytics.track(EVENTS.PAGE_VIEW, { page_title: 't', is_initial: true });
    analytics.flushSync();
    stop();
    expect(analytics.queueSize()).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });

  it('consent resolution makes no request and stores nothing', async () => {
    framed(vi.fn());
    setUrl('?heatmap=1');
    vi.resetModules();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const { initConsent } = await import('./consent');
    const details = await initConsent();
    expect(details.analytics).toBe('unset');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });
});

describe('first load', () => {
  it('the measuring code is reached only by import(), inside the preview', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    const { join } = await import('node:path');
    const root = join(__dirname, '..');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
        const rel = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(rel);
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) files.push(rel);
      }
    };
    ['app', 'components', 'lib'].forEach(walk);
    const staticImport = /^import\s+(?!type\b)[^;]*?from\s+['"][^'"]*heatmapHelper['"]/m;
    expect(files.filter((f) => staticImport.test(readFileSync(join(root, f), 'utf8')))).toEqual([]);
    const island = readFileSync(join(root, 'components/heatmap-helper.tsx'), 'utf8');
    expect(island).toMatch(/if \(!isHeatmapPreview\(\)\) return;/);
    expect(island).toMatch(/import\('@\/lib\/heatmapHelper'\)/);
  });
});
