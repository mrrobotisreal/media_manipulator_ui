import { Clapperboard, Clock, Coins, Layers, Monitor, type LucideIcon } from 'lucide-react';

import type { RestorationLimitFact } from '@/lib/restoreFeatureCopy';
import { cn } from '@/lib/utils';

const ICONS: Record<RestorationLimitFact['kind'], LucideIcon | null> = {
  clip: Clock,
  source: Monitor,
  models: Layers,
  long: Clapperboard,
  aiJob: Coins,
  fallback: null,
};

/**
 * MM194 decision 4: the first screen of /tools/ai-video-restoration says the limits in one line,
 * read from GET /api/video-restore/capabilities on the server: clip length, source size, how
 * many models, the long-video mode (MM236) and what a run costs. A server component, so the facts are in the prerendered HTML
 * before the panel hydrates.
 *
 * One `<ul>` of short facts, each with a small teal glyph, that wraps as whole facts (never
 * mid-fact) on a phone. `aria-label` names the list; the facts read as plain text.
 */
export function RestorationLimitsLine({
  facts,
  label,
  className,
}: {
  facts: readonly RestorationLimitFact[];
  label: string;
  className?: string;
}) {
  if (facts.length === 0) return null;
  return (
    <ul
      aria-label={label}
      data-testid="restoration-limits"
      data-section="restoration-limits"
      className={cn('mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground', className)}
    >
      {facts.map((fact) => {
        const Icon = ICONS[fact.kind];
        return (
          <li key={fact.kind} className="inline-flex items-center gap-1.5" data-fact={fact.kind}>
            {Icon ? <Icon aria-hidden="true" className="size-4 shrink-0 text-data" /> : null}
            <span>{fact.text}</span>
          </li>
        );
      })}
    </ul>
  );
}

export default RestorationLimitsLine;
