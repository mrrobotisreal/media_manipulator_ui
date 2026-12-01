'use client';

import { useCallback, useEffect, useRef } from 'react';
import { Moon, Sun } from 'lucide-react';
import { flushSync } from 'react-dom';

import { useTheme } from '@/components/theme-provider';
import { cn } from '@/lib/utils';

/**
 * Magic UI `animated-theme-toggler` (https://magicui.design/r/animated-theme-toggler.json),
 * MM147: the top-nav theme switch. The new theme is revealed through a shape that grows from
 * the button (View Transitions API + one Web Animations clip-path animation, no `motion`), so
 * this is a static import everywhere.
 *
 * Adapted to this app:
 *  - Controlled by `useTheme()` (components/theme-provider.tsx): `<html>` carries exactly one
 *    of `dark` / `light`, never "toggle dark". Inside the startViewTransition callback the
 *    classes are swapped directly and `setTheme` (which writes `vite-ui-theme`) runs under
 *    flushSync, so the "new" snapshot is the new theme and the provider's effect, which runs
 *    in the same flush, only re-applies the class already there.
 *  - No `startViewTransition` (Firefox < 144 and older Safari): the plain switch.
 *  - The look is the nav's: the caller passes NAV_ICON_CONTROL and our classes; the Sun/Moon
 *    crossfade from the old Radix toggle is kept (it plays inside the live new snapshot, so it
 *    does not fight the reveal). The accessible name comes from the caller's `aria-label`
 *    (the registry's English sr-only "Toggle theme" is dropped); `aria-pressed` = dark.
 *  - Runs regardless of prefers-reduced-motion (Mitch's standing preference for these
 *    animations); `mm-motion-always` keeps the icon crossfade too.
 *
 * Three of the registry's seven shapes are kept (the nav uses `triangle`); their maths is the
 * registry's unchanged, and the clip paths stay percentages of the snapshot box (the
 * registry's fix for Chrome on fractional display scales, magicui#989).
 */
export type TransitionVariant = 'circle' | 'triangle' | 'diamond';

export interface AnimatedThemeTogglerProps
  extends Omit<React.ComponentPropsWithoutRef<'button'>, 'onClick' | 'children'> {
  duration?: number;
  variant?: TransitionVariant;
  /** Expand from the viewport centre instead of the button centre. */
  fromCenter?: boolean;
}

type Theme = 'light' | 'dark';

function polygonCollapsed(point: string, vertexCount: number): string {
  return `polygon(${Array.from({ length: vertexCount }, () => point).join(', ')})`;
}

/** [from, to] clip paths for the reveal, in percentages of the viewport snapshot. */
export function getThemeTransitionClipPaths(
  variant: TransitionVariant,
  cx: number,
  cy: number,
  maxRadius: number,
  viewportWidth: number,
  viewportHeight: number,
): [string, string] {
  const toX = (x: number) => `${(x / viewportWidth) * 100}%`;
  const toY = (y: number) => `${(y / viewportHeight) * 100}%`;
  const point = (x: number, y: number) => `${toX(x)} ${toY(y)}`;
  // circle() percentage radii resolve against hypot(w, h) / sqrt(2) of the reference box.
  const toRadius = (r: number) => `${(r / (Math.hypot(viewportWidth, viewportHeight) / Math.SQRT2)) * 100}%`;

  switch (variant) {
    case 'triangle': {
      const scale = maxRadius * 2.2;
      const dx = (Math.sqrt(3) / 2) * scale;
      const verts = [
        point(cx, cy - scale),
        point(cx + dx, cy + 0.5 * scale),
        point(cx - dx, cy + 0.5 * scale),
      ].join(', ');
      return [polygonCollapsed(point(cx, cy), 3), `polygon(${verts})`];
    }
    case 'diamond': {
      const R = maxRadius * Math.SQRT2;
      const end = [point(cx, cy - R), point(cx + R, cy), point(cx, cy + R), point(cx - R, cy)].join(', ');
      return [polygonCollapsed(point(cx, cy), 4), `polygon(${end})`];
    }
    case 'circle':
    default:
      return [`circle(0% at ${point(cx, cy)})`, `circle(${toRadius(maxRadius)} at ${point(cx, cy)})`];
  }
}

const ICON = 'absolute size-4 transition-all duration-[var(--dur-base)] ease-[var(--ease-instrument)]';

