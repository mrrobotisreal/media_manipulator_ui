'use client';

import * as React from 'react';
import { toast } from 'sonner';

import type { AccountCopy } from '@/components/account/account-copy';
import { ConfirmDialog } from '@/components/account/confirm-dialog';
import { Panel } from '@/components/darkroom/panel';
import { PanelLoading } from '@/components/darkroom/panel-loading';
import { Button } from '@/components/ui/button';
import { useLocalization } from '@/i18n/useLocalization';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';
import { EVENTS } from '@/lib/analytics';
import { trackReview } from '@/lib/reviews/analytics';
import type { Review } from '@/lib/reviews/api';
import { useDeleteReview, useMyReview, useReviewIdentity } from '@/lib/reviews/queries';
import { asRating, clearDraft, deepLinkState, statusKey } from '@/lib/reviews/rules';
import { cn } from '@/lib/utils';

import { ReviewCard } from './review-card';
import { PostedLine, RatingRow, ReviewComposer, useReviewDraft } from './review-composer';

/** A site-wide review's proof line ("Used Media Manipulator"); the brand is not translated. Kept local: `lib/seo` would pull the tool registry into this client chunk. */
const SITE_WIDE_TOOL_NAME = 'Media Manipulator';

export interface AccountReviewPanelProps {
  copy: AccountCopy['review'];
  /** Tool page slug -> localized name, read on the server (the registry stays out of the bundle). */
  toolNames?: Record<string, string>;
  /** `/account?tab=profile&review=1`: open the composer directly (design REVIEWS.md §4.4.2). */
  deepLink?: boolean;
  /** Drops `review=1` from the address bar once the link has done its job. */
  onDeepLinkDone?: () => void;
}

/**
 * Account -> Profile: "Your review" (design §4.4). Passive, so it never counts toward the
 * ask's cap: an invitation without a review; with one, the card as it would render, its
 * status (§4.3), Edit and Delete. Hidden entirely when the review routes answer 404.
 */
export function AccountReviewPanel({ copy, toolNames = {}, deepLink = false, onDeepLinkDone }: AccountReviewPanelProps) {
  const identity = useReviewIdentity();
  const me = useMyReview(identity);
  const state = deepLinkState({
    authLoading: !identity.ready,
    signedIn: !!identity.uid,
    verified: identity.verified,
    me: me.data,
    meLoading: me.isLoading,
    meError: me.isError,
  });

  if (state === 'loading') {
    return deepLink ? (
      <Panel title={copy.title} titleAs="h2">
        <PanelLoading variant="inline" label={copy.loading} />
      </Panel>
    ) : null;
  }
  // Signed out the Profile tab is not rendered; the dashboard shows AccountReviewSignIn.
  if (state === 'signin' || state === 'hidden') return null;
  if (state === 'verify') {
    return deepLink ? (
      <Panel title={copy.title} titleAs="h2">
        <p className="text-sm leading-relaxed text-muted-foreground">{copy.link.verifyBody}</p>
      </Panel>
    ) : null;
  }
  return (
    <ReviewPanelBody
      copy={copy}
      toolNames={toolNames}
      review={me.data?.review ?? null}
      needsJob={state === 'needsJob'}
      deepLink={deepLink}
      onDeepLinkDone={onDeepLinkDone}
      name={identity.name}
    />
  );
}

