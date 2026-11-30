/**
 * MM153: a review's tool id maps to a real /tools page, whose registry name is the proof line
 * ("Used {name}"). Never a hard-coded name: the slugs must resolve in content/toolPages.ts.
 */
import { describe, expect, it } from 'vitest';

import { TOOL_PAGE_MAP } from '@/content/toolPages';
import { REVIEW_TOOL_SLUGS, reviewCardLabels, reviewToolName, reviewToolSlug } from './card-copy';

describe('review tool names', () => {
  it.each(Object.entries(REVIEW_TOOL_SLUGS))('%s -> %s is a real tool page', (_, slug) => {
    expect(TOOL_PAGE_MAP[slug], slug).toBeDefined();
  });

  it('names the tool from its registry entry', () => {
    expect(reviewToolName('ai_remove_background', 'en-US')).toBe(TOOL_PAGE_MAP['remove-background-from-image'].name);
    expect(reviewToolName('caption_translator', 'en-US')).toBe(TOOL_PAGE_MAP['caption-translator'].name);
    expect(reviewToolName('studio_export', 'en-US')).toBe('Darkroom');
  });

  it('accepts a page slug or its underscored form', () => {
    expect(reviewToolSlug('compress-image')).toBe('compress-image');
    expect(reviewToolSlug('remove_exif_metadata')).toBe('remove-exif-metadata');
  });

  it('falls back to the site name for site-wide, ambiguous and unknown ids', () => {
    for (const id of [null, '', 'convert', 'video_transcode', 'voice_tts', 'no_such_tool']) {
      expect(reviewToolName(id, 'en-US')).toBe('Media Manipulator');
    }
  });

  it('reads the card copy and the plan names from i18n', () => {
    const labels = reviewCardLabels('en-US');
    expect(labels.used).toBe('Used');
    expect(labels.stars).toContain('{{rating}}');
    expect(labels.plan).toEqual({ premium: 'Premium', pro: 'Pro' });
  });
});
