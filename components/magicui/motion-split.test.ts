/**
 * MM145 decision 10: `motion` and `canvas-confetti` never reach a first load (MM147: /pricing
 * and the nav theme toggler too; MM148: the home page; MM155: /tools). The Magic UI
 * modules that use them are reached only through next/dynamic or import(), never a static
 * import, from the page, its islands and the site footer.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');
const staticImports = (src: string) =>
  [...src.matchAll(/^import\s+(?!type\b)[^;]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);

const HEAVY_MODULES = [
  'motion',
  'motion/react',
  'canvas-confetti',
  '@/components/magicui/number-ticker',
  '@/components/magicui/border-beam',
  '@/components/magicui/hero-video-dialog',
  '@/components/magicui/word-rotate',
  './word-rotate',
];

const FIRST_LOAD = [
  'views/promo-signup.tsx',
  'app/(localized)/[lang]/sign-up/page.tsx',
  'components/promo/promo-film.tsx',
  'components/promo/promo-plan-cta.tsx',
  'components/promo/promo-tracker.tsx',
  'components/promo/lazy-border-beam.tsx',
  'components/stats/jobs-completed-counter.tsx',
  'components/footer.tsx',
  'components/magicui/confetti.ts',
  'components/magicui/animated-shiny-text.tsx',
  'components/magicui/backlight.tsx',
  'components/magicui/interactive-hover-button.tsx',
  // MM147: /pricing and the nav theme toggler (on every page).
  'views/pricing.tsx',
  'app/(localized)/[lang]/pricing/page.tsx',
  'components/pricing/premium-cta.tsx',
  'components/pricing/pricing-final-band.tsx',
  'components/pricing/use-plan-cta.ts',
  'components/pricing/pricing-tracker.tsx',
  'components/pricing/currency-toggle.tsx',
  'components/top-nav.tsx',
  'components/magicui/animated-theme-toggler.tsx',
  // MM148: the home page, its islands and the Magic UI pieces it renders at first load.
  'app/(localized)/[lang]/page.tsx',
  'views/file-converter-app.tsx',
  'components/home/home-content.tsx',
  'components/home/hero-subtitle.tsx',
  'components/home/darkroom-cta-card.tsx',
  'components/magicui/magic-card.tsx',
  'components/magicui/shine-border.tsx',
  'components/magicui/lazy-word-rotate.tsx',
  'components/magicui/word-rotate-sentence.tsx',
  'components/magicui/word-rotate-frame.tsx',
  'components/magicui/use-after-idle.ts',
  // MM155: /tools, its catalog and the shared featured-editor card (home + /tools).
  'app/(localized)/[lang]/tools/page.tsx',
  'components/featured-editor-card.tsx',
  'components/tools/tool-catalog.tsx',
  'components/tools/catalog-count.tsx',
];

describe('MM145: motion stays out of the first load', () => {
  it.each(FIRST_LOAD)('%s has no static import of motion, confetti or a motion component', (file) => {
    const imports = staticImports(read(file));
    expect(imports.filter((i) => HEAVY_MODULES.includes(i))).toEqual([]);
  });
});

describe('MM148: the home page loads motion only after idle', () => {
  it('Word Rotate is imported dynamically, behind the idle gate', () => {
    const src = read('components/magicui/lazy-word-rotate.tsx');
    expect(src).toMatch(/useAfterIdle\(\)/);
    expect(src).toMatch(/import\('\.\/word-rotate'\)/);
  });

  it('the Darkroom card mounts the Border Beam lazily and only after idle', () => {
    // MM155: the card's layers live in the shared FeaturedEditorCard (home + /tools).
    expect(staticImports(read('components/home/darkroom-cta-card.tsx'))).toContain('@/components/featured-editor-card');
    const src = read('components/featured-editor-card.tsx');
    expect(staticImports(src)).toContain('@/components/promo/lazy-border-beam');
    expect(src).toMatch(/\{focal && idle \? \(\s*<LazyBorderBeam/);
  });

  it('Magic Card and Shine Border need no animation library at all', () => {
    for (const file of ['components/magicui/magic-card.tsx', 'components/magicui/shine-border.tsx']) {
      expect(read(file)).not.toMatch(/from ['"]motion/);
    }
  });
});

describe('MM155: /tools loads motion only after idle', () => {
  it('the /tools Darkroom card is the shared focal card; Motion and Aperture are quiet (no beam)', () => {
    const page = read('app/(localized)/[lang]/tools/page.tsx');
    expect(staticImports(page)).toContain('@/components/featured-editor-card');
    expect(page.match(/variant="focal"/g)?.length).toBe(1);
    expect(page.match(/variant="quiet"/g)?.length).toBe(2);
  });

  it('the result-count NumberTicker is a next/dynamic chunk fetched behind the idle gate', () => {
    const src = read('components/tools/catalog-count.tsx');
    expect(src).toMatch(/dynamic\(\(\) => import\('@\/components\/magicui\/number-ticker'\)/);
    expect(src).toMatch(/useAfterIdle\(\)/);
    expect(src).toMatch(/if \(!idle/);
  });
});
