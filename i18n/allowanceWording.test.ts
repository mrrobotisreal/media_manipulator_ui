/**
 * MM177 decision 3: one vocabulary for the daily allowance. The everyday allowance (`ops`) is
 * "everyday jobs" and the AI allowance (`ai_ops`) is "AI jobs" ("jobs" where space is short),
 * as on the pricing page and in CONTEXT.md. Before MM177 the same counter was "conversions"
 * in the tool chip and the sign-up prompt, "operations" in the plan lists and the nav meter's
 * screen-reader name, and "everyday jobs" on /pricing.
 *
 * This fails when an English interface string names the allowance the old way again. It reads
 * every en-US shard a visitor can see (interface, accessibility, error), so a new string is
 * covered the day it is added.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { TOOL_PAGES } from '@/content/toolPages';

const EN = join(__dirname, 'locales', 'en-us');

/** The phrasings that call the daily allowance "conversions" or "operations". */
const RETIRED: RegExp[] = [
  /conversions left/i,
  /conversions used/i,
  /free conversions/i,
  /conversions (?:a|per) day/i,
  /daily conversion/i,
  /operations (?:a|per) day/i,
  /daily (?:everyday |AI )?operations?/i,
  /AI operations used/i,
];

function strings(value: unknown, path: string[] = []): Array<[string, string]> {
  if (typeof value === 'string') return [[path.join('.'), value]];
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => strings(v, [...path, k]));
  }
  return [];
}

function enShards(): string[] {
  return ['interface', 'accessibility', 'error'].flatMap((dir) =>
    readdirSync(join(EN, dir))
      .filter((f) => f.endsWith('.json'))
      .map((f) => `${dir}/${f}`),
  );
}

describe('MM177: one word for the daily allowance (English)', () => {
  it('the matcher catches the old phrasings and lets the new ones through', () => {
    const hit = (s: string) => RETIRED.some((re) => re.test(s));
    expect(hit('3 of 5 conversions left today')).toBe(true);
    expect(hit("You've used your 5 free conversions today")).toBe(true);
    expect(hit('30 operations a day')).toBe(true);
    expect(hit('Premium allows 300 conversions a day.')).toBe(true);
    expect(hit('Pro has no daily conversion limit.')).toBe(true);
    expect(hit('0 / 5 daily operations used')).toBe(true);
    expect(hit('Uses 1 of your daily AI operations.')).toBe(true);
    expect(hit('3 of 5 everyday jobs left today')).toBe(false);
    expect(hit('Premium allows 100 AI jobs a day.')).toBe(false);
    // The word itself is fine where it means the work, not the allowance.
    expect(hit('Popular conversions')).toBe(false);
    expect(hit('Pick a format, tweak filters, or enable an AI operation.')).toBe(false);
  });

  it.each(enShards())('%s never names the allowance "conversions" or "operations"', (shard) => {
    const json = JSON.parse(readFileSync(join(EN, shard), 'utf8'));
    const offenders = strings(json)
      .filter(([, text]) => RETIRED.some((re) => re.test(text)))
      .map(([key, text]) => `${key}: ${text}`);
    expect(offenders).toEqual([]);
  });

  // MM217: the tool pages' prose (content/toolPages.ts and the catalog pages it spreads in),
  // which Medi also reads. Every string of every page is walked, so a new FAQ answer is covered
  // the day it is added.
  it('no tool page names the allowance "conversions" or "operations"', () => {
    const offenders = TOOL_PAGES.flatMap((page) =>
      strings(page, [page.slug])
        .filter(([, text]) => RETIRED.some((re) => re.test(text)))
        .map(([key, text]) => `${key}: ${text}`),
    );
    expect(offenders).toEqual([]);
  });

  // MM217 decision 4: the three "is it free?" answers name the allowance in words and point to
  // /pricing, which reads every plan's numbers from GET /api/tiers; they carry no plan number.
  it.each([
    ['remove-exif-metadata', 'Is it free, and how many photos can I strip?'],
    ['compress-video', 'Is compressing a video free, and what are the limits?'],
    ['extract-audio-from-video', 'Is extracting audio free, and how long a video can I upload?'],
    ['image-resizer', 'Does resizing cost anything?'],
    ['image-to-pdf', 'Is the image to PDF conversion free?'],
    ['pdf-to-jpg', 'Is PDF to JPG conversion free?'],
  ])('%s: the allowance answer says "everyday job" and carries no plan number', (slug, question) => {
    const page = TOOL_PAGES.find((p) => p.slug === slug);
    const faq = page?.faq.find((f) => f.question === question);
    expect(faq, `${slug}: ${question}`).toBeDefined();
    expect(faq!.answer).toMatch(/everyday job/);
    expect(faq!.answer).not.toMatch(/\d/);
    expect(faq!.answer).toMatch(/pricing/);
  });

  it('the everyday chip, the plan lists and the nav meter use the same words as /pricing', () => {
    const read = (shard: string) => JSON.parse(readFileSync(join(EN, shard), 'utf8'));
    const components = read('interface/components.json');
    const pages = read('interface/pages.json');
    const a11y = read('accessibility/components.json');
    expect(pages.pricing.rows.opsPerDay.toLowerCase()).toContain('everyday jobs');
    for (const text of [
      components.quotaChip.ops.remaining,
      components.quotaChip.ops.empty,
      components.authModal.plans.opsPerDay,
      components.planSummary.ops,
      components.upgradeInterstitial.premiumChange.ops,
      components.upgradeInterstitial.proChange.ops,
      pages.account.metric.ops,
      a11y.quotaMeter.gauge,
    ]) {
      expect(text.toLowerCase()).toContain('everyday jobs');
    }
    expect(components.quotaMeter.opsLabel).toBe('Jobs');
    expect(pages.account.metric.ai_ops).toBe('AI jobs');
  });
});
