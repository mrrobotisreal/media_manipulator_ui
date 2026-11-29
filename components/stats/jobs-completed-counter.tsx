'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { useQuery } from '@tanstack/react-query';

import { formatCount } from '@/lib/formatCount';
import { useLocalization } from '@/i18n/useLocalization';
import { cn, getBaseURL } from '@/lib/utils';

/**
 * The live "N jobs completed" counter (MM145 decision 8).
 *
 * Reads the API's public aggregate, `GET /api/stats/public` → `{ jobsCompleted, asOf }`
 * (every completed server job plus Motion exports; no per-tool breakdown is public). The
 * API caches it for 30 s, so a 30 s refetch with a 25 s stale time asks once per cache
 * window, and only while the tab is visible.
 *
 * FAILS SILENT. Loading without data, an error, or a malformed body renders nothing: a
 * counter that shows 0 or a dash is a claim the product cannot back up.
 *
 * The NumberTicker (and with it `motion`) is a lazy chunk: the footer variant is on every
 * page, and the shared bundle must not carry the animation library for one number. Until
 * the chunk arrives the plain formatted number renders, so nothing shifts.
 *
 * Two variants: `hero` on /sign-up, `footer` as one quiet line in the site footer.
 */

/**
 * Mitch wants this counter on the home page once the number is at least 1,000 (MM145
 * decision 8). MM148 placed it in the home hero with `min={HOME_COUNTER_MIN}`: below the
 * threshold it renders nothing, and it appears by itself once the count crosses it.
 * Both variants carry `.mm-motion-always`, so wherever it is placed (footer, /sign-up, home)
 * the ticker and live dot animate even with "Reduce motion" on (Mitch, 2026-11-28).
 */
export const HOME_COUNTER_MIN = 1000;

export const PUBLIC_STATS_QUERY_KEY = ['stats', 'public'] as const;

export interface PublicStats {
  jobsCompleted: number;
  asOf: string;
}

export function isPublicStats(body: unknown): body is PublicStats {
  if (!body || typeof body !== 'object') return false;
  const { jobsCompleted, asOf } = body as Record<string, unknown>;
  return (
    typeof jobsCompleted === 'number' &&
    Number.isFinite(jobsCompleted) &&
    jobsCompleted > 0 &&
    typeof asOf === 'string'
  );
}

export async function fetchPublicStats(): Promise<PublicStats> {
  const response = await fetch(`${getBaseURL()}/stats/public`, { credentials: 'omit' });
  if (!response.ok) throw new Error(`stats ${response.status}`);
  const body: unknown = await response.json();
  if (!isPublicStats(body)) throw new Error('stats: malformed body');
  return body;
}

export function usePublicStats() {
  return useQuery({
    queryKey: PUBLIC_STATS_QUERY_KEY,
    queryFn: fetchPublicStats,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    staleTime: 25_000,
    retry: 1,
  });
}

const NumberTicker = dynamic(() => import('@/components/magicui/number-ticker').then((m) => m.NumberTicker), {
  ssr: false,
  loading: () => null,
});

/**
 * The ticker. While its lazy chunk loads, the stand-in shows 0, the number the count-up
 * starts from, so the entrance reads as one motion (0 → value) instead of value → 0 → value.
 * If the chunk fails to load, the stand-in shows the real value. The visible number is
 * aria-hidden; the real value is in the counter's sr-only sentence.
 */
function LiveNumber({ value, locale, className }: { value: number; locale: string; className?: string }) {
  const [state, setState] = React.useState<'loading' | 'ready' | 'failed'>('loading');
  React.useEffect(() => {
    let live = true;
    import('@/components/magicui/number-ticker').then(
      () => live && setState('ready'),
      () => live && setState('failed'),
    );
    return () => {
      live = false;
    };
  }, []);
  if (state === 'ready') return <NumberTicker startValue={0} value={value} locale={locale} className={className} />;
  return (
    <span className={cn('inline-block tabular-nums', className)}>
      {formatCount(state === 'failed' ? value : 0, locale)}
    </span>
  );
}

function LiveDot({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn('relative inline-flex size-2 shrink-0', className)}>
      <span className="absolute inset-0 rounded-full bg-success opacity-60 animate-ping" />
      <span className="relative inline-flex size-2 rounded-full bg-success" />
    </span>
  );
}

export function JobsCompletedCounter({
  variant,
  className,
  min,
}: {
  variant: 'hero' | 'footer';
  className?: string;
  /** Render nothing while the count is below this (the home hero passes HOME_COUNTER_MIN). */
  min?: number;
}) {
  const { t, language } = useLocalization(['interface']);
  const { data } = usePublicStats();
  if (!data) return null;
  if (min !== undefined && data.jobsCompleted < min) return null;
  const locale = language?.code ?? 'en-US';
  // The string is "{{value}} jobs completed". The full sentence (locale-formatted number) is
  // the accessible name; the visible copy is split around the number so the ticker can draw
  // it, which keeps word order a translator's decision.
  const label = t('interface:footer.jobsCompleted', { value: formatCount(data.jobsCompleted, locale) });
  const [before, after] = splitAround(t('interface:footer.jobsCompleted', { value: MARK }));

  if (variant === 'footer') {
    return (
      <p className={cn('mm-motion-always flex items-center gap-2 text-xs text-muted-foreground', className)} data-testid="jobs-counter-footer">
        <LiveDot />
        <span aria-hidden="true">
          {before}
          <LiveNumber value={data.jobsCompleted} locale={locale} className="num text-foreground" />
          {after}
        </span>
        <span className="sr-only">{label}</span>
      </p>
    );
  }

  return (
    <p
      className={cn('mm-motion-always inline-flex items-center gap-2.5 text-sm text-muted-foreground', className)}
      data-testid="jobs-counter-hero"
    >
      <LiveDot />
      <span aria-hidden="true">
        {before}
        <LiveNumber value={data.jobsCompleted} locale={locale} className="num text-base font-medium text-foreground" />
        {after}
      </span>
      <span className="sr-only">{label}</span>
    </p>
  );
}

/** Stand-in for the number while splitting the sentence (an invisible separator). */
const MARK = '\u2063';

/** "⁣ jobs completed" → ["", " jobs completed"]. */
export function splitAround(text: string): [string, string] {
  const i = text.indexOf(MARK);
  if (i < 0) return ['', ` ${text}`];
  return [text.slice(0, i), text.slice(i + MARK.length)];
}

export default JobsCompletedCounter;
