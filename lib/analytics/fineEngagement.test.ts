/**
 * MM170: section dwell, heatmap clicks and data-track interactions (ticket acceptance:
 * dwell accounting, rage detection, sampling, label rules, consent gating, nothing in
 * /embed). The contract every prop is checked against mirrors the server's
 * (media-manipulator-analytics internal/ingest/engagement.go): an off-contract event is
 * rejected there, so it must be impossible here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { applyConsent, getConsentDetails, resetConsentStateForTests } from '@/lib/consent/state';

import { HeatmapClickProps, SectionDwellProps, UiInteractionProps } from './events';
import { RageDetector, heatmapLabel, inEditor, isUntrackedPath, viewportBucket } from './engagementRules';
import { startFineEngagement, type FineEngagement } from './fineEngagement';
import { loadFineEngagement } from './fineEngagementLoader';
import { DwellAccumulator, SectionDwellTracker, countsAsVisible } from './sectionDwell';

const SECTION_RE = /^[a-z0-9-]{1,48}$/;
const LABEL_RE = /^[a-z0-9_.:-]{1,64}$/;

/** The server contract, as a predicate. */
function validHeatmap(p: HeatmapClickProps): boolean {
  const keys = Object.keys(p).every((k) => ['section', 'x', 'y', 'viewport_bucket', 'label', 'rage'].includes(k));
  return (
    keys &&
    SECTION_RE.test(p.section) &&
    p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 &&
    ['sm', 'md', 'lg'].includes(p.viewport_bucket) &&
    LABEL_RE.test(p.label) &&
    (p.rage === undefined || typeof p.rage === 'boolean')
  );
}
function validDwell(p: SectionDwellProps): boolean {
  const ids = Object.keys(p.sections);
  return (
    Object.keys(p).every((k) => ['sections', 'order', 'deepest', 'page_height_px', 'viewport_bucket'].includes(k)) &&
    ids.length >= 1 && ids.length <= 40 &&
    ids.every((id) => SECTION_RE.test(id)) &&
    Object.values(p.sections).every((ms) => Number.isInteger(ms) && ms >= 0 && ms <= 3_600_000 && ms % 100 === 0) &&
    (p.order ?? []).every((id) => id in p.sections) &&
    new Set(p.order).size === (p.order ?? []).length &&
    SECTION_RE.test(p.deepest) &&
    Number.isInteger(p.page_height_px) &&
    ['sm', 'md', 'lg'].includes(p.viewport_bucket)
  );
}

type Call = [string, Record<string, unknown>, unknown];
const sink = () => {
  const calls: Call[] = [];
  return { calls, track: vi.fn((n: string, p: unknown, o: unknown) => calls.push([n, p as Record<string, unknown>, o])) };
};

function pointer(type: 'pointerdown' | 'pointerup', target: Element, x: number, y: number, extra: Partial<PointerEventInit> = {}) {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, ...extra });
  Object.defineProperty(e, 'isPrimary', { value: extra.isPrimary ?? true });
  Object.defineProperty(e, 'pointerId', { value: extra.pointerId ?? 1 });
  target.dispatchEvent(e);
}
const tap = (target: Element, x = 10, y = 10) => {
  pointer('pointerdown', target, x, y);
  pointer('pointerup', target, x, y);
};
function box(el: Element, r: { top: number; left: number; width: number; height: number }) {
  el.getBoundingClientRect = () =>
    ({ ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON: () => ({}) }) as DOMRect;
}

