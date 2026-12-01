'use client';

import * as React from 'react';

import { isHeatmapPreview } from '@/lib/heatmapPreview';

/**
 * MM172: the `?heatmap=1` client island, mounted once by both root layouts
 * (lib/layoutScripts.tsx). It renders nothing. Inside the admin's framed preview it fetches
 * the measuring code (lib/heatmapHelper.ts, its own chunk) and starts answering the parent;
 * everywhere else it does nothing at all, so a visitor's first load carries only this file.
 */
export function HeatmapHelper() {
  React.useEffect(() => {
    if (!isHeatmapPreview()) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    import('@/lib/heatmapHelper')
      .then((m) => {
        if (!cancelled) stop = m.startHeatmapHelper();
      })
      .catch(() => {
        // The admin falls back to plain section boxes.
      });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);
  return null;
}

export default HeatmapHelper;
