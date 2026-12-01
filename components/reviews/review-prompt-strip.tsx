'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { Ellipsis } from 'lucide-react';
import { QueryClientContext } from '@tanstack/react-query';

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useLocalization } from '@/i18n/useLocalization';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';
import { EVENTS, getTier } from '@/lib/analytics';
import type { ResultSurface } from '@/lib/analytics/events';
import { claimPostResultSlot, spendPostResultSlot } from '@/lib/prompts/postResultSlot';
import { trackReview } from '@/lib/reviews/analytics';
import type { AutoReviewSurface, Review } from '@/lib/reviews/api';
import { reviewPageViewBlocked, useReviewPageGuard } from '@/lib/reviews/pageGuard';
import { useMyReview, usePromptEvent, useReviewIdentity, useSaveReview } from '@/lib/reviews/queries';
import {
  REVIEW_LINK_HREF,
  asRating,
  buildReviewPut,
  currentPromptNumber,
  isPromptEligible,
  nextPromptNumber,
  reviewTierProp,
  stripAllowed,
} from '@/lib/reviews/rules';
import { useReviewTool, type ReviewTool } from '@/lib/reviews/toolContext';
import { isIrreversibleActionHidden } from '@/lib/translator/mode';
import { cn } from '@/lib/utils';

import { PostedLine, RatingRow, ReviewComposer, useReviewDraft } from './review-composer';

export interface ReviewPromptStripProps {
  /** Which automatic surface asks (design REVIEWS.md §3.2). */
  surface: AutoReviewSurface;
  /** The moment happened: a download was handed to the browser, or a share link was copied. */
  trigger: boolean;
  /** The job the result came from (sent with the prompt events and the review). */
  jobId?: string | null;
  /** The tool chip; defaults to the page's ReviewToolContext. */
  tool?: ReviewTool;
  /** ResultPanel's own flags: a read-only or re-opened result never asks. */
  readOnly?: boolean;
  resultSurface?: ResultSurface;
  /** Open "Edit" in a new tab (the editors, so the project stays open). */
  editInNewTab?: boolean;
  /**
   * MM166: told when the strip opens on screen (true) for this result, so the host hides the
   * tool feedback line it replaces (design TOOL_FEEDBACK.md §2.2). Never called with false:
   * once the strip has shown, the line stays away for that result.
   */
  onShown?: () => void;
  className?: string;
}

type Phase = 'idle' | 'ask' | 'compose' | 'posted' | 'closed';

/**
 * The post-result review ask (design REVIEWS.md §4.1-§4.2): a quiet strip that slides open
 * under the result's actions after a download, asks for stars, and expands in place into the
 * composer when one is chosen. The server decides who is asked (`prompt.eligible`); this
 * decides where (never on read-only, history, embed, /dr, /lab or translator pages), when
 * (after the moment, never after an error or a quota dialog on the page view) and how often
 * (one post-result slot per session, shared with the upgrade nudge).
 */
export function ReviewPromptStrip(props: ReviewPromptStripProps) {
  const pathname = usePathname() ?? '/';
  const allowed = stripAllowed({
    pathname,
    readOnly: props.readOnly,
    resultSurface: props.resultSurface,
    translator: isIrreversibleActionHidden(),
  });
  // A host without react-query (a unit test, a stray mount) gets no strip rather than a crash.
  const queryClient = React.useContext(QueryClientContext);
  if (!allowed || !queryClient) return null;
  return <EligibleStrip {...props} />;
}

function EligibleStrip({ surface, trigger, jobId, tool: toolProp, editInNewTab, onShown, className }: ReviewPromptStripProps) {
  useReviewPageGuard();
  const identity = useReviewIdentity();
  const me = useMyReview(identity);
  const eligible = isPromptEligible(me.data);

  // Reserve the session's post-result slot as soon as the server says ask, so the upgrade
  // nudge stays silent this session (design §3.4: the review wins).
  React.useEffect(() => {
    if (eligible) claimPostResultSlot('review');
  }, [eligible]);

  // Once asked, the strip stays mounted through its answer (the posted line); an account that
  // was never eligible on this result gets nothing at all.
  const [asked, setAsked] = React.useState(false);
  if (eligible && !asked) setAsked(true);
  if (!eligible && !asked) return null;
  return <Strip surface={surface} trigger={trigger} jobId={jobId} toolProp={toolProp} editInNewTab={editInNewTab} onShown={onShown} className={className} eligible={eligible} identity={identity} />;
}

