/**
 * MM175: the comparison pages' content rules (content/alternatives.ts). Permanent; MM187's four
 * pages run through the same checks.
 *
 * - No sentence of an alternatives page appears on another alternatives page or on a tool page
 *   (ticket acceptance 3: each page is written for itself, never assembled from shared copy).
 * - Every citation names a listed source, every source is cited, sources are dated.
 * - Our own numbers are live tokens: no digit or currency sign in our column or in any live
 *   copy outside a token, and no fallback carries a number or a token.
 * - Title 30 to 60 characters, description 70 to 155 (growth spec 3.1 rule 1).
 * - The plain-text rule for another product: a disclaimer saying there is no affiliation.
 */
import { describe, expect, it } from 'vitest';

import {
  ALTERNATIVE_PAGES,
  pageLabels,
  pageParas,
  paraCites,
  paraCopy,
  type AlternativePage,
} from '@/content/alternatives';
import { TOOL_PAGES } from '@/content/toolPages';
import { norm, proseBlocks, sentences, words } from '@/content/toolCopyMetrics';
import { LIVE_TOKEN, copyForms, isLiveText, resolveToken, withoutTokens } from '@/lib/alternatives/live';

/** Every sentence a page can render (both forms of live copy, tokens neutralised), deduplicated. */
function pageSentences(page: AlternativePage): Set<string> {
  const texts = [...pageParas(page).flatMap((p) => copyForms(paraCopy(p))), ...pageLabels(page)];
  const out = new Set<string>();
  for (const text of texts) {
    for (const s of sentences(withoutTokens(text))) {
      const k = norm(s);
      // One- and two-word labels ("None", "Open") are table vocabulary, not sentences.
      if (words(k).length >= 3) out.add(k);
    }
  }
  return out;
}

const toolSentences = new Map<string, string>();
for (const tool of TOOL_PAGES) {
  for (const s of proseBlocks(tool).flatMap(sentences)) toolSentences.set(norm(s), tool.slug);
}

describe('MM175: no shared sentences', () => {
  it.each(ALTERNATIVE_PAGES.map((p) => [p.slug, p]))('%s shares no sentence with a tool page', (_slug, page) => {
    const shared = [...pageSentences(page)].filter((s) => toolSentences.has(s)).map((s) => `${s} (${toolSentences.get(s)})`);
    expect(shared).toEqual([]);
  });

  it('no sentence appears on two alternatives pages', () => {
    const seen = new Map<string, string>();
    const shared: string[] = [];
    for (const page of ALTERNATIVE_PAGES) {
      for (const s of pageSentences(page)) {
        const other = seen.get(s);
        if (other && other !== page.slug) shared.push(`${s} (${other}, ${page.slug})`);
        seen.set(s, page.slug);
      }
    }
    expect(shared).toEqual([]);
  });

  it('the check fails when a page repeats a tool page sentence (self-test)', () => {
    const tool = TOOL_PAGES.find((t) => t.slug === 'remove-background-from-image')!;
    const copied: AlternativePage = { ...ALTERNATIVE_PAGES[0], faq: [{ question: 'Q one two', answer: tool.faq[0].answer }] };
    expect([...pageSentences(copied)].some((s) => toolSentences.has(s))).toBe(true);
  });
});

