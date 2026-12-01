/** Run non-critical setup when the browser is idle, with a timeout fallback. Returns a cancel. */
export function onIdle(callback: () => void, timeout = 2000): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const w = window as typeof window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (handle: number) => void;
  };
  if (typeof w.requestIdleCallback === 'function') {
    const handle = w.requestIdleCallback(callback, { timeout });
    return () => w.cancelIdleCallback?.(handle);
  }
  const timer = window.setTimeout(callback, Math.min(timeout, 1500));
  return () => window.clearTimeout(timer);
}
