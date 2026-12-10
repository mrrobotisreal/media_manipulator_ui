/**
 * MM188: Motion has no feature switch; everyone can use it, limited only by each plan's daily
 * exports. So the copy says one thing everywhere: Motion is in beta and open to everyone. Before
 * MM188 the pricing note, the Pro checkout confirmation and llms.txt said it was "rolling out",
 * which read as "not available to you yet" next to a table of live allowances (Grok #15).
 *
 * This fails when any English text a visitor or a crawler can read says Motion is rolling out
 * again: every en-US shard (interface, accessibility, error), every English tool page, llms.txt
 * and llms-full.txt, and the changelog.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { TOOL_PAGES } from '@/content/toolPages';
import { CHANGELOG } from '@/content/changelog';
import { llmsFullMarkdown, llmsIndexMarkdown } from '@/lib/llmsTxt';

const EN = join(__dirname, '..', '..', 'i18n', 'locales', 'en-us');

/** "rolling out", "rolls out", "roll out", "rolled out" and "rollout", in any case. */
const ROLLING_OUT = /\broll(?:s|ing|ed)?[\s-]*out\b|\brollout\b/i;

function strings(value: unknown, path: string[] = []): Array<[string, string]> {
  if (typeof value === 'string') return [[path.join('.'), value]];
  if (Array.isArray(value)) return value.flatMap((v, i) => strings(v, [...path, String(i)]));
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => strings(v, [...path, k]));
  }
  return [];
}

function enShardStrings(): Array<[string, string]> {
  return ['interface', 'accessibility', 'error'].flatMap((dir) =>
    readdirSync(join(EN, dir))
      .filter((f) => f.endsWith('.json'))
      .flatMap((f) => strings(JSON.parse(readFileSync(join(EN, dir, f), 'utf8')), [`${dir}/${f}`])),
  );
}

/** A string that names Motion and says it is rolling out. */
const saysMotionRollsOut = (s: string) => /\bMotion\b/.test(s) && ROLLING_OUT.test(s);

describe('MM188: Motion is "in beta and open to everyone", never "rolling out" (English)', () => {
  it('the matcher catches the old wording and lets the new one through', () => {
    expect(saysMotionRollsOut('Motion, the SVG animation editor, is rolling out.')).toBe(true);
    expect(saysMotionRollsOut('the largest Motion allowance as the Motion editor rolls out')).toBe(true);
    expect(saysMotionRollsOut('Motion is being rolled out to every plan')).toBe(true);
    expect(saysMotionRollsOut('The Motion roll-out starts today')).toBe(true);
    expect(saysMotionRollsOut('Motion, the SVG animation editor, is in beta and open to everyone.')).toBe(false);
    // "roll" alone is a Darkroom edit, not a release state.
    expect(saysMotionRollsOut('Drag to roll this edit point')).toBe(false);
  });

  it('no en-US shard string says Motion is rolling out', () => {
    const hits = enShardStrings().filter(([, v]) => saysMotionRollsOut(v)).map(([k]) => k);
    expect(hits).toEqual([]);
  });

  it('no English tool page says Motion is rolling out', () => {
    const hits = TOOL_PAGES.flatMap((t) => strings(t, [t.slug])).filter(([, v]) => saysMotionRollsOut(v)).map(([k]) => k);
    expect(hits).toEqual([]);
  });

  it('llms.txt and llms-full.txt never say Motion is rolling out', () => {
    for (const doc of [llmsIndexMarkdown(), llmsFullMarkdown()]) {
      const lines = doc.split('\n').filter(saysMotionRollsOut);
      expect(lines).toEqual([]);
    }
  });

  it('the changelog never says Motion is rolling out', () => {
    const hits = CHANGELOG.filter((e) => saysMotionRollsOut(`${e.title} ${e.body}`)).map((e) => e.id);
    expect(hits).toEqual([]);
  });

  it('the three rewritten strings say beta and open to everyone', () => {
    const pages = JSON.parse(readFileSync(join(EN, 'interface', 'pages.json'), 'utf8'));
    const components = JSON.parse(readFileSync(join(EN, 'interface', 'components.json'), 'utf8'));
    for (const s of [pages.pricing.motionNote, components.billing.return.confirmedPro.body]) {
      expect(s).toMatch(/\bbeta\b/);
      expect(s).toMatch(/open to everyone/);
    }
    const proLine = llmsIndexMarkdown().split('\n').find((l) => l.startsWith('- Pro ('));
    expect(proLine).toMatch(/Motion[\s\S]*in beta and open to everyone/);
  });
});
