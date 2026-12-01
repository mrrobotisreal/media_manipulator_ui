'use client';

import { useEffect, useState } from 'react';

/**
 * How many CSS pixels of the layout viewport the on-screen keyboard covers (0 on desktop and
 * whenever no keyboard is up). From `visualViewport`: the part of the window below the visual
 * viewport. A bottom sheet lifts itself by this much so its focused field stays above the
 * keyboard (iOS Safari does not resize fixed elements for the keyboard; Android Chrome does,
 * and then the inset is ~0).
 */
export function useKeyboardInset(enabled = true): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => {
      const covered = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      // Below ~80 px it is browser chrome (a URL bar collapsing), not a keyboard.
      setInset(covered > 80 ? covered : 0);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      setInset(0);
    };
  }, [enabled]);
  return inset;
}

/**
 * onFocus handler that keeps a field in view once the keyboard has finished opening (the
 * keyboard animates for ~300 ms; scrolling earlier aims at the old viewport).
 */
export function keepFieldInView(e: { currentTarget: HTMLElement }): void {
  const el = e.currentTarget;
  window.setTimeout(() => el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }), 320);
}