let fine: FineEngagement | null = null;
beforeEach(() => {
  document.body.innerHTML = '';
  window.history.pushState(null, '', '/');
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => {
  fine?.stop();
  fine = null;
  vi.restoreAllMocks();
  vi.useRealTimers();
  resetConsentStateForTests();
});

describe('dwell accounting', () => {
  it('counts a section ≥ 50% on screen, or filling ≥ 50% of the viewport', () => {
    expect(countsAsVisible(0, 400, 800)).toBe(true); // fully visible
    expect(countsAsVisible(500, 900, 800)).toBe(true); // 300 of 400 = 75%
    expect(countsAsVisible(700, 1100, 800)).toBe(false); // 100 of 400 = 25%
  });

  it('applies the visible-fraction rule exactly', () => {
    expect(countsAsVisible(600, 1000, 800)).toBe(true); // 200 of 400 = 50%
    expect(countsAsVisible(650, 1050, 800)).toBe(false); // 150 of 400 = 37.5%, 19% of viewport
    expect(countsAsVisible(-2000, 3000, 800)).toBe(true); // taller than the screen, fills it
    expect(countsAsVisible(500, 3000, 800)).toBe(false); // 300 px of a tall section = 37.5% of viewport
    expect(countsAsVisible(400, 3000, 800)).toBe(true); // 400 px = 50% of the viewport
    expect(countsAsVisible(900, 1300, 800)).toBe(false); // below the fold
    expect(countsAsVisible(0, 0, 800)).toBe(false); // collapsed
  });

  it('adds time only while active, once per id per tick, and keeps first-seen order', () => {
    const acc = new DwellAccumulator();
    acc.add([{ id: 'hero', docTop: 0 }, { id: 'faq', docTop: 900 }, { id: 'faq', docTop: 1200 }], 1000, true);
    acc.add([{ id: 'hero', docTop: 0 }], 1000, false); // idle: seen, not counted
    acc.add([{ id: 'pricing', docTop: 400 }], 1040, true);
    const p = acc.snapshot(2400.4, 1280)!;
    expect(p.sections).toEqual({ hero: 1000, faq: 1000, pricing: 1000 });
    expect(p.order).toEqual(['hero', 'faq', 'pricing']);
    expect(p.deepest).toBe('faq');
    expect(p.page_height_px).toBe(2400);
    expect(p.viewport_bucket).toBe('lg');
    expect(validDwell(p)).toBe(true);
  });

  it('is null when nothing accumulated (the event is skipped)', () => {
    const acc = new DwellAccumulator();
    acc.add([{ id: 'hero', docTop: 0 }], 1000, false);
    expect(acc.snapshot(1000, 800)).toBeNull();
  });

  it('caps at 40 sections, keeping the longest, and order stays a subset', () => {
    const acc = new DwellAccumulator();
    for (let i = 0; i < 45; i += 1) acc.add([{ id: `s-${i}`, docTop: i }], 100 * (i + 1), true);
    const p = acc.snapshot(1000, 500)!;
    expect(Object.keys(p.sections)).toHaveLength(40);
    expect(p.sections['s-0']).toBeUndefined();
    expect(p.sections['s-44']).toBe(4500);
    expect(p.viewport_bucket).toBe('sm');
    expect(validDwell(p)).toBe(true);
  });

  it('the tracker counts visible + focused + recently active, with the 30 s window', () => {
    let now = 1_000_000;
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    document.body.innerHTML = '<section data-section="hero"></section><section data-section="below"></section><div data-section="Not Valid"></div>';
    const [hero, below] = [...document.querySelectorAll('section')];
    box(hero, { top: 0, left: 0, width: 1000, height: 600 });
    box(below, { top: 900, left: 0, width: 1000, height: 600 });
    const t = new SectionDwellTracker(() => now);
    t.start();
    for (let i = 0; i < 5; i += 1) {
      now += 1000;
      t.tick();
    }
    now += 31_000; // quiet for > 30 s: no more time (the 2 s gap cap applies to this tick too)
    t.tick();
    now += 1000;
    t.tick();
    window.dispatchEvent(new Event('keydown'));
    now += 1000;
    t.tick();
    const p = t.takeSnapshot()!;
    t.stop();
    expect(p.sections).toEqual({ hero: 6000 });
    expect(p.deepest).toBe('hero');
  });

  it('a hidden tab counts nothing', () => {
    let now = 0;
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.body.innerHTML = '<section data-section="hero"></section>';
    box(document.querySelector('section')!, { top: 0, left: 0, width: 100, height: 100 });
    const t = new SectionDwellTracker(() => now);
    t.start();
    now += 1000;
    t.tick();
    expect(t.takeSnapshot()).toBeNull();
    t.stop();
  });
});

describe('rage detection', () => {
  it('flags the third click within 600 ms inside 24 px', () => {
    const r = new RageDetector();
    expect(r.hit(0, 100, 100)).toBe(false);
    expect(r.hit(200, 110, 105)).toBe(false);
    expect(r.hit(400, 104, 98)).toBe(true);
    expect(r.hit(500, 100, 100)).toBe(true); // and later ones
  });

  it('needs the clicks close in space and in time', () => {
    const r = new RageDetector();
    r.hit(0, 0, 0);
    r.hit(100, 100, 0); // 100 px away
    expect(r.hit(200, 200, 0)).toBe(false);
    const slow = new RageDetector();
    slow.hit(0, 0, 0);
    slow.hit(400, 0, 0);
    expect(slow.hit(700, 0, 0)).toBe(false); // the first one is 700 ms old
  });
});

describe('labels never carry text', () => {
  it('uses the nearest data-track, else tag:role, else the tag, else other', () => {
    document.body.innerHTML = `
      <div data-track="pricing.plan:premium"><button id="a"><span id="a2">Buy Premium now</span></button></div>
      <button id="b" role="tab">Secret tab text</button>
      <a id="c" href="/x?email=a@b.c">My link text</a>
      <p id="d">Some paragraph</p>
      <div data-track="Not A Slug"><button id="e">x</button></div>
      <custom-élément id="f"></custom-élément>`;
    expect(heatmapLabel(document.getElementById('a2'))).toBe('pricing.plan:premium');
    expect(heatmapLabel(document.getElementById('b'))).toBe('button:tab');
    expect(heatmapLabel(document.getElementById('c'))).toBe('a');
    expect(heatmapLabel(document.getElementById('d'))).toBe('p');
    expect(heatmapLabel(document.getElementById('e'))).toBe('button');
    expect(heatmapLabel(document.getElementById('f'))).toBe('other');
    expect(heatmapLabel(null)).toBe('other');
  });

  it('an input click sends its position and label, never its value', () => {
    document.body.innerHTML = '<section data-section="contact-form"><input id="i" value="me@example.com" /></section>';
    const s = sink();
    fine = startFineEngagement(s);
    const input = document.getElementById('i')!;
    box(input.parentElement!, { top: 0, left: 0, width: 200, height: 100 });
    tap(input, 50, 25);
    const [[name, props]] = s.calls;
    expect(name).toBe('heatmap_click');
    expect(props).toEqual({ section: 'contact-form', x: 0.25, y: 0.25, viewport_bucket: viewportBucket(window.innerWidth), label: 'input' });
    expect(JSON.stringify(s.calls)).not.toContain('example');
  });
});

describe('heatmap clicks', () => {
  it('sends section-relative, clamped coordinates that pass the server contract', () => {
    document.body.innerHTML = '<section data-section="pricing-plans"><button data-track="pricing.plan:pro" id="b">Pro</button></section><p id="loose">x</p>';
    const s = sink();
    fine = startFineEngagement(s);
    box(document.querySelector('section')!, { top: 100, left: 50, width: 400, height: 200 });
    tap(document.getElementById('b')!, 250, 150);
    tap(document.getElementById('b')!, 9999, -50); // outside the box: clamped
    tap(document.getElementById('loose')!, 5, 5); // no section: body
    const clicks = s.calls.filter(([n]) => n === 'heatmap_click').map(([, p]) => p as unknown as HeatmapClickProps);
    expect(clicks[0]).toMatchObject({ section: 'pricing-plans', x: 0.5, y: 0.25, label: 'pricing.plan:pro' });
    expect(clicks[1]).toMatchObject({ x: 1, y: 0 });
    expect(clicks[2]).toMatchObject({ section: 'body', label: 'p' });
    expect(clicks.every(validHeatmap)).toBe(true);
  });

  it('ignores drags over 8 px and non-primary buttons', () => {
    document.body.innerHTML = '<section data-section="s"><div id="t"></div></section>';
    const s = sink();
    fine = startFineEngagement(s);
    const t = document.getElementById('t')!;
    pointer('pointerdown', t, 0, 0);
    pointer('pointerup', t, 9, 0);
    pointer('pointerdown', t, 0, 0, { button: 2 });
    pointer('pointerup', t, 0, 0, { button: 2 });
    pointer('pointerdown', t, 0, 0);
    pointer('pointerup', t, 6, 5); // 7.8 px: a click
    expect(s.calls.filter(([n]) => n === 'heatmap_click')).toHaveLength(1);
  });

  it('marks rage clicks', () => {
    document.body.innerHTML = '<section data-section="s"><div id="t"></div></section>';
    vi.useFakeTimers();
    const s = sink();
    fine = startFineEngagement(s);
    const t = document.getElementById('t')!;
    tap(t, 10, 10);
    tap(t, 12, 10);
    tap(t, 10, 14);
    const rage = s.calls.map(([, p]) => p.rage);
    expect(rage).toEqual([undefined, undefined, true]);
  });

  it('samples editor clicks at 25% per page view, everything else at 100%', () => {
    document.body.innerHTML = '<div data-section="editor"><div data-section="editor-timeline" id="tl"></div></div><section data-section="tool-faq" id="faq"></section>';
    const draws = [0.9, 0.1];
    const s = sink();
    fine = startFineEngagement(s, { random: () => draws.shift() ?? 0.5 });
    tap(document.getElementById('tl')!); // draw 0.9: not sampled
    tap(document.getElementById('faq')!); // marketing: always
    expect(s.calls.map(([, p]) => p.section)).toEqual(['tool-faq']);
    fine.newPage(); // draw 0.1: sampled
    tap(document.getElementById('tl')!);
    expect(s.calls.map(([, p]) => p.section)).toEqual(['tool-faq', 'editor-timeline']);
  });

  it('treats the editor routes as editors', () => {
    expect(inEditor(null, '/motion/abc')).toBe(true);
    expect(inEditor(null, '/photo/abc')).toBe(true);
    expect(inEditor(null, '/tools/motion')).toBe(false);
  });

  it('sends nothing at all inside /embed and /dr', () => {
    expect(isUntrackedPath('/embed/content-studio')).toBe(true);
    expect(isUntrackedPath('/dr')).toBe(true);
    expect(isUntrackedPath('/drafts')).toBe(false);
    window.history.pushState(null, '', '/embed/content-studio');
    document.body.innerHTML = '<section data-section="editor"><button data-track="x.y" id="b"></button></section>';
    const s = sink();
    fine = startFineEngagement(s, { random: () => 0 });
    tap(document.getElementById('b')!);
    document.getElementById('b')!.click();
    fine.leave();
    expect(s.track).not.toHaveBeenCalled();
  });
});

describe('ui_interaction', () => {
  it('sends click / switch / toggle / play / pause with closed values', () => {
    document.body.innerHTML = `
      <button id="cta" data-track="home.hero:choose-file">Choose</button>
      <button id="theme" data-track="nav.theme" data-track-action="switch" data-track-value="dark"></button>
      <button id="bad" data-track="x.y" data-track-action="explode" data-track-value="Free Text!"></button>
      <details id="faq" data-track="tool.faq.q1"><summary>Q</summary></details>
      <audio id="radio" data-track="voices.radio:obsidian" data-track-value="en"></audio>`;
    const s = sink();
    fine = startFineEngagement(s);
    document.getElementById('cta')!.click();
    document.getElementById('theme')!.click();
    document.getElementById('bad')!.click();
    const faq = document.getElementById('faq') as HTMLDetailsElement;
    faq.open = true;
    faq.dispatchEvent(new Event('toggle'));
    const radio = document.getElementById('radio')!;
    radio.dispatchEvent(new Event('play'));
    radio.dispatchEvent(new Event('pause'));
    const ui = s.calls.filter(([n]) => n === 'ui_interaction').map(([, p]) => p as unknown as UiInteractionProps);
    expect(ui).toEqual([
      { name: 'home.hero:choose-file', action: 'click' },
      { name: 'nav.theme', action: 'switch', value: 'dark' },
      { name: 'x.y', action: 'click' },
      { name: 'tool.faq.q1', action: 'toggle', value: 'open' },
      { name: 'voices.radio:obsidian', action: 'play', value: 'en' },
      { name: 'voices.radio:obsidian', action: 'pause', value: 'en' },
    ]);
  });

  it('never duplicates a catalog product event (data-track-via)', () => {
    document.body.innerHTML = `
      <section data-section="pricing-plans"><button id="buy" data-track="pricing.plan:pro" data-track-via="upgrade_cta_clicked">Pro</button></section>
      <audio id="demo" data-track="voices.radio:obsidian" data-track-via="feature_used"></audio>`;
    const s = sink();
    fine = startFineEngagement(s);
    tap(document.getElementById('buy')!);
    document.getElementById('buy')!.click();
    const demo = document.getElementById('demo')!;
    demo.dispatchEvent(new Event('play'));
    demo.dispatchEvent(new Event('pause'));
    expect(s.calls.map(([n, p]) => `${n}:${p.label ?? p.action}`)).toEqual([
      'heatmap_click:pricing.plan:pro', // the heatmap still names it
      'ui_interaction:pause', // a media `via` covers play only
    ]);
  });
});

describe('section_dwell at page leave', () => {
  it('sends a contract-valid event under the page being left, then starts over', () => {
    vi.useFakeTimers();
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    document.body.innerHTML = '<section data-section="home-hero"></section>';
    box(document.querySelector('section')!, { top: 0, left: 0, width: 1000, height: 500 });
    const s = sink();
    fine = startFineEngagement(s, { trackOptions: () => ({ tool_slug: 'motion' }) });
    window.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(3000);
    fine.leave('/es/pricing');
    fine.leave('/es/pricing'); // nothing new: no second event
    const dwell = s.calls.filter(([n]) => n === 'section_dwell');
    expect(dwell).toHaveLength(1);
    expect(validDwell(dwell[0][1] as unknown as SectionDwellProps)).toBe(true);
    expect(dwell[0][1]).toMatchObject({ sections: { 'home-hero': 3000 }, order: ['home-hero'], deepest: 'home-hero' });
    expect(dwell[0][2]).toEqual({ tool_slug: 'motion', pathname: '/es/pricing' });
  });
});

describe('consent gating (the lazy chunk)', () => {
  const client = () => ({ ...sink(), flushSync: vi.fn() });
  const flushIdle = async () => {
    vi.advanceTimersByTime(2000);
    vi.useRealTimers();
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
  };

  it('never loads without consent, loads after idle once granted, stops on withdrawal', async () => {
    vi.useFakeTimers();
    const c = client();
    const handle = loadFineEngagement(c);
    await flushIdle();
    expect(getConsentDetails().analytics).toBe('unset');
    expect(handle.active()).toBe(false);

    vi.useFakeTimers();
    applyConsent({ ...getConsentDetails(), analytics: 'granted' }, false);
    expect(handle.active()).toBe(false); // not before idle
    await flushIdle();
    expect(handle.active()).toBe(true);

    applyConsent({ ...getConsentDetails(), analytics: 'denied' }, false);
    expect(handle.active()).toBe(false);
    handle.stop();
  });

  it('respects a caller rule (the editors: stored consent only)', async () => {
    vi.useFakeTimers();
    applyConsent({ ...getConsentDetails(), analytics: 'granted' }, false);
    const handle = loadFineEngagement(client(), { allowed: () => false });
    await flushIdle();
    expect(handle.active()).toBe(false);
    handle.stop();
  });
});

describe('performance: the engagement code is one lazy chunk', () => {
  it('nothing reaches fineEngagement / sectionDwell / engagementRules statically', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const root = join(__dirname, '..', '..');
    const files = [
      'lib/analytics/AnalyticsProvider.tsx',
      'lib/analytics/fineEngagementLoader.ts',
      'lib/analytics/index.ts',
      'lib/analytics/client.ts',
      'app/providers.tsx',
      'components/vector/use-vector-analytics.ts',
      'components/photo/use-photo-analytics.ts',
    ];
    for (const f of files) {
      const src = readFileSync(join(root, f), 'utf8');
      const statics = [...src.matchAll(/^import\s+(?!type\b)[^;]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
      expect(statics.filter((i) => /fineEngagement$|sectionDwell|engagementRules/.test(i)), f).toEqual([]);
    }
    expect(readFileSync(join(root, 'lib/analytics/fineEngagementLoader.ts'), 'utf8')).toContain("import('./fineEngagement')");
  });
});

describe('web_vital pathname', () => {
  it('is the measured (navigation) page, locale-neutral, without query', async () => {
    const { measuredPathname } = await import('./webVitals');
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      { name: 'https://www.media-manipulator.com/es/tools/compress-video?x=1#y' } as PerformanceEntry,
    ]);
    expect(measuredPathname('/somewhere-else')).toBe('/tools/compress-video');
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([]);
    expect(measuredPathname('/de/pricing')).toBe('/pricing');
  });
});
