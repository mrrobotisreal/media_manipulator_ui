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
  '@/components/magicui/animated-beam',
  './word-rotate',
];

// MM157: every long-form tutorial article (views/tutorials/*.tsx).
const TUTORIAL_ARTICLES = [
  'views/tutorials/ai-frame-interpolation.tsx',
  'views/tutorials/aperture.tsx',
  'views/tutorials/audio-getting-started.tsx',
  'views/tutorials/content-studio.tsx',
  'views/tutorials/image-getting-started.tsx',
  'views/tutorials/medi.tsx',
  'views/tutorials/motion.tsx',
  'views/tutorials/video-getting-started.tsx',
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
  // MM194: AI video restoration's card (home + /tools) and its page's limits line.
  'components/restoration/restoration-feature-card.tsx',
  'components/restoration/restoration-limits-line.tsx',
  // MM153: the reviews marquee on all three pages (server HTML + one small island).
  'components/magicui/marquee.tsx',
  'components/reviews/review-card.tsx',
  'components/reviews/reviews-marquee.tsx',
  'components/reviews/reviews-marquee-shell.tsx',
  'lib/reviews/featured.ts',
  'lib/reviews/card-copy.ts',
  // MM156: /voices and /about.
  'views/voices.tsx',
  'app/(localized)/[lang]/voices/page.tsx',
  'components/voices/voice-showcase.tsx',
  'components/voices/voice-showcase-frame.tsx',
  // MM158: the radio player and its waveform (Canvas 2D, no motion).
  'components/voices/radio-player.tsx',
  'components/voices/lightning-waveform.tsx',
  'components/voices/radio-audio.ts',
  'views/about.tsx',
  'app/(localized)/[lang]/about/page.tsx',
  'components/about/founder-avatar.tsx',
  // MM157: /tutorials and every tutorial article.
  'views/tutorials.tsx',
  'app/(localized)/[lang]/tutorials/page.tsx',
  'components/tutorials/newest-frame.tsx',
  'components/tutorials/tutorial-spotlight.tsx',
  'components/magicui/scroll-progress.tsx',
  ...TUTORIAL_ARTICLES,
  // MM157: /how-it-works and its journey-beam island.
  'views/how-it-works.tsx',
  'app/(localized)/[lang]/how-it-works/page.tsx',
  'components/how-it-works/journey-beams.tsx',
];

describe('MM145: motion stays out of the first load', () => {
  it.each(FIRST_LOAD)('%s has no static import of motion, confetti or a motion component', (file) => {
    const imports = staticImports(read(file));
    expect(imports.filter((i) => HEAVY_MODULES.includes(i))).toEqual([]);
  });
});

