'use client';

import * as React from 'react';
import { Check, LifeBuoy, X } from 'lucide-react';

import { useLocalization } from '@/i18n/useLocalization';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';
import { EVENTS } from '@/lib/analytics';
import { trackReview } from '@/lib/reviews/analytics';
import type { Review, ReviewDisplayMode, ReviewSurface } from '@/lib/reviews/api';
import { useSaveReview } from '@/lib/reviews/queries';
import {
  REVIEW_BODY_MAX,
  REVIEW_BODY_MIN,
  REVIEW_ROLE_MAX,
  asRating,
  buildReviewPut,
  clearDraft,
  composerErrorKey,
  defaultDisplayMode,
  displayNameOptions,
  isPrivateDraft,
  readDraft,
  reviewTextLength,
  submittedProps,
  supportHref,
  validateDraft,
  writeDraft,
  type ComposerErrorKey,
  type ReviewDraft,
} from '@/lib/reviews/rules';
import type { ReviewTool } from '@/lib/reviews/toolContext';
import { cn } from '@/lib/utils';

import { StarRating } from './star-rating';

// ---------------------------------------------------------------------------
// The draft: one per browser session, kept until it posts (design REVIEWS.md §4.2)
// ---------------------------------------------------------------------------

function initialDraft(existing: Review | null, name: string | null, freshRating: boolean): ReviewDraft {
  const stored = readDraft();
  // A new ask starts with empty stars (the person has not answered it); the words they had
  // typed before are still theirs.
  const saved = stored && freshRating ? { ...stored, rating: undefined } : stored;
  const base: ReviewDraft = existing
    ? {
        rating: existing.rating,
        text: existing.body ?? '',
        toolAttached: existing.tool !== null,
        displayMode: existing.display_mode,
        role: existing.role ?? '',
        consent: existing.consent_public,
      }
    : { rating: null, text: '', toolAttached: true, displayMode: defaultDisplayMode(name), role: '', consent: true };
  if (!saved) return base;
  return {
    rating: typeof saved.rating === 'number' ? saved.rating : base.rating,
    text: typeof saved.text === 'string' ? saved.text : base.text,
    toolAttached: typeof saved.toolAttached === 'boolean' ? saved.toolAttached : base.toolAttached,
    displayMode: saved.displayMode ?? base.displayMode,
    role: typeof saved.role === 'string' ? saved.role : base.role,
    consent: typeof saved.consent === 'boolean' ? saved.consent : base.consent,
  };
}

/**
 * The composer's state, persisted to sessionStorage on every change so a reload, a failed
 * post or an accidental close never loses what was typed. The rating rides in the draft too.
 */
export function useReviewDraft(existing: Review | null, name: string | null, opts: { freshRating?: boolean } = {}) {
  const [draft, setDraft] = React.useState<ReviewDraft>(() => initialDraft(existing, name, !!opts.freshRating));
  const update = React.useCallback((patch: Partial<ReviewDraft>) => {
    setDraft((d) => {
      const next = { ...d, ...patch };
      writeDraft(next);
      return next;
    });
  }, []);
  return [draft, update] as const;
}

// ---------------------------------------------------------------------------
// The composer fields (stage 2)
// ---------------------------------------------------------------------------

export interface ReviewComposerProps {
  draft: ReviewDraft;
  onDraft: (patch: Partial<ReviewDraft>) => void;
  surface: ReviewSurface;
  tool: ReviewTool;
  jobId?: string | null;
  /** The author's current review when this is an edit. */
  existing: Review | null;
  /** The account's display name, for the attribution preview. */
  name: string | null;
  /** Focus the textarea when the composer opens (a deliberate star pick). */
  autoFocus?: boolean;
  onPosted: (review: Review, isPrivate: boolean) => void;
  onCancel: () => void;
}

/** True on touch devices, where the virtual keyboard can cover a focused field. */
const coarsePointer = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

/** Keeps a focused field above the virtual keyboard (keyboard-avoiding on every input). */
function keepAboveKeyboard(event: React.FocusEvent<HTMLElement>) {
  if (!coarsePointer()) return;
  const el = event.currentTarget;
  // The keyboard animates in after focus: wait for the viewport to shrink first.
  window.setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 250);
}

