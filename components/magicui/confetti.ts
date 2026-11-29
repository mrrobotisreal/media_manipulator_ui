'use client';

import type { Options as ConfettiOptions } from 'canvas-confetti';

/**
 * Magic UI `confetti` (https://magicui.design/r/confetti.json), MM145, reduced to the one
 * call /sign-up needs: a single burst on a confirmed new signup or a `?checkout=success`
 * return. The registry's <Confetti> canvas and <ConfettiButton> wrap the same
 * `canvas-confetti` call; a canvas mounted for the page's lifetime to fire once is weight
 * with no purpose, so this is the imperative core.
 *
 * - canvas-confetti is imported on demand, so its ~10 KB never reaches a page that does
 *   not celebrate.
 * - prefers-reduced-motion → nothing (and canvas-confetti's own `disableForReducedMotion`
 *   is set as a second guard).
 * - Colours are the Darkroom accents read from the live tokens, never literals.
 * - Never throws.
 */
function tokenColors(): string[] {
  try {
    const style = getComputedStyle(document.documentElement);
    return ['--accent-primary', '--accent-premium', '--accent-data', '--foreground']
      .map((name) => style.getPropertyValue(name).trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return true;
  }
}

export async function fireConfetti(options: ConfettiOptions = {}): Promise<boolean> {
  if (typeof window === 'undefined' || prefersReducedMotion()) return false;
  try {
    const { default: confetti } = await import('canvas-confetti');
    const colors = tokenColors();
    const base: ConfettiOptions = {
      particleCount: 90,
      spread: 70,
      startVelocity: 38,
      ticks: 220,
      zIndex: 60,
      disableForReducedMotion: true,
      ...(colors.length ? { colors } : {}),
      ...options,
    };
    // Two angled bursts from the lower corners read as a moment rather than a spray.
    await Promise.all([
      confetti({ ...base, angle: 60, origin: { x: 0.1, y: 0.9 } }),
      confetti({ ...base, angle: 120, origin: { x: 0.9, y: 0.9 } }),
    ]);
    return true;
  } catch {
    return false;
  }
}
