/**
 * MM196: the six template starters behind the live examples on /tools/motion and the editor's
 * `/motion/new?template=<kind>` link (decisions 2 to 4, 7).
 */
import { describe, expect, it } from 'vitest';

import { locales } from '@/i18n/locales';
import { LABEL_RE } from '@/lib/analytics/engagementRules';
import { getServerMetadataT } from '@/lib/i18n/server';
import { blankDoc } from '@/lib/vector/projects';
import { TEMPLATE_KINDS } from '@/lib/vector/templates';
import { docIntegrityIssues, parseVectorDoc } from '@/lib/vector/vectorTypes';

import {
  exampleTrackLabel,
  parseTemplateParam,
  prefixLayerIds,
  templateEditorHref,
  templateExampleSvg,
  templateStarterDoc,
  withSampleMark,
  type Translate,
} from './templateExamples';

const serverT = (locale: string): Translate => {
  const t = getServerMetadataT('interface', locale);
  return (key, vars) => t(key, { values: (vars ?? {}) as Record<string, string | number> });
};
const en = serverT('en-US');

/** Decision 2: all six together stay under 60 KB of markup. */
const EXAMPLES_BUDGET_BYTES = 60 * 1024;

describe('template examples (MM196)', () => {
  it.each(TEMPLATE_KINDS)('%s renders as a self-playing, looping animated SVG (CSS keyframes, no script)', (kind) => {
    const svg = templateExampleSvg(kind, en)!;
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    expect(svg).toMatch(/<style>[\s\S]*@keyframes mm-ex-/);
    expect(svg).toContain('animation-iteration-count: infinite;');
    expect(svg).not.toMatch(/<script|<!--|prefers-reduced-motion|data-name=/);
    // Every id (and every rule) is scoped to this example.
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(id.startsWith(`ex-${kind}-`), id).toBe(true);
    for (const sel of svg.matchAll(/^\s+#([\w-]+) \{/gm)) expect(sel[1].startsWith(`ex-${kind}-`)).toBe(true);
  });

  it('no id repeats across the six examples on one page', () => {
    const all = TEMPLATE_KINDS.flatMap((k) => [...templateExampleSvg(k, en)!.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    expect(new Set(all).size).toBe(all.length);
  });

  it.each(locales.map((l) => [l.code]))('all six weigh under 60 KB of markup (%s)', (code) => {
    const bytes = TEMPLATE_KINDS.reduce((sum, k) => sum + Buffer.byteLength(templateExampleSvg(k, serverT(code)) ?? '', 'utf8'), 0);
    expect(bytes).toBeGreaterThan(10_000);
    expect(bytes, `${code}: ${bytes} bytes`).toBeLessThan(EXAMPLES_BUDGET_BYTES);
  });

  it('the text inside is the Templates menu placeholders, localized (decision 4)', () => {
    const ru = serverT('ru-RU');
    expect(templateExampleSvg('titlePop', ru)).toContain('>Ваш заголовок</text>');
    expect(templateExampleSvg('lowerThird', ru)).toContain('>Ваше имя</text>');
    expect(templateExampleSvg('bulletReveal', ru)).toContain('>Пункт 2</text>');
    expect(templateExampleSvg('badgeBounce', serverT('de-DE'))).toContain('>NEU</text>');
    expect(templateExampleSvg('titlePop', en)).toContain('>Your headline</text>');
  });

  it('a starter is a valid document with the template\'s layers; logo reveal draws a sample mark first', () => {
    for (const kind of TEMPLATE_KINDS) {
      const doc = templateStarterDoc(kind, en)!;
      expect(parseVectorDoc(doc).ok, kind).toBe(true);
      expect(docIntegrityIssues(doc), kind).toEqual([]);
      expect(doc.layers.length, kind).toBeGreaterThan(0);
      expect(doc.animations.length, kind).toBeGreaterThan(0);
    }
    const title = templateStarterDoc('titlePop', en)!;
    expect(title.layers.map((l) => [l.type, l.id])).toEqual([['text', 'title-1']]);
    const logo = templateStarterDoc('logoReveal', en)!;
    expect(logo.layers.map((l) => l.id)).toEqual(['mark-ring', 'mark-play']);
    expect(logo.animations.map((tr) => tr.property)).toEqual(['strokeDashoffset', 'strokeDashoffset']);
    // On a document that already has artwork, logo reveal acts on it and adds no sample mark.
    const own = withSampleMark(blankDoc());
    expect(templateStarterDoc('logoReveal', en, { ...own, layers: own.layers.slice(1) })!.layers.map((l) => l.id)).toEqual(['mark-play']);
  });

  it('prefixLayerIds renames layers and tracks together', () => {
    const doc = prefixLayerIds(templateStarterDoc('badgeBounce', en)!, 'p-');
    const ids = new Set<string>();
    const walk = (ls: typeof doc.layers) => ls.forEach((l) => (ids.add(l.id), l.type === 'group' && walk(l.children)));
    walk(doc.layers);
    for (const id of ids) expect(id.startsWith('p-')).toBe(true);
    for (const tr of doc.animations) expect(ids.has(tr.layerId)).toBe(true);
  });

  it('parseTemplateParam takes only an exact known kind (decision 3)', () => {
    for (const kind of TEMPLATE_KINDS) expect(parseTemplateParam(kind)).toBe(kind);
    for (const bad of [undefined, null, '', 'titlepop', 'TitlePop', 'title-pop', 'nope', '__proto__', 'constructor', ['titlePop'], 3]) {
      expect(parseTemplateParam(bad), String(bad)).toBeNull();
    }
  });

  it('links and tracking labels', () => {
    expect(templateEditorHref('titlePop')).toBe('/motion/new?template=titlePop');
    expect(TEMPLATE_KINDS.map(exampleTrackLabel)).toEqual([
      'motion.example:lower-third',
      'motion.example:logo-reveal',
      'motion.example:title-pop',
      'motion.example:bullet-reveal',
      'motion.example:counter',
      'motion.example:badge-bounce',
    ]);
    for (const k of TEMPLATE_KINDS) expect(LABEL_RE.test(exampleTrackLabel(k))).toBe(true);
  });
});