export const AnimatedThemeToggler = ({
  className,
  duration = 400,
  variant = 'circle',
  fromCenter = false,
  ...props
}: AnimatedThemeTogglerProps) => {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const buttonRef = useRef<HTMLButtonElement>(null);
  const isTransitioningRef = useRef(false);
  const activeAnimRef = useRef<Animation | null>(null);

  const cancelAnim = useCallback(() => {
    activeAnimRef.current?.cancel();
    activeAnimRef.current = null;
  }, []);

  useEffect(
    () => () => {
      cancelAnim();
      const root = document.documentElement;
      if (root.dataset.magicuiThemeVt !== 'active') return;
      delete root.dataset.magicuiThemeVt;
      root.style.removeProperty('--magicui-theme-toggle-vt-duration');
      root.style.removeProperty('--magicui-theme-vt-clip-from');
    },
    [cancelAnim],
  );

  const toggleTheme = useCallback(() => {
    const button = buttonRef.current;
    const root = document.documentElement;
    if (!button || isTransitioningRef.current || root.dataset.magicuiThemeVt === 'active') return;

    const next: Theme = isDark ? 'light' : 'dark';
    const applyTheme = () => {
      // Exactly one of the two classes, as the provider and THEME_INIT keep it; set here
      // synchronously so the transition's "new" snapshot already shows the new theme.
      root.classList.remove('light', 'dark');
      root.classList.add(next);
      setTheme(next);
    };

    if (typeof document.startViewTransition !== 'function') {
      applyTheme();
      return;
    }

    // innerWidth/innerHeight (not visualViewport): percentages resolve against the snapshot
    // reference box, which includes classic scrollbars.
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    let x: number;
    let y: number;
    if (fromCenter) {
      x = viewportWidth / 2;
      y = viewportHeight / 2;
    } else {
      const { top, left, width, height } = button.getBoundingClientRect();
      x = left + width / 2;
      y = top + height / 2;
    }
    const maxRadius = Math.hypot(Math.max(x, viewportWidth - x), Math.max(y, viewportHeight - y));
    const clipPath = getThemeTransitionClipPaths(variant, x, y, maxRadius, viewportWidth, viewportHeight);

    root.dataset.magicuiThemeVt = 'active';
    root.style.setProperty('--magicui-theme-toggle-vt-duration', `${duration}ms`);
    // Pin the collapsed clip-path in CSS so Firefox does not paint the new theme unclipped
    // between the snapshot and the ready.then() animation (app/globals.css).
    root.style.setProperty('--magicui-theme-vt-clip-from', clipPath[0]);
    const cleanup = () => {
      isTransitioningRef.current = false;
      delete root.dataset.magicuiThemeVt;
      root.style.removeProperty('--magicui-theme-toggle-vt-duration');
      root.style.removeProperty('--magicui-theme-vt-clip-from');
      cancelAnim();
    };

    isTransitioningRef.current = true;
    const transition = document.startViewTransition(() => {
      flushSync(applyTheme);
    });
    if (typeof transition?.finished?.finally === 'function') {
      transition.finished.finally(cleanup).catch(() => {});
    } else {
      cleanup();
    }

    const ready = transition?.ready;
    if (ready && typeof ready.then === 'function') {
      ready
        .then(() => {
          activeAnimRef.current = root.animate(
            { clipPath },
            { duration, easing: 'ease-in-out', fill: 'forwards', pseudoElement: '::view-transition-new(root)' },
          );
        })
        .catch(() => {});
    }
  }, [variant, fromCenter, duration, isDark, setTheme, cancelAnim]);

  return (
    <button
      type="button"
      ref={buttonRef}
      onClick={toggleTheme}
      aria-pressed={isDark}
      data-state={isDark ? 'on' : 'off'}
      // MM170: `ui_interaction {name: 'nav.theme', action: 'switch', value: <theme it switches to>}`.
      data-track="nav.theme"
      data-track-action="switch"
      data-track-value={isDark ? 'light' : 'dark'}
      className={cn('mm-motion-always', className)}
      {...props}
    >
      <Sun aria-hidden="true" className={cn(ICON, isDark ? 'rotate-90 opacity-0' : 'rotate-0 opacity-100')} />
      <Moon aria-hidden="true" className={cn(ICON, isDark ? 'rotate-0 opacity-100' : '-rotate-90 opacity-0')} />
    </button>
  );
};

export default AnimatedThemeToggler;
