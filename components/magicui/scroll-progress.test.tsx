/**
 * MM157: the tutorials' reading-progress bar. Decoration only (aria-hidden, no pointer
 * events), and where the browser has no scroll timelines it writes --mm-scroll-progress
 * from the page's own scroll position.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

import { ScrollProgress } from './scroll-progress';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ScrollProgress (MM157)', () => {
  it('is hidden from assistive tech and never takes pointer events', () => {
    const { container } = render(<ScrollProgress />);
    const bar = container.querySelector('[data-scroll-progress]')!;
    expect(bar.getAttribute('aria-hidden')).toBe('true');
    expect(bar.className).toMatch(/pointer-events-none/);
    expect(bar.className).toMatch(/\bfixed\b/);
    expect(bar.className).toMatch(/mm-motion-always mm-scroll-progress/);
  });

  it('falls back to a scroll listener when scroll timelines are unsupported', () => {
    vi.stubGlobal('CSS', { supports: () => false });
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 3000 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1000 });
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 });

    const { container } = render(<ScrollProgress />);
    const bar = container.querySelector<HTMLElement>('[data-scroll-progress]')!;
    expect(bar.style.getPropertyValue('--mm-scroll-progress')).toBe('0');

    act(() => {
      (window as unknown as { scrollY: number }).scrollY = 1000;
      window.dispatchEvent(new Event('scroll'));
    });
    expect(bar.style.getPropertyValue('--mm-scroll-progress')).toBe('0.5');
  });

  it('leaves the bar to CSS when scroll timelines are supported', () => {
    vi.stubGlobal('CSS', { supports: () => true });
    const { container } = render(<ScrollProgress />);
    const bar = container.querySelector<HTMLElement>('[data-scroll-progress]')!;
    expect(bar.style.getPropertyValue('--mm-scroll-progress')).toBe('');
  });
});
