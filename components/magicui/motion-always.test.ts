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
