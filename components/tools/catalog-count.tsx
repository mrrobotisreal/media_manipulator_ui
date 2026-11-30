'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';

import { useAfterIdle } from '@/components/magicui/use-after-idle';

/**
 * The /tools "Showing N of M tools" line (MM155 decision 4). The N ticks from the old count
 * to the new one whenever a search or a category tab changes it.
 *
 * - The template is the server-resolved `toolsIndex.showingCount` string. It is split at
 *   `{{count}}`, so word order stays the locale's own ("{{total}} 件中 {{count}} 件…" works
 *   the same as English); `{{total}}` is filled in as plain text.
 * - NumberTicker brings `motion`, so it is a lazy chunk fetched after idle (the Darkroom
 *   card's Border Beam fetches `motion` at the same moment). Until it arrives, and in
 *   environments without IntersectionObserver, the number is plain text. The ticker mounts
 *   on the current count (`startValue={count}`), so its arrival changes nothing on screen.
 * - The visible line is aria-hidden while the number can be mid-tick; screen readers get
 *   the final sentence once, from a polite sr-only live region beside it.
 * - Digits stay Latin (en-US formatting), as the plain-text count always was.
 */
const NumberTicker = dynamic(() => import('@/components/magicui/number-ticker').then((m) => m.NumberTicker), {
  ssr: false,
  loading: () => null,
});

const COUNT = /\{\{\s*count\s*\}\}/;
const fillRest = (template: string, total: number) => template.replace(/\{\{\s*total\s*\}\}/g, String(total));

export function CatalogCount({ template, count, total }: { template: string; count: number; total: number }) {
  const idle = useAfterIdle();
  // The count the ticker mounts on (null until its chunk is in); later changes animate from
  // wherever the spring is.
  const [mountedAt, setMountedAt] = React.useState<number | null>(null);
  const latest = React.useRef(count);
  React.useEffect(() => {
    latest.current = count;
  }, [count]);

  React.useEffect(() => {
    if (!idle || typeof IntersectionObserver === 'undefined') return;
    let live = true;
    import('@/components/magicui/number-ticker').then(
      () => live && setMountedAt(latest.current),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [idle]);

  const sentence = fillRest(template, total).replace(COUNT, String(count));
  const parts = template.split(COUNT);
  const ticker = mountedAt !== null && parts.length === 2;

  return (
    <div className="text-sm text-muted-foreground">
      <p data-testid="tool-catalog-count" aria-hidden="true">
        {ticker ? (
          <>
            {fillRest(parts[0], total)}
            <NumberTicker startValue={mountedAt} value={count} />
            {fillRest(parts[1], total)}
          </>
        ) : (
          sentence
        )}
      </p>
      <p className="sr-only" aria-live="polite">
        {sentence}
      </p>
    </div>
  );
}

export default CatalogCount;
