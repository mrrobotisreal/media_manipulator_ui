import * as React from 'react';

import { MagicCard } from '@/components/magicui/magic-card';
import { cn } from '@/lib/utils';

/**
 * MM157: the quiet teal spotlight round a tutorial's numbered step list. A raised hairline
 * box (so the steps read as one block) with the Magic Card spotlight on hover and on focus
 * inside (a step's link). Nothing moves at rest, so it never pulls the eye off the prose.
 *
 * A wrapper, not `asChild`: the spotlight layers are spans, and an <ol> may only hold <li>.
 */
export function TutorialSpotlight({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <MagicCard
      tone="data"
      strength="quiet"
      gradientSize={320}
      data-tutorial-spotlight=""
      className={cn('mb-4 rounded-md border border-edge bg-surface-2/50 px-4 py-3 sm:px-5', className)}
    >
      {children}
    </MagicCard>
  );
}

export default TutorialSpotlight;