describe('MM175: sources', () => {
  it.each(ALTERNATIVE_PAGES.map((p) => [p.slug, p]))('%s cites only listed sources and lists only cited ones', (_slug, page) => {
    const listed = new Set(page.sources.map((s) => s.id));
    const cited = new Set(pageParas(page).flatMap((p) => paraCites(p)));
    expect([...cited].filter((id) => !listed.has(id))).toEqual([]);
    expect([...listed].filter((id) => !cited.has(id))).toEqual([]);
    expect(listed.size).toBe(page.sources.length);
    for (const s of page.sources) {
      expect(s.href, s.id).toMatch(/^https:\/\//);
      expect(s.read, s.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it.each(ALTERNATIVE_PAGES.map((p) => [p.slug, p]))('%s: every statement in the competitor column cites a source', (_slug, page) => {
    for (const section of page.sections) {
      if (section.block?.kind !== 'comparison') continue;
      for (const row of section.block.rows) expect(paraCites(row.them).length, row.label).toBeGreaterThan(0);
    }
  });
});

describe('MM175: our numbers are live', () => {
  const NUMBER = /[0-9$€£]/;
  /** A calendar date about the other product ("1 December 2026") is not one of our numbers. */
  const DATE = /\b\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\b/g;
  const ours = (text: string) => withoutTokens(text).replace(DATE, '');

  it.each(ALTERNATIVE_PAGES.map((p) => [p.slug, p]))('%s: no literal number for us', (_slug, page) => {
    for (const section of page.sections) {
      if (section.block?.kind !== 'comparison') continue;
      for (const row of section.block.rows) {
        for (const form of copyForms(paraCopy(row.us))) expect(ours(form), row.label).not.toMatch(NUMBER);
      }
    }
    for (const para of pageParas(page)) {
      const copy = paraCopy(para);
      if (!isLiveText(copy)) continue;
      // Live copy states our numbers through tokens only; its fallback states none at all.
      expect(ours(copy.live), copy.live).not.toMatch(NUMBER);
      expect(ours(copy.fallback), copy.fallback).not.toMatch(NUMBER);
      expect(copy.fallback, copy.fallback).not.toMatch(LIVE_TOKEN);
      expect(copy.live.match(LIVE_TOKEN)?.length ?? 0, copy.live).toBeGreaterThan(0);
    }
  });

  it.each(ALTERNATIVE_PAGES.map((p) => [p.slug, p]))('%s: every token is one the resolver knows', (_slug, page) => {
    const ctx = {
      tiers: {
        tiers: (['anonymous', 'free', 'premium', 'pro'] as const).map((tier) => ({
          tier,
          limits: { opsPerDay: 1, aiOpsPerDay: 1, exportsPerDay: 1, maxFileBytes: 1, maxVideoSeconds: 1, maxOutputHeight: 1, maxLadderHeight: 1, studioProjects: 1, priorityGpu: false, resultRetentionHours: 1, adsRemoved: false },
        })),
        premiumPurchasable: true,
        premiumPriceUSD: 1,
        premiumPriceYearlyUSD: 1,
        proPriceUSD: 1,
        proPriceYearlyUSD: 1,
      },
      inputFormats: ['png'],
    };
    for (const para of pageParas(page)) {
      const copy = paraCopy(para);
      if (!isLiveText(copy)) continue;
      for (const m of copy.live.matchAll(LIVE_TOKEN)) expect(resolveToken(m[1], ctx), m[0]).not.toBeNull();
    }
  });
});

describe('MM175: head and identity', () => {
  it.each(ALTERNATIVE_PAGES.map((p) => [p.slug, p]))('%s: title 30-60 and description 70-155 characters', (_slug, page) => {
    const title = [...page.metaTitle].length;
    const description = [...page.metaDescription].length;
    expect(title).toBeGreaterThanOrEqual(30);
    expect(title).toBeLessThanOrEqual(60);
    expect(description).toBeGreaterThanOrEqual(70);
    expect(description).toBeLessThanOrEqual(155);
  });

  it('slugs are unique and every page opens a real tool page', () => {
    expect(new Set(ALTERNATIVE_PAGES.map((p) => p.slug)).size).toBe(ALTERNATIVE_PAGES.length);
    for (const page of ALTERNATIVE_PAGES) {
      expect(page.slug).toMatch(/^[a-z0-9-]+$/);
      const tool = TOOL_PAGES.find((t) => t.slug === page.toolSlug);
      expect(tool, page.toolSlug).toBeDefined();
      expect(tool?.aliasOf).toBeUndefined();
    }
  });

  it.each(ALTERNATIVE_PAGES.map((p) => [p.slug, p]))('%s says the two are not affiliated', (_slug, page) => {
    expect(page.disclaimer).toMatch(/not affiliated/);
    expect(page.disclaimer).toContain(page.competitor);
  });

  it.each(ALTERNATIVE_PAGES.map((p) => [p.slug, p]))('%s: a reviewed page carries its review date', (_slug, page) => {
    if (page.reviewed) expect(page.lastReviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    else expect(page.lastReviewed).toBeUndefined();
  });
});