function ReviewPanelBody({
  copy,
  toolNames,
  review,
  needsJob,
  deepLink,
  onDeepLinkDone,
  name,
}: {
  copy: AccountCopy['review'];
  toolNames: Record<string, string>;
  review: Review | null;
  needsJob: boolean;
  deepLink: boolean;
  onDeepLinkDone?: () => void;
  name: string | null;
}) {
  const { t, language } = useLocalization(['interface']);
  const localized = useLocalizedHref();
  const remove = useDeleteReview();
  const [composing, setComposing] = React.useState(() => deepLink && !needsJob);
  const [posted, setPosted] = React.useState<{ isPrivate: boolean } | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleteNote, setDeleteNote] = React.useState('');
  const surface = deepLink ? 'link' : 'account';
  const toolName = review?.tool ? (toolNames[review.tool] ?? null) : null;

  const finishLink = () => {
    if (deepLink) onDeepLinkDone?.();
  };

  const onDelete = async () => {
    setDeleteNote('');
    try {
      await remove.mutateAsync();
      trackReview(EVENTS.REVIEW_DELETED, {});
      clearDraft();
      setDeleteOpen(false);
      setPosted(null);
      toast.success(copy.deleted);
    } catch {
      setDeleteNote(copy.deleteFailed);
    }
  };

  const status = review ? statusKey(review) : null;

  return (
    <Panel title={copy.title} titleAs="h2">
      {composing ? (
        <AccountComposer
          key={review?.id ?? 'new'}
          surface={surface}
          review={review}
          name={name}
          tool={{ tool: review?.tool ?? null, name: toolName }}
          onPosted={(isPrivate) => {
            setPosted({ isPrivate });
            setComposing(false);
            finishLink();
          }}
          onCancel={() => {
            setComposing(false);
            finishLink();
          }}
        />
      ) : review ? (
        <div className="grid gap-4">
          {posted ? <PostedLine isPrivate={posted.isPrivate} /> : null}
          {/* The public card itself (MM153), so the author sees exactly what the marquee shows. */}
          <ReviewCard
            review={{ ...review, body: review.body ?? '', tier: review.tier_at_submit }}
            toolName={toolName ?? SITE_WIDE_TOOL_NAME}
            pageLocale={language.code}
            labels={{
              stars: t('reviews.card.stars'),
              anonymous: t('reviews.card.anonymous'),
              used: t('reviews.card.used'),
              language: t('reviews.card.language'),
              plan: { premium: copy.card.premium, pro: copy.card.pro },
              emptyBody: copy.card.starsOnly,
            }}
          />
          <p
            data-status={status}
            className={cn('text-sm', status === 'rejected' ? 'text-destructive' : status === 'private' ? 'text-muted-foreground' : 'text-foreground')}
          >
            {status === 'rejected'
              ? t('reviews.status.rejected', { reason: t(`reviews.status.reasons.${review.reject_reason ?? 'other'}`) })
              : t(`reviews.status.${status}`)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11 sm:min-h-9" onClick={() => { setPosted(null); setComposing(true); }}>
              {status === 'rejected' ? t('reviews.status.resubmit') : copy.edit}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 sm:min-h-9"
              onClick={() => {
                setDeleteNote('');
                setDeleteOpen(true);
              }}
            >
              {copy.delete}
            </Button>
          </div>
        </div>
      ) : needsJob ? (
        <div className="grid gap-3">
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{copy.link.needsJobBody}</p>
          <div>
            <Button asChild variant="outline" className="min-h-11 sm:min-h-9">
              <a href={localized('/tools')}>{copy.link.browseTools}</a>
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-3">
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{copy.inviteBody}</p>
          <div>
            <Button type="button" className="min-h-11 sm:min-h-9" onClick={() => setComposing(true)}>
              {copy.write}
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={copy.deleteTitle}
        description={copy.deleteBody}
        confirmLabel={copy.deleteConfirm}
        cancelLabel={copy.cancel}
        busy={remove.isPending}
        onConfirm={() => void onDelete()}
      >
        {deleteNote ? (
          <p role="alert" className="text-sm text-destructive">
            {deleteNote}
          </p>
        ) : null}
      </ConfirmDialog>
    </Panel>
  );
}

function AccountComposer({
  surface,
  review,
  name,
  tool,
  onPosted,
  onCancel,
}: {
  surface: 'account' | 'link';
  review: Review | null;
  name: string | null;
  tool: { tool: string | null; name: string | null };
  onPosted: (isPrivate: boolean) => void;
  onCancel: () => void;
}) {
  const [draft, updateDraft] = useReviewDraft(review, name);
  const starPicked = React.useRef(false);
  const ratingId = React.useId();
  const { t } = useLocalization(['interface']);

  const rate = (rating: number) => {
    updateDraft({ rating });
    if (!starPicked.current) {
      starPicked.current = true;
      trackReview(EVENTS.REVIEW_STAR_SELECTED, { surface, rating: asRating(rating) });
    }
  };

  // The passive entries never touch the ladder and never save on cancel: closing them keeps
  // the review as it was. The analytics still hear an abandoned composer (design §7).
  const cancel = () => {
    if (starPicked.current && draft.rating) trackReview(EVENTS.REVIEW_ABANDONED, { surface, rating: asRating(draft.rating) });
    onCancel();
  };

  return (
    <div className="grid gap-4">
      <RatingRow rating={draft.rating} onRate={rate} labelledBy={ratingId}>
        <span id={ratingId} className="text-sm font-medium text-foreground">
          {t('reviews.composer.ratingLabel')}
        </span>
      </RatingRow>
      {draft.rating ? (
        <ReviewComposer
          draft={draft}
          onDraft={updateDraft}
          surface={surface}
          tool={tool}
          existing={review}
          name={name}
          autoFocus={!review}
          onPosted={(_, isPrivate) => onPosted(isPrivate)}
          onCancel={cancel}
        />
      ) : (
        <div>
          <button type="button" onClick={cancel} className="min-h-11 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:text-foreground sm:min-h-9">
            {t('reviews.composer.cancel')}
          </button>
        </div>
      )}
    </div>
  );
}

/** The signed-out state of the deep link: an honest line and Sign in (design §4.4.2). */
export function AccountReviewSignIn({ copy, onSignIn }: { copy: AccountCopy['review']; onSignIn: () => void }) {
  return (
    <Panel className="max-w-xl">
      <h2 className="text-lg font-semibold text-foreground">{copy.link.signInTitle}</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{copy.link.signInBody}</p>
      <Button className="mt-4 min-h-11 sm:min-h-9" onClick={onSignIn}>
        {copy.link.signIn}
      </Button>
    </Panel>
  );
}

export default AccountReviewPanel;