function Strip({
  surface,
  trigger,
  jobId,
  toolProp,
  editInNewTab,
  onShown,
  className,
  eligible,
  identity,
}: {
  surface: AutoReviewSurface;
  trigger: boolean;
  jobId?: string | null;
  toolProp?: ReviewTool;
  editInNewTab?: boolean;
  onShown?: () => void;
  className?: string;
  eligible: boolean;
  identity: ReturnType<typeof useReviewIdentity>;
}) {
  const { t, language } = useLocalization(['interface']);
  const localized = useLocalizedHref();
  const contextTool = useReviewTool();
  const tool = toolProp ?? contextTool;
  const promptEvent = usePromptEvent();
  const save = useSaveReview();
  const questionId = React.useId();

  const [phase, setPhase] = React.useState<Phase>('idle');
  const [draft, updateDraft] = useReviewDraft(null, identity.name, { freshRating: true });
  const [focusComposer, setFocusComposer] = React.useState(false);
  const [posted, setPosted] = React.useState<{ review: Review; isPrivate: boolean } | null>(null);
  const [announcement, setAnnouncement] = React.useState('');
  const starPicked = React.useRef(false);
  const opened = React.useRef(false);
  const uid = identity.uid ?? '';

  // Open on the moment, once, when the page view is clean and the session slot is ours.
  React.useEffect(() => {
    if (!trigger || !eligible || phase !== 'idle' || opened.current) return;
    opened.current = true;
    if (reviewPageViewBlocked() || !spendPostResultSlot('review')) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- latches the decision for this result
      setPhase('closed');
      return;
    }
    setPhase('ask');
    setAnnouncement(t('reviews.prompt.announce'));
    promptEvent.mutate({ action: 'shown', surface, job_id: jobId ?? undefined });
    trackReview(EVENTS.REVIEW_PROMPT_SHOWN, {
      surface,
      prompt_number: nextPromptNumber(uid),
      tier: reviewTierProp(identity.tier ?? getTier()),
    });
  }, [trigger, eligible, phase, surface, jobId, uid, identity.tier, promptEvent, t]);

  // Closing the composer after a star without posting: the star is kept as a private,
  // rating-only answer (design §3.3), the ladder hears `abandoned`.
  const abandon = React.useCallback(
    (keepalive: boolean) => {
      const rating = draft.rating;
      if (!rating) return;
      trackReview(EVENTS.REVIEW_ABANDONED, { surface, rating: asRating(rating) });
      promptEvent.mutate({ action: 'abandoned', surface, job_id: jobId ?? undefined, keepalive });
      const body = buildReviewPut(
        { ...draft, text: '', role: '', consent: false },
        { surface, locale: language.code, tool: tool.tool, jobId },
      );
      save.mutate({ body, keepalive });
    },
    [draft, jobId, language.code, promptEvent, save, surface, tool.tool],
  );

  // MM166: the strip replaces the tool feedback line on its result.
  const shown = phase === 'ask' || phase === 'compose' || phase === 'posted';
  React.useEffect(() => {
    if (shown) onShown?.();
  }, [shown, onShown]);

  // A page left mid-composer counts as closing it.
  const abandonRef = React.useRef<(() => void) | null>(null);
  React.useEffect(() => {
    abandonRef.current = phase === 'compose' ? () => abandon(true) : null;
  }, [phase, abandon]);
  React.useEffect(() => {
    const onHide = () => {
      abandonRef.current?.();
      abandonRef.current = null;
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      onHide();
    };
  }, []);

  const rate = (rating: number, via: 'pointer' | 'key' | 'arrow') => {
    updateDraft({ rating });
    if (!starPicked.current) {
      starPicked.current = true;
      trackReview(EVENTS.REVIEW_STAR_SELECTED, { surface, rating: asRating(rating) });
    }
    if (phase === 'ask') {
      setFocusComposer(via !== 'arrow');
      setPhase('compose');
    }
  };

  const dismiss = (action: 'not_now' | 'never') => {
    trackReview(EVENTS.REVIEW_PROMPT_DISMISSED, { surface, action, prompt_number: currentPromptNumber(uid) });
    promptEvent.mutate({ action, surface, job_id: jobId ?? undefined });
    setPhase('closed');
  };

  const cancel = () => {
    abandonRef.current = null;
    abandon(false);
    setPhase('closed');
  };

  if (phase === 'idle' || (phase === 'closed' && !posted)) {
    return (
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    );
  }

  const open = phase === 'ask' || phase === 'compose' || phase === 'posted';
  const editHref = localized(REVIEW_LINK_HREF);

  return (
    <div
      data-testid="review-strip"
      data-phase={phase}
      className={cn(
        'grid transition-[grid-template-rows,opacity] duration-[220ms] ease-[var(--ease-instrument)] starting:grid-rows-[0fr] starting:opacity-0',
        open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        className,
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <section aria-labelledby={questionId} className="border-t border-edge pt-4">
          <p role="status" aria-live="polite" className="sr-only">
            {announcement}
          </p>
          {phase === 'posted' && posted ? (
            <PostedLine
              isPrivate={posted.isPrivate}
              editHref={editHref}
              editTarget={editInNewTab ? '_blank' : undefined}
            />
          ) : (
            <>
              <div className="flex flex-col gap-1 min-[481px]:flex-row min-[481px]:flex-wrap min-[481px]:items-center min-[481px]:justify-between min-[481px]:gap-x-4">
                <p id={questionId} className="text-sm font-medium text-foreground">
                  {t('reviews.prompt.question')}
                </p>
                <div className="flex flex-wrap items-center min-[481px]:gap-x-2">
                  <RatingRow rating={draft.rating} onRate={rate} labelledBy={questionId} />
                  {phase === 'ask' ? (
                    <div className="ms-auto flex items-center">
                      <button
                        type="button"
                        onClick={() => dismiss('not_now')}
                        className="min-h-11 rounded-md px-1.5 text-sm text-muted-foreground min-[481px]:px-2 transition-colors duration-[var(--dur-fast)] hover:text-foreground pointer-fine:min-h-9"
                      >
                        {t('reviews.prompt.notNow')}
                      </button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label={t('reviews.prompt.more')}
                            className="inline-flex size-11 items-center justify-center rounded-md text-muted-foreground transition-colors duration-[var(--dur-fast)] hover:bg-surface-2 hover:text-foreground pointer-fine:size-9"
                          >
                            <Ellipsis aria-hidden="true" className="size-4" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => dismiss('never')}>{t('reviews.prompt.neverAsk')}</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  ) : null}
                </div>
              </div>
              <div
                className={cn(
                  'grid transition-[grid-template-rows,opacity] duration-[220ms] ease-[var(--ease-instrument)]',
                  phase === 'compose' ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
                )}
                inert={phase !== 'compose'}
              >
                <div className="min-h-0 overflow-hidden">
                  {phase === 'compose' ? (
                    <div className="pt-3">
                      <ReviewComposer
                        draft={draft}
                        onDraft={updateDraft}
                        surface={surface}
                        tool={tool}
                        jobId={jobId}
                        existing={null}
                        name={identity.name}
                        autoFocus={focusComposer}
                        onPosted={(review, isPrivate) => {
                          abandonRef.current = null;
                          setPosted({ review, isPrivate });
                          setPhase('posted');
                        }}
                        onCancel={cancel}
                      />
                    </div>
                  ) : null}
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export default ReviewPromptStrip;
