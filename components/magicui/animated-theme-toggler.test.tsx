/**
 * MM147: the nav's animated theme toggler drives the real ThemeProvider: `<html>` carries
 * exactly one of `.dark` / `.light`, the choice is written to `vite-ui-theme`, the class is
 * already swapped when the View Transition takes its "new" snapshot, and without
 * `startViewTransition` it is the plain switch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import { ThemeProvider } from '@/components/theme-provider';
import { AnimatedThemeToggler, getThemeTransitionClipPaths } from './animated-theme-toggler';

type Doc = { startViewTransition?: unknown };
const doc = document as unknown as Doc;
const html = document.documentElement;

function renderToggler() {
  render(
    <ThemeProvider>
      <AnimatedThemeToggler variant="triangle" aria-label="Toggle theme" />
    </ThemeProvider>,
  );
  return screen.getByRole('button', { name: 'Toggle theme' });
}

beforeEach(() => {
  localStorage.clear();
  html.className = 'dark';
  delete doc.startViewTransition;
});

afterEach(() => {
  cleanup();
  delete doc.startViewTransition;
  html.className = '';
});

describe('AnimatedThemeToggler (MM147)', () => {
  it('falls back to the plain switch without startViewTransition, flipping .dark/.light and storing the choice', () => {
    const button = renderToggler();
    expect(button.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(button);
    expect(html.classList.contains('light')).toBe(true);
    expect(html.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('vite-ui-theme')).toBe('light');
    expect(button.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(button);
    expect(html.classList.contains('dark')).toBe(true);
    expect(html.classList.contains('light')).toBe(false);
    expect(localStorage.getItem('vite-ui-theme')).toBe('dark');
  });

  it('applies the new theme synchronously inside the view transition callback and animates the new snapshot', async () => {
    const animate = vi.fn(() => ({ cancel: vi.fn() }));
    (html as unknown as { animate: unknown }).animate = animate;
    let classDuringCallback = '';
    let finish!: () => void;
    doc.startViewTransition = vi.fn((cb: () => void) => {
      cb();
      classDuringCallback = html.className;
      return {
        ready: Promise.resolve(),
        finished: new Promise<void>((resolve) => {
          finish = resolve;
        }),
      };
    });

    const button = renderToggler();
    fireEvent.click(button);

    expect(classDuringCallback).toBe('light');
    expect(localStorage.getItem('vite-ui-theme')).toBe('light');
    expect(html.dataset.magicuiThemeVt).toBe('active');
    expect(html.style.getPropertyValue('--magicui-theme-vt-clip-from')).toMatch(/^polygon\(/);

    await act(async () => {});
    expect(animate).toHaveBeenCalledTimes(1);
    const [keyframes, options] = animate.mock.calls[0] as unknown as [{ clipPath: string[] }, { pseudoElement: string }];
    expect(keyframes.clipPath).toHaveLength(2);
    expect(options.pseudoElement).toBe('::view-transition-new(root)');

    // A second click mid-transition is ignored.
    fireEvent.click(button);
    expect(html.className).toBe('light');

    await act(async () => finish());
    expect(html.dataset.magicuiThemeVt).toBeUndefined();
    expect(html.style.getPropertyValue('--magicui-theme-vt-clip-from')).toBe('');
  });

  it('the triangle grows from the button centre to cover the whole viewport', () => {
    const [from, to] = getThemeTransitionClipPaths('triangle', 100, 50, 1000, 1000, 500);
    expect(from).toBe('polygon(10% 10%, 10% 10%, 10% 10%)');
    // scale = 2.2 x maxRadius: the apex is far above the viewport.
    expect(to.startsWith('polygon(10% -430%,')).toBe(true);
  });
});
