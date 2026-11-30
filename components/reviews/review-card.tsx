import { Star, UserRound } from 'lucide-react';

import { Panel } from '@/components/darkroom/panel';
import { Badge } from '@/components/ui/badge';
import type { PublicReview } from '@/lib/reviews/featured';
import { cn } from '@/lib/utils';

/**
 * One review, as it appears in the public marquee and in the account "Your review" preview
 * (MM153; design docs/design/REVIEWS.md §4.5).
 *
 * Server-safe and presentational: no hooks, no state, no fetching. Every string arrives in
 * `labels` and the tool's display name in `toolName` (the caller resolves it from the tool
 * registry, `lib/reviews/card-copy.ts` on the server), so the client account tab can render
 * the same card with its own copy.
 *
 * Markup is `<figure><blockquote>…</blockquote><figcaption>…</figcaption></figure>`: the quote
 * is the review, the caption is who wrote it and what they used. The proof line ("Used
 * {tool} · month year") is set like a contact-sheet frame caption in the mono face: the one
 * distinctive element, and a fact the review's job history backs.
 */

export interface ReviewCardLabels {
  /** "{{rating}} out of 5 stars" (sr-only). */
  stars: string;
  /** Name shown when the reviewer chose Anonymous. */
  anonymous: string;
  /** The proof line's verb, "Used". */
  used: string;
  /** "Written in {{language}}" for the language tag (title + sr-only). */
  language: string;
  /** Plan badge text; Free shows no badge at all. */
  plan: { premium: string; pro: string };
  /** Account preview only: shown instead of the quote for a star-only answer (public reviews always have text). */
  emptyBody?: string;
}

export interface ReviewCardProps {
  review: PublicReview;
  labels: ReviewCardLabels;
  /** The reviewed tool's display name, or the site name for a site-wide review. */
  toolName: string;
  /** The page's locale (e.g. `en-US`): month formatting and the language-tag rule. */
  pageLocale: string;
  className?: string;
}

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

const primaryLanguage = (tag: string) => tag.trim().toLowerCase().replace(/_/g, '-').split('-')[0] ?? '';

/** Initials from the attribution the API built ("Mitch W." -> "MW", "Mitch" -> "M"). */
export function reviewInitials(displayName: string): string {
  const words = displayName.trim().split(/\s+/).filter(Boolean);
  const first = (w: string | undefined) => (w ? (Array.from(w)[0] ?? '') : '');
  const initials = words.length > 1 ? first(words[0]) + first(words[words.length - 1]) : first(words[0]);
  return initials.toLocaleUpperCase();
}

/** Coral or teal tile, chosen by the id's parity so a review keeps its colour everywhere. */
export function monogramTone(id: string): 'coral' | 'teal' {
  let sum = 0;
  for (let i = 0; i < id.length; i += 1) sum += id.charCodeAt(i);
  return sum % 2 === 0 ? 'coral' : 'teal';
}

function languageName(tag: string, pageLocale: string): string {
  try {
    return new Intl.DisplayNames([pageLocale], { type: 'language' }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

function monthYear(iso: string, pageLocale: string): string {
  const date = new Date(iso);
  try {
    return new Intl.DateTimeFormat(pageLocale, { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
  }
}

const STAR_SLOTS = [1, 2, 3, 4, 5] as const;

export function ReviewCard({ review, labels, toolName, pageLocale, className }: ReviewCardProps) {
  const name = review.display_name?.trim() || null;
  const showLanguage = primaryLanguage(review.locale) !== primaryLanguage(pageLocale);
  const language = showLanguage ? languageName(review.locale, pageLocale) : '';
  const tone = monogramTone(review.id);
  const plan = review.tier === 'premium' || review.tier === 'pro' ? labels.plan[review.tier] : null;

  return (
    <Panel
      padding={false}
      className={cn('flex h-full w-[280px] shrink-0 flex-col sm:w-[320px]', className)}
      data-review-card={review.id}
    >
      <figure className="flex h-full flex-col">
        <div className="flex flex-1 flex-col gap-3 p-5 pb-4">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-0.5 text-premium">
              {STAR_SLOTS.map((slot) => (
                <Star
                  key={slot}
                  aria-hidden="true"
                  className={cn('size-3.5', slot <= review.rating ? 'fill-current' : 'text-edge-strong')}
                  strokeWidth={1.75}
                />
              ))}
              <span className="sr-only">{fill(labels.stars, { rating: review.rating })}</span>
            </span>
            {showLanguage ? (
              <span
                className="num rounded-xs border border-edge px-1.5 py-0.5 text-[0.6875rem] uppercase leading-none tracking-wider text-muted-foreground"
                title={fill(labels.language, { language })}
                data-review-language={review.locale}
              >
                <span aria-hidden="true">{primaryLanguage(review.locale)}</span>
                <span className="sr-only">{fill(labels.language, { language })}</span>
              </span>
            ) : null}
          </div>

          {review.body ? (
            <blockquote lang={review.locale} dir="auto" className="flex-1">
              <p className="line-clamp-5 text-sm leading-relaxed text-pretty text-foreground">{review.body}</p>
            </blockquote>
          ) : (
            <p className="flex-1 text-sm text-muted-foreground">{labels.emptyBody}</p>
          )}
        </div>

        <figcaption className="flex flex-col">
          <div className="flex items-center gap-3 px-5 pb-4">
            {name ? (
              <span
                aria-hidden="true"
                data-monogram={tone}
                className={cn(
                  'grid size-9 shrink-0 place-items-center rounded-md text-xs font-semibold',
                  tone === 'coral' ? 'bg-primary/12 text-primary' : 'bg-data/12 text-data',
                )}
              >
                {reviewInitials(name)}
              </span>
            ) : (
              <span
                aria-hidden="true"
                data-monogram="anonymous"
                className="grid size-9 shrink-0 place-items-center rounded-md bg-surface-2 text-muted-foreground"
              >
                <UserRound className="size-4" strokeWidth={1.75} />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-2">
                {/* bdi: an RTL name keeps its own direction without moving the row. */}
                <bdi className="truncate text-sm font-medium text-foreground">{name ?? labels.anonymous}</bdi>
                {plan ? (
                  <Badge variant="outline" className="border-premium/40 px-1.5 text-[0.6875rem] text-premium">
                    {plan}
                  </Badge>
                ) : null}
              </span>
              {review.role ? (
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                  <bdi>{review.role}</bdi>
                </span>
              ) : null}
            </span>
          </div>

          {/* The proof line: a frame caption, in the mono face used for data labels. */}
          <p
            className="flex items-start justify-between gap-3 border-t border-edge px-5 py-3 font-mono text-[0.6875rem] uppercase leading-snug tracking-wider"
            data-review-proof=""
          >
            {/* Long tool names wrap to a second line rather than losing their end. */}
            <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">
              <span className="text-muted-foreground">{labels.used}</span>{' '}
              <span className="text-foreground">{toolName}</span>
            </span>
            <time dateTime={review.created_at} className="num shrink-0 text-muted-foreground">
              {monthYear(review.created_at, pageLocale)}
            </time>
          </p>
        </figcaption>
      </figure>
    </Panel>
  );
}

export default ReviewCard;