describe('MM153: the reviews marquee needs no animation library and no client fetch', () => {
  it('the marquee, the card and the section are server components; only the shell is a client island', () => {
    for (const file of ['components/magicui/marquee.tsx', 'components/reviews/review-card.tsx', 'components/reviews/reviews-marquee.tsx']) {
      expect(read(file)).not.toMatch(/^['"]use client['"]/m);
      expect(read(file)).not.toMatch(/from ['"]motion/);
    }
    expect(read('components/reviews/reviews-marquee-shell.tsx')).toMatch(/^'use client';/);
  });

  it('the client island never fetches reviews', () => {
    const shell = read('components/reviews/reviews-marquee-shell.tsx');
    expect(shell).not.toMatch(/fetch\(|useQuery|lib\/reviews\/featured/);
  });

  it('each page passes the marquee in from its server page.tsx', () => {
    expect(read('app/(localized)/[lang]/page.tsx')).toMatch(/<ReviewsMarquee locale=\{locale\} page="home"/);
    expect(read('app/(localized)/[lang]/sign-up/page.tsx')).toMatch(/<ReviewsMarquee locale="en-US" page="sign_up"/);
    expect(read('app/(localized)/[lang]/pricing/page.tsx')).toMatch(/<ReviewsMarquee locale=\{locale\} page="pricing"/);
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
  it('the /tools Darkroom card is the shared focal card; Motion, Aperture and Medi (MM189) are quiet (no beam)', () => {
    const page = read('app/(localized)/[lang]/tools/page.tsx');
    expect(staticImports(page)).toContain('@/components/featured-editor-card');
    expect(page.match(/variant="focal"/g)?.length).toBe(1);
    expect(page.match(/variant="quiet"/g)?.length).toBe(3);
  });

  it('MM194: the restoration card (home + /tools) is quiet too, so Darkroom stays each page’s one focal card', () => {
    const card = read('components/restoration/restoration-feature-card.tsx');
    expect(staticImports(card)).toContain('@/components/featured-editor-card');
    expect(card).toMatch(/variant="quiet"/);
    expect(card).not.toMatch(/variant="focal"/);
    expect(read('app/(localized)/[lang]/tools/page.tsx')).toMatch(/<RestorationFeatureCard/);
    expect(read('app/(localized)/[lang]/page.tsx')).toMatch(/<RestorationFeatureCard/);
  });

  it('the result-count NumberTicker is a next/dynamic chunk fetched behind the idle gate', () => {
    const src = read('components/tools/catalog-count.tsx');
    expect(src).toMatch(/dynamic\(\(\) => import\('@\/components\/magicui\/number-ticker'\)/);
    expect(src).toMatch(/useAfterIdle\(\)/);
    expect(src).toMatch(/if \(!idle/);
  });
});

describe('MM156: /voices and /about load motion only after idle', () => {
  it.each(['components/voices/voice-showcase-frame.tsx', 'components/about/founder-avatar.tsx'])(
    '%s mounts the Border Beam lazily, behind the idle gate',
    (file) => {
      const src = read(file);
      expect(staticImports(src)).toContain('@/components/promo/lazy-border-beam');
      expect(src).toMatch(/useAfterIdle\(\)/);
      expect(src).toMatch(/\{idle \? \(\s*<LazyBorderBeam/);
    },
  );

  it('each page has exactly one focal frame', () => {
    expect(read('views/voices.tsx').match(/<VoiceShowcaseFrame>/g)?.length).toBe(1);
    expect(read('views/about.tsx').match(/<FounderAvatar /g)?.length).toBe(1);
  });
});

describe('MM157: /tutorials and its articles load motion only after idle', () => {
  it('the Newest frame mounts the Border Beam lazily, behind the idle gate', () => {
    const src = read('components/tutorials/newest-frame.tsx');
    expect(staticImports(src)).toContain('@/components/promo/lazy-border-beam');
    expect(src).toMatch(/useAfterIdle\(\)/);
    expect(src).toMatch(/\{idle \? \(\s*<LazyBorderBeam/);
  });

  it('the index has exactly one focal frame, and it carries the tutorials-newest test id', () => {
    const page = read('views/tutorials.tsx');
    expect(page.match(/<TutorialsNewestFrame /g)?.length).toBe(1);
    expect(page).not.toMatch(/LazyBorderBeam/);
    expect(read('components/tutorials/newest-frame.tsx')).toMatch(/data-testid="tutorials-newest"/);
  });

  it('the scroll-progress bar is CSS scroll-driven, with no animation library', () => {
    const src = read('components/magicui/scroll-progress.tsx');
    expect(src).not.toMatch(/from ['"]motion/);
    expect(src).toMatch(/mm-scroll-progress/);
    const css = read('app/globals.css');
    expect(css).toMatch(/@keyframes mm-scroll-progress /);
    expect(css).toMatch(/animation-timeline: scroll\(root block\)/);
  });

  it.each(TUTORIAL_ARTICLES)('%s renders the scroll-progress bar once', (file) => {
    const src = read(file);
    expect(staticImports(src)).toContain('@/components/magicui/scroll-progress');
    expect(src.match(/<ScrollProgress \/>/g)?.length).toBe(1);
  });
});

describe('MM157: /how-it-works loads motion only after idle', () => {
  it('the journey beams fetch the Animated Beam with import(), behind the idle gate', () => {
    const src = read('components/how-it-works/journey-beams.tsx');
    expect(src).toMatch(/useAfterIdle\(\)/);
    expect(src).toMatch(/if \(!idle \|\| !container\) return;\s*let live = true;\s*import\('@\/components\/magicui\/animated-beam'\)/);
  });

  it('the Animated Beam uses Darkroom tokens, never hard-coded colours', () => {
    const src = read('components/magicui/animated-beam.tsx');
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|\bgray\b/);
    expect(src).toMatch(/'var\(--accent-data\)'/);
  });

  it('the page has one focal diagram: one desktop row, one phone rail, one beam island each', () => {
    const view = read('views/how-it-works.tsx');
    expect(view.match(/data-testid="how-journey-diagram"/g)?.length).toBe(1);
    expect(view.match(/<JourneyBeams \/>/g)?.length).toBe(2);
    expect(view).not.toMatch(/LazyBorderBeam|Backlight/);
  });
});
