/**
 * MM145 decision 10: `motion` and `canvas-confetti` never reach a first load (MM147: /pricing
 * and the nav theme toggler too). The Magic UI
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
];

describe('MM145: motion stays out of the first load', () => {
  it.each(FIRST_LOAD)('%s has no static import of motion, confetti or a motion component', (file) => {
    const imports = staticImports(read(file));
    expect(imports.filter((i) => HEAVY_MODULES.includes(i))).toEqual([]);
  });
});
