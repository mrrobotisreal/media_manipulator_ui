/**
 * Growth G1 (docs/growth/03-seo-spec.md §2.5): ad eligibility is the frozen 19 tool pages and
 * nothing else, whatever the full-index flag says. The 19 are written out here on purpose, so
 * changing the ad list needs a deliberate second edit.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { isAdEligiblePath, isReviewAllowedAdPath } from './adsenseConfig';
import { TOOL_PAGES } from '@/content/toolPages';

const AD_ELIGIBLE_TOOL_SLUGS = [
  'ai-document-scan',
  'ai-image-restoration',
  'ai-video-restoration',
  'aperture',
  'compress-image',
  'compress-video',
  'content-studio',
  'convert-video-to-animated-gif',
  'extract-audio-from-video',
  'image-resizer',
  'image-to-pdf',
  'medi',
  'motion',
  'pdf-to-jpg',
  'remove-background-from-image',
  'remove-exif-metadata',
  'transcode-to-hls',
  'transcribe-video',
  'video-trimmer',
];

const CORE_PATHS = [
  '/',
  '/about',
  '/how-it-works',
  '/tutorials',
  '/blog',
  '/changelog',
  '/privacy-policy',
  '/terms-of-service',
  '/tools',
  '/pricing',
  '/voices',
  '/licenses',
  '/delete-account',
  '/contact',
  '/blog/video/video-compression-guide',
  '/tutorials/ai-frame-interpolation',
];

const toolPaths = [...new Set(TOOL_PAGES.map((t) => `/tools/${t.slug}`))];

function eligible(): string[] {
  return [...CORE_PATHS, ...toolPaths].filter((path) => isAdEligiblePath(path)).sort();
}

afterEach(() => vi.unstubAllEnvs());

describe('ad eligibility (growth G1)', () => {
  const expected = AD_ELIGIBLE_TOOL_SLUGS.map((s) => `/tools/${s}`);

  it('is exactly the 19 tool pages with the full-index flag off', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', '');
    expect(eligible()).toEqual(expected);
  });

  it('is exactly the same 19 with the full-index flag on (the flag no longer reaches the ad path)', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', 'true');
    expect(eligible()).toEqual(expected);
  });

  it('keeps the English rewrite and refuses every localized path', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', 'true');
    expect(isAdEligiblePath('/en/tools/compress-video')).toBe(true);
    for (const prefix of ['/de', '/ru', '/uk']) expect(isAdEligiblePath(`${prefix}/tools/compress-video`)).toBe(false);
  });

  it('never lets a tool outside the 19 through the review path guard, flag on', () => {
    vi.stubEnv('NEXT_PUBLIC_SEO_FULL_INDEX', 'true');
    const outside = toolPaths.filter((p) => !expected.includes(p));
    expect(outside.length).toBeGreaterThan(50);
    for (const path of outside) expect(isReviewAllowedAdPath(path), path).toBe(false);
  });
});
