/**
 * MM145 decision 1: /sign-up is noindex/follow, canonical to the unprefixed English URL,
 * not in the sitemap and English-only.
 */
import { describe, expect, it } from 'vitest';

import { generateMetadata } from './page';
import sitemap from '@/app/sitemap';

describe('/sign-up metadata', () => {
  it('is noindex, follow with a canonical to /sign-up and the default OG image', async () => {
    const m = await generateMetadata();
    expect(m.robots).toEqual({ index: false, follow: true });
    expect(m.alternates?.canonical).toBe('https://www.media-manipulator.com/sign-up');
    expect(String(m.title)).toBe('Join Media Manipulator — Premium & Pro');
    expect(JSON.stringify(m.openGraph)).toContain('/MMOpenGraph.jpg');
    expect(m.alternates?.languages).toBeUndefined();
  });

  it('is not in the sitemap', () => {
    expect(sitemap().some((entry) => entry.url.includes('/sign-up'))).toBe(false);
  });
});
