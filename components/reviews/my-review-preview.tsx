'use client';

import * as React from 'react';
import { Star, UserRound } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import type { AccountCopy } from '@/components/account/account-copy';
import type { Review } from '@/lib/reviews/api';
import { cn } from '@/lib/utils';

/**
 * The author's own review, drawn close to the public card (design REVIEWS.md §4.5) so the
 * Profile tab shows what the marquee would. MM153 owns the public `ReviewCard`; the coordinator
 * may swap this for it once both land. Built from the author's `Review` (which carries the
 * plan as `tier_at_submit`), not a `PublicReview`.
 */

export interface MyReviewPreviewProps {
  review: Review;
  /** The localized tool name the review names, when it names one. */
  toolName: string | null;
  /** Month and year of the review ("NOV 2026"), formatted by the caller's locale. */
  when: string;
  labels: AccountCopy['review']['card'];
  className?: string;
}

/** Two token tints by the parity of the id, so the tile hue is stable per review (§4.5). */
function tintOf(id: string): 'primary' | 'data' {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h) % 2 === 0 ? 'primary' : 'data';
}

function initialsOf(name: string): string {
  const parts = name.replace(/\./g, '').trim().split(/\s+/).filter(Boolean);
  const first = Array.from(parts[0] ?? '')[0] ?? '';
  const last = parts.length > 1 ? (Array.from(parts[parts.length - 1])[0] ?? '') : '';
  return (first + last).toUpperCase();
}

export function MyReviewPreview({ review, toolName, when, labels, className }: MyReviewPreviewProps) {
  const name = review.display_name;
  const tint = tintOf(review.id);
  const plan = review.tier_at_submit === 'pro' ? labels.pro : review.tier_at_submit === 'premium' ? labels.premium : null;

  return (
    <figure
      className={cn(
        'flex w-full max-w-[320px] flex-col gap-4 rounded-lg border border-edge bg-surface-1 p-5 shadow-[inset_0_1px_0_var(--edge-highlight)]',
        className,
      )}
    >
      <div className="flex items-center gap-0.5" role="img" aria-label={labels.ratingLabel.replace('{{n}}', String(review.rating))}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Star
            key={n}
            aria-hidden="true"
            strokeWidth={1.75}
            className={cn('size-4', n <= review.rating ? 'fill-premium text-premium' : 'fill-transparent text-muted-foreground/60')}
          />
        ))}
      </div>

      {review.body ? (
        <blockquote dir="auto" className="line-clamp-5 text-[0.9375rem] leading-relaxed text-foreground">
          {review.body}
        </blockquote>
      ) : (
        <p className="text-sm text-muted-foreground">{labels.starsOnly}</p>
      )}

      <figcaption className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={cn(
            'inline-flex size-9 shrink-0 items-center justify-center rounded-md text-xs font-semibold',
            name
              ? tint === 'primary'
                ? 'bg-primary/15 text-[var(--accent-primary)]'
                : 'bg-data/15 text-data'
              : 'bg-surface-3 text-muted-foreground',
          )}
        >
          {name ? initialsOf(name) : <UserRound className="size-4" />}
        </span>
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span dir="auto" className="truncate text-sm font-medium text-foreground">
              {name ?? labels.anonymous}
            </span>
            {plan ? (
              <Badge variant="outline" className="border-premium/50 text-premium">
                {plan}
              </Badge>
            ) : null}
          </span>
          {review.role ? (
            <span dir="auto" className="block truncate text-xs text-muted-foreground">
              {review.role}
            </span>
          ) : null}
        </span>
      </figcaption>

      <div className="flex items-baseline justify-between gap-3 border-t border-edge pt-3 font-mono text-[0.6875rem] tracking-wide text-muted-foreground">
        <span className="min-w-0 truncate">
          <span className="me-2 uppercase">{labels.used}</span>
          <span className="text-foreground">{toolName ?? labels.siteWide}</span>
        </span>
        <span className="shrink-0 uppercase tabular-nums">{when}</span>
      </div>
    </figure>
  );
}

export default MyReviewPreview;
