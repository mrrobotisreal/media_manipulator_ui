/**
 * Mitch, 2026-11-28: the /sign-up page's animations and the jobs counter (footer, /sign-up,
 * and the home page once it is placed there) run even with "Reduce motion" turned on. Most
 * people turn the macOS setting on for window switching, not for the web. The same reasoning
 * covers the logo morph in components/darkroom/aperture-motion.tsx. This test pins the
 * override so a later edit cannot quietly put the gate back.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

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

const UNGATED = [
  'components/magicui/hero-video-dialog.tsx',
  'components/magicui/number-ticker.tsx',
  'components/magicui/border-beam.tsx',
  'components/magicui/confetti.ts',
  'components/magicui/animated-shiny-text.tsx',
  'components/magicui/interactive-hover-button.tsx',
  'components/magicui/backlight.tsx',
  'components/magicui/animated-theme-toggler.tsx',
  'components/stats/jobs-completed-counter.tsx',
  // MM148: the home page's pieces.
  'components/magicui/magic-card.tsx',
  'components/magicui/shine-border.tsx',
  'components/magicui/word-rotate.tsx',
  'components/magicui/lazy-word-rotate.tsx',
  'components/magicui/word-rotate-sentence.tsx',
  'components/magicui/word-rotate-frame.tsx',
  'components/home/hero-subtitle.tsx',
  'components/home/darkroom-cta-card.tsx',
  'components/home/home-content.tsx',
  // MM155: /tools.
  'components/featured-editor-card.tsx',
  'components/tools/tool-catalog.tsx',
  'components/tools/catalog-count.tsx',
  'app/(localized)/[lang]/tools/page.tsx',
  // MM194: the restoration card and limits line.
  'components/restoration/restoration-feature-card.tsx',
  'components/restoration/restoration-limits-line.tsx',
  // MM153: the reviews marquee.
  'components/magicui/marquee.tsx',
  'components/reviews/review-card.tsx',
  'components/reviews/reviews-marquee.tsx',
  'components/reviews/reviews-marquee-shell.tsx',
  // MM156: /voices and /about.
  'views/voices.tsx',
  'components/voices/voice-showcase.tsx',
  'components/voices/voice-showcase-frame.tsx',
  'views/about.tsx',
  'components/about/founder-avatar.tsx',
  // MM158: the backlit radio voice player.
  'components/voices/radio-player.tsx',
  'components/voices/lightning-waveform.tsx',
  // MM157: /tutorials and its articles.
  'views/tutorials.tsx',
  'components/tutorials/newest-frame.tsx',
  'components/tutorials/tutorial-spotlight.tsx',
  'components/magicui/scroll-progress.tsx',
  ...TUTORIAL_ARTICLES,
  // MM157: /how-it-works and its journey beams.
  'views/how-it-works.tsx',
  'components/magicui/animated-beam.tsx',
  'components/how-it-works/journey-beams.tsx',
];

describe('reduced-motion override (Mitch, 2026-11-28)', () => {
  it.each(UNGATED)('%s does not gate on reduced motion', (file) => {
    const src = read(file);
    expect(src).not.toMatch(/useReducedMotion\s*\(/);
    expect(src).not.toMatch(/motion-safe:|motion-reduce:/);
    expect(src).not.toMatch(/disableForReducedMotion:\s*true/);
    expect(src).not.toMatch(/if\s*\([^)]*prefersReducedMotion\(\)/);
  });

  it('the global guard in globals.css exempts .mm-motion-always subtrees', () => {
    const css = read('app/globals.css');
    expect(css).toMatch(/:not\(\.mm-motion-always, \.mm-motion-always \*/);
    expect(css).not.toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.mm-shiny-text/);
  });

  it('the /sign-up page, the counter and the film dialog carry the class', () => {
    expect(read('views/promo-signup.tsx')).toMatch(/className="mm-motion-always /);
    // MM147: /pricing gets the same treatment, and the theme toggler's reveal is not gated.
    expect(read('views/pricing.tsx')).toMatch(/className="mm-motion-always /);
    expect(read('components/magicui/animated-theme-toggler.tsx')).toMatch(/mm-motion-always/);
    expect(read('app/globals.css')).not.toMatch(/prefers-reduced-motion[^{]*\{[^}]*view-transition/);
    expect(read('components/magicui/hero-video-dialog.tsx')).toMatch(/mm-motion-always/);
    const counter = read('components/stats/jobs-completed-counter.tsx');
    expect(counter.match(/mm-motion-always/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });
});

describe('MM153: the reviews marquee ignores Reduce motion too', () => {
  it('the section root carries .mm-motion-always', () => {
    expect(read('components/reviews/reviews-marquee-shell.tsx')).toMatch(/'mm-motion-always /);
  });

  it('the marquee keyframes in globals.css are not gated on reduced motion', () => {
    const css = read('app/globals.css');
    expect(css).toMatch(/@keyframes mm-marquee /);
    expect(css).toMatch(/@keyframes mm-marquee-rtl /);
    expect(css).not.toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.mm-marquee/);
  });

  it('it still pauses on hover, focus inside and the pause button (WCAG 2.2.2)', () => {
    const css = read('app/globals.css');
    expect(css).toMatch(/\.mm-marquee\[data-pause-on-hover\]:hover \.mm-marquee-track/);
    expect(css).toMatch(/\.mm-marquee\[data-pause-on-hover\]:focus-within \.mm-marquee-track/);
    expect(css).toMatch(/\[data-marquee-paused="true"\] \.mm-marquee-track/);
  });
});

describe('MM148: the home page ignores Reduce motion too', () => {
  it('the converter, the server prose and the voice showcase sit in .mm-motion-always', () => {
    expect(read('views/file-converter-app.tsx')).toMatch(/className="mm-motion-always /);
    expect(read('components/home/home-content.tsx')).toMatch(/className="mm-motion-always /);
    expect(read('app/(localized)/[lang]/page.tsx')).toMatch(/className="mm-motion-always /);
  });

  it('the hover button and the shine border carry the class on their own root', () => {
    expect(read('components/magicui/interactive-hover-button.tsx')).toMatch(/'mm-motion-always /);
    expect(read('components/magicui/shine-border.tsx')).toMatch(/'mm-motion-always mm-shine /);
  });

  it('the shine keyframe in globals.css is not gated on reduced motion', () => {
    const css = read('app/globals.css');
    expect(css).toMatch(/@keyframes mm-shine/);
    expect(css).not.toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.mm-shine/);
  });
});

describe('MM155: /tools ignores Reduce motion too', () => {
  it('the page root sits in .mm-motion-always', () => {
    expect(read('app/(localized)/[lang]/tools/page.tsx')).toMatch(/className="mm-motion-always /);
  });
});

describe('MM156: /voices and /about ignore Reduce motion too', () => {
  it('each page root sits in .mm-motion-always', () => {
    expect(read('views/voices.tsx')).toMatch(/className="mm-motion-always /);
    expect(read('views/about.tsx')).toMatch(/className="mm-motion-always /);
  });
});

describe('MM158: the radio voice player ignores Reduce motion too', () => {
  it('the player root carries .mm-motion-always', () => {
    expect(read('components/voices/radio-player.tsx')).toMatch(/cn\('mm-motion-always mm-radio'/);
  });

  it('the waveform loop and the lamp keyframe are not gated on reduced motion', () => {
    expect(read('components/voices/lightning-waveform.tsx')).not.toMatch(/prefers-reduced-motion|matchMedia/);
    const css = read('app/globals.css');
    expect(css).toMatch(/@keyframes mm-radio-lamp /);
    expect(css).not.toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.mm-radio/);
  });
});

describe('MM157: /tutorials and its articles ignore Reduce motion too', () => {
  it('the index root sits in .mm-motion-always', () => {
    expect(read('views/tutorials.tsx')).toMatch(/className="mm-motion-always /);
  });

  it.each(TUTORIAL_ARTICLES)('%s: the article root sits in .mm-motion-always', (file) => {
    expect(read(file)).toMatch(/className="mm-motion-always max-w-\[1600px\]/);
  });

  it('the scroll-progress bar carries the class on its own root (it is fixed, outside the article root)', () => {
    expect(read('components/magicui/scroll-progress.tsx')).toMatch(/'mm-motion-always mm-scroll-progress /);
  });

  it('the scroll-progress keyframe in globals.css is not gated on reduced motion', () => {
    const css = read('app/globals.css');
    expect(css).toMatch(/@keyframes mm-scroll-progress /);
    expect(css).not.toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.mm-scroll-progress/);
    expect(read('components/magicui/scroll-progress.tsx')).not.toMatch(/prefers-reduced-motion|matchMedia/);
  });
});

describe('MM157: /how-it-works ignores Reduce motion too', () => {
  it('the page root sits in .mm-motion-always', () => {
    expect(read('views/how-it-works.tsx')).toMatch(/className="mm-motion-always /);
  });

  it('the journey node lamp keyframe is not gated on reduced motion', () => {
    const css = read('app/globals.css');
    expect(css).toMatch(/@keyframes mm-journey-lamp /);
    expect(css).not.toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*[^}]*\.mm-journey/);
  });
});
