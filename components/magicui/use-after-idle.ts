'use client';

import { useEffect, useState } from 'react';

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

/**
 * True once the browser is idle after hydration (MM148 decision 9): the gate for
 * decoration that needs `motion` (Border Beam, Word Rotate), so its chunk downloads after
 * the page is usable instead of competing with the first load. Safari has no
 * requestIdleCallback; there a short timeout stands in. Always false during SSR and the
 * hydrating render, so the server HTML and the first client render match.
 */
export function useAfterIdle(timeout = 2000): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    const w = window as IdleWindow;
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => setIdle(true), { timeout });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(() => setIdle(true), 300);
    return () => window.clearTimeout(id);
  }, [timeout]);
  return idle;
}