export function ReviewComposer({ draft, onDraft, surface, tool, jobId, existing, name, autoFocus, onPosted, onCancel }: ReviewComposerProps) {
  const { t, language } = useLocalization(['interface']);
  const localized = useLocalizedHref();
  const save = useSaveReview();
  const ids = React.useId();
  const textRef = React.useRef<HTMLTextAreaElement>(null);
  const [error, setError] = React.useState<ComposerErrorKey | null>(null);

  React.useEffect(() => {
    if (autoFocus) textRef.current?.focus({ preventScroll: !coarsePointer() });
  }, [autoFocus]);

  const rating = draft.rating ?? 0;
  const low = rating >= 1 && rating <= 3;
  const chars = reviewTextLength(draft.text);
  const over = chars > REVIEW_BODY_MAX;
  const isPrivate = isPrivateDraft({ text: draft.text, consent: draft.consent });
  const names = displayNameOptions(name);
  const toolName = tool.name;
  const showTool = !!tool.tool && !!toolName;

  const placeholder = low
    ? toolName && draft.toolAttached
      ? t('reviews.composer.placeholderLowTool', { tool: toolName })
      : t('reviews.composer.placeholderLow')
    : toolName && draft.toolAttached
      ? t('reviews.composer.placeholderTool', { tool: toolName })
      : t('reviews.composer.placeholder');

  const post = async () => {
    const invalid = validateDraft(draft);
    if (invalid) {
      setError(invalid);
      if (invalid === 'tooShort' || invalid === 'tooLong') textRef.current?.focus();
      return;
    }
    setError(null);
    const body = buildReviewPut(draft, { surface, locale: language.code, tool: tool.tool, jobId });
    try {
      const review = await save.mutateAsync({ body });
      trackReview(EVENTS.REVIEW_SUBMITTED, submittedProps(body, existing !== null));
      clearDraft();
      onPosted(review, isPrivate);
    } catch (err) {
      setError(composerErrorKey(err));
    }
  };

  const errorText = (key: ComposerErrorKey) =>
    t(`reviews.composer.errors.${key}`, { min: REVIEW_BODY_MIN, max: key === 'roleTooLong' ? REVIEW_ROLE_MAX : REVIEW_BODY_MAX });

  const modes: Array<{ mode: ReviewDisplayMode; label: string }> = [
    ...(names.name_initial ? [{ mode: 'name_initial' as const, label: names.name_initial }] : []),
    ...(names.first_name ? [{ mode: 'first_name' as const, label: names.first_name }] : []),
    { mode: 'anonymous', label: t('reviews.composer.anonymous') },
  ];
  // A remembered mode the current name cannot render (the name was removed) falls back.
  const mode = modes.some((m) => m.mode === draft.displayMode) ? draft.displayMode : modes[0].mode;

  return (
    <div
      className="grid gap-4"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <div className="grid gap-1.5">
        <label htmlFor={`${ids}-text`} className="text-sm font-medium text-foreground">
          {low ? t('reviews.composer.promptLow') : t('reviews.composer.promptHigh')}
        </label>
        <div className="relative">
          <textarea
            id={`${ids}-text`}
            ref={textRef}
            dir="auto"
            rows={4}
            value={draft.text}
            placeholder={placeholder}
            aria-describedby={`${ids}-hint ${ids}-count`}
            aria-invalid={error === 'tooShort' || error === 'tooLong' || over || undefined}
            onChange={(event) => {
              onDraft({ text: event.target.value });
              if (error === 'tooShort' || error === 'tooLong') setError(null);
            }}
            onFocus={keepAboveKeyboard}
            className="block min-h-28 w-full resize-y rounded-md border border-input bg-surface-0/60 px-3 pt-2.5 pb-7 text-base leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 aria-[invalid=true]:border-destructive md:text-sm"
          />
          <span
            id={`${ids}-count`}
            className={cn(
              'num pointer-events-none absolute end-3 bottom-2 font-mono text-xs tabular-nums',
              over ? 'text-destructive' : 'text-muted-foreground',
            )}
          >
            {t('reviews.composer.counter', { n: chars, max: REVIEW_BODY_MAX })}
          </span>
        </div>
        <p id={`${ids}-hint`} className="text-xs text-muted-foreground">
          {t('reviews.composer.lengthHint', { min: REVIEW_BODY_MIN, max: REVIEW_BODY_MAX })}
        </p>
        {low ? (
          <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
            <LifeBuoy aria-hidden="true" className="size-4 shrink-0 text-data" />
            <span>{t('reviews.composer.helpLead')}</span>
            <a
              href={localized(supportHref(tool.tool))}
              target="_blank"
              rel="noopener"
              onClick={() => trackReview(EVENTS.REVIEW_HELP_CLICKED, { rating: asRating(rating) })}
              className="font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-foreground"
            >
              {t('reviews.composer.helpLink')}
            </a>
          </p>
        ) : null}
      </div>

      {showTool ? (
        <div className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 text-sm sm:min-h-9">
          {draft.toolAttached ? (
            <>
              <span className="text-muted-foreground">{t('reviews.composer.usedLabel')}</span>
              <span className="inline-flex items-center gap-1 rounded-md border border-edge bg-surface-2 py-0.5 ps-2.5 pe-1 text-foreground">
                {toolName}
                <button
                  type="button"
                  onClick={() => onDraft({ toolAttached: false })}
                  aria-label={t('reviews.composer.removeTool')}
                  title={t('reviews.composer.removeTool')}
                  className="inline-flex size-8 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-surface-3 hover:text-foreground sm:size-6"
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              </span>
            </>
          ) : (
            <>
              <span className="text-muted-foreground">{t('reviews.composer.siteWide')}</span>
              <button
                type="button"
                onClick={() => onDraft({ toolAttached: true })}
                className="min-h-11 font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-foreground sm:min-h-0"
              >
                {t('reviews.composer.restoreTool', { tool: toolName })}
              </button>
            </>
          )}
        </div>
      ) : null}

      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-sm font-medium text-foreground">{t('reviews.composer.showNameAs')}</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {modes.map((m) => (
            <label key={m.mode} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-foreground sm:min-h-8">
              <input
                type="radio"
                name={`${ids}-mode`}
                value={m.mode}
                checked={mode === m.mode}
                onChange={() => onDraft({ displayMode: m.mode })}
                className="size-4 accent-[var(--accent-primary)]"
              />
              <span dir="auto">{m.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-1.5 sm:max-w-sm">
        <label htmlFor={`${ids}-role`} className="text-sm font-medium text-foreground">
          {t('reviews.composer.roleLabel')}
        </label>
        <input
          id={`${ids}-role`}
          type="text"
          dir="auto"
          value={draft.role}
          maxLength={REVIEW_ROLE_MAX}
          autoComplete="organization-title"
          placeholder={t('reviews.composer.rolePlaceholder')}
          aria-invalid={error === 'roleTooLong' || undefined}
          onChange={(event) => onDraft({ role: event.target.value })}
          onFocus={keepAboveKeyboard}
          className="h-11 w-full rounded-md border border-input bg-surface-0/60 px-3 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 aria-[invalid=true]:border-destructive sm:h-9 md:text-sm"
        />
      </div>

      <div className="grid gap-1">
        <label className="inline-flex min-h-11 cursor-pointer items-start gap-2.5 py-2 text-sm text-foreground sm:min-h-0 sm:py-0">
          <input
            type="checkbox"
            checked={draft.consent}
            onChange={(event) => onDraft({ consent: event.target.checked })}
            className="mt-0.5 size-4 shrink-0 accent-[var(--accent-primary)]"
          />
          <span>{t('reviews.composer.consent')}</span>
        </label>
        <p aria-live="polite" className="min-h-4 text-xs text-muted-foreground">
          {isPrivate ? t('reviews.composer.privateNote') : null}
        </p>
      </div>

      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button
            type="button"
            onClick={() => void post()}
            disabled={save.isPending}
            aria-busy={save.isPending || undefined}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-5 font-medium text-primary-foreground transition-colors duration-[var(--dur-fast)] hover:bg-[var(--accent-primary-hover)] disabled:cursor-wait disabled:opacity-80 sm:min-h-10"
          >
            {save.isPending ? t('reviews.composer.posting') : t('reviews.composer.post')}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-11 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:text-foreground sm:min-h-9"
          >
            {t('reviews.composer.cancel')}
          </button>
        </div>
        <p role="alert" className="min-h-5 text-sm text-destructive">
          {error ? errorText(error) : null}
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

/** The star row with the chosen rating's word ("Great"). */
export function RatingRow({
  rating,
  onRate,
  labelledBy,
  className,
  children,
}: {
  rating: number | null;
  onRate: (rating: number, via: 'pointer' | 'key' | 'arrow') => void;
  labelledBy?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const { t, dir } = useLocalization(['interface']);
  const labels = React.useMemo(
    () => [1, 2, 3, 4, 5].map((n) => t(`reviews.prompt.starLabels.${n}`)) as [string, string, string, string, string],
    [t],
  );
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1', className)}>
      {children}
      <StarRating
        value={rating}
        onChange={onRate}
        labels={labels}
        label={labelledBy ? undefined : t('reviews.composer.ratingLabel')}
        labelledBy={labelledBy}
        dir={dir}
        className="-ms-2.5 pointer-fine:-ms-2"
      />
      {rating ? (
        <span aria-hidden="true" className="text-sm font-medium text-premium">
          {t(`reviews.prompt.ratingWords.${rating}`)}
        </span>
      ) : null}
    </div>
  );
}

/** The posted line: one sentence, an Edit link, and a small amber check that settles in. */
export function PostedLine({
  isPrivate,
  editHref,
  editTarget,
  className,
}: {
  isPrivate: boolean;
  editHref?: string | null;
  editTarget?: '_blank';
  className?: string;
}) {
  const { t } = useLocalization(['interface']);
  return (
    <p role="status" className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-foreground', className)}>
      <span
        aria-hidden="true"
        className="inline-flex size-5 items-center justify-center rounded-full bg-premium text-premium-foreground transition-[transform,opacity] duration-[var(--dur-base)] ease-[var(--ease-instrument)] starting:scale-50 starting:opacity-0"
      >
        <Check className="size-3.5" strokeWidth={3} />
      </span>
      <strong className="font-semibold">{t('reviews.composer.postedState')}</strong>
      <span className="text-muted-foreground">{isPrivate ? t('reviews.composer.postedPrivate') : t('reviews.composer.posted')}</span>
      {editHref ? (
        <a
          href={editHref}
          target={editTarget}
          rel={editTarget ? 'noopener' : undefined}
          className="font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-foreground">
          {t('reviews.composer.edit')}
        </a>
      ) : null}
    </p>
  );
}
