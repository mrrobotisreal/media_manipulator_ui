import { describe, expect, it } from 'vitest';

import { toolLinkRel } from './reviewAllowlist';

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
