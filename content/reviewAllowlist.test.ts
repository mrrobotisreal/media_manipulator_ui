import { describe, expect, it, vi } from 'vitest';

import {
  INDEX_MODE,
  PENDING_ALLOWLIST,
  QUALITY_GATED_INDEXABLE_SLUGS,
  REVIEW_CATALOG_SLUGS,
  REVIEW_INDEXED_TOOL_SLUGS,
  indexableToolSlugs,
  isAdEligibleToolSlug,
  isIndexableToolSlug,
  isReviewIndexedToolSlug,
  toolLinkRel,
} from './reviewAllowlist';
import { TOOL_ALIAS_OF } from './toolAliases';
import { TOOL_PAGES } from './toolPages';

// MM186 (growth spec §4.3): one helper decides the rel of a hand-written internal tool link.
describe('toolLinkRel', () => {
  it('follows indexed, pending and Aperture task pages', () => {
    expect(toolLinkRel('/tools/compress-video')).toBeUndefined();
    expect(toolLinkRel('/tools/ai-image-upscaler')).toBeUndefined();
    expect(toolLinkRel('/tools/content-studio')).toBeUndefined();
  });

  it('nofollows a tool page outside the listed set, and an alias', () => {
    expect(toolLinkRel('/tools/audio-converter')).toBe('nofollow');
    expect(toolLinkRel('/tools/ai-frame-interpolation')).toBe('nofollow');
    expect(toolLinkRel('/tools/video-cutter')).toBe('nofollow');
  });

  it('reads localized hrefs, queries and fragments by slug', () => {
    expect(toolLinkRel('/ru/tools/audio-converter')).toBe('nofollow');
    expect(toolLinkRel('/de/tools/compress-video?mode=hevc#step-1')).toBeUndefined();
    expect(toolLinkRel('/tools/image-converter#formats')).toBe('nofollow');
  });

  it('leaves every other href alone', () => {
    for (const href of ['/', '/tools', '/pricing', '/blog/video/video-compression-guide', '/ru/tutorials', 'https://example.com/tools/x']) {
      expect(toolLinkRel(href), href).toBeUndefined();
    }
  });
});

// Growth G1 (docs/growth/03-seo-spec.md §2.5): the index and ad split.
describe('INDEX_MODE (growth G1)', () => {
  const slugs = [...new Set([...TOOL_PAGES.map((t) => t.slug), ...Object.keys(TOOL_ALIAS_OF), 'not-a-tool', ''])];

  // MM195 (2026-12-11): Mitch read the AI image upscaler page and approved it for search, the
  // first quality-gated page, so the mode is 'quality-gated'. Ad eligibility is still the 19.
  it("is 'quality-gated' since 2026-12-11, with the upscaler as its one approved page", () => {
    expect(INDEX_MODE).toBe('quality-gated');
    expect(QUALITY_GATED_INDEXABLE_SLUGS).toEqual(['ai-image-upscaler']);
  });

  it('isIndexableToolSlug is the 19 (or the flag) plus the quality-gated pages, for every slug, flag off and on', () => {
    const gated = QUALITY_GATED_INDEXABLE_SLUGS as readonly string[];
    for (const flag of ['', 'true']) {
      vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', flag);
      for (const slug of slugs) {
        const expected = isReviewIndexedToolSlug(slug) || (gated.includes(slug) && !(slug in TOOL_ALIAS_OF));
        expect(isIndexableToolSlug(slug), `${slug} flag=${flag}`).toBe(expected);
      }
    }
    vi.unstubAllEnvs();
  });

  it('the upscaler is indexable with the flag off, and never ad-eligible', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', '');
    expect(isIndexableToolSlug('ai-image-upscaler')).toBe(true);
    expect(isReviewIndexedToolSlug('ai-image-upscaler')).toBe(false);
    expect(isAdEligibleToolSlug('ai-image-upscaler')).toBe(false);
    expect(PENDING_ALLOWLIST as readonly string[]).not.toContain('ai-image-upscaler');
    vi.unstubAllEnvs();
  });

  it('indexableToolSlugs() is the 19, then the quality-gated pages', () => {
    expect([...indexableToolSlugs()]).toEqual([...REVIEW_INDEXED_TOOL_SLUGS, ...QUALITY_GATED_INDEXABLE_SLUGS]);
  });

  it('no slug is both pending and quality-gated, and no alias is in either list', () => {
    const gated = QUALITY_GATED_INDEXABLE_SLUGS as readonly string[];
    for (const slug of PENDING_ALLOWLIST) expect(gated).not.toContain(slug);
    for (const alias of Object.keys(TOOL_ALIAS_OF)) {
      expect(gated).not.toContain(alias);
      expect(PENDING_ALLOWLIST as readonly string[]).not.toContain(alias);
    }
  });

  it('a quality-gated slug is never ad-eligible; the ad list is the frozen 19', () => {
    for (const slug of QUALITY_GATED_INDEXABLE_SLUGS as readonly string[]) expect(isAdEligibleToolSlug(slug)).toBe(false);
    for (const slug of slugs) {
      expect(isAdEligibleToolSlug(slug), slug).toBe((REVIEW_INDEXED_TOOL_SLUGS as readonly string[]).includes(slug));
    }
  });

  it('the copy-bar set covers every indexable page', () => {
    for (const slug of indexableToolSlugs()) expect(REVIEW_CATALOG_SLUGS).toContain(slug);
  });
});
