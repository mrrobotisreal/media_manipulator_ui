'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { QueryClientContext } from '@tanstack/react-query';
import { ThumbsDown, ThumbsUp } from 'lucide-react';

import { useLocalization } from '@/i18n/useLocalization';
import { useToolAnalytics } from '@/lib/analytics';
import type { ResultSurface } from '@/lib/analytics/events';
import { trackFeedback } from '@/lib/feedback/analytics';
import { FeedbackApiError, type Feedback, type FeedbackResultSurface, type FeedbackVerdict } from '@/lib/feedback/api';
import { useJobFeedback, useSaveJobFeedback } from '@/lib/feedback/queries';
import { feedbackToolSlug, reasonsFor, toolFamily } from '@/lib/feedback/reasons';
import { detailPut, detailedProps, feedbackAllowed, FEEDBACK_BODY_MAX, givenProps, validateNote, votePut } from '@/lib/feedback/rules';
import { useReviewIdentity } from '@/lib/reviews/queries';
import { useReviewTool } from '@/lib/reviews/toolContext';
import { isIrreversibleActionHidden } from '@/lib/translator/mode';
import { cn } from '@/lib/utils';

import { FeedbackDetailForm } from './feedback-detail-form';

export interface ResultFeedbackLineProps {
  jobId: string;
  /** The API surface: `result` on tool pages, the editors' own export surfaces. */
  surface?: Exclude<FeedbackResultSurface, 'failed'>;
  /** A page slug or API tool id; defaults to the page's tool (ReviewToolContext / analytics). */
  tool?: string | null;
  /** ResultPanel's flags: a read-only or re-opened result never asks. */
  readOnly?: boolean;
  resultSurface?: ResultSurface;
  /** The review strip is showing for this result: it replaces this line (design §2.2). */
  replaced?: boolean;
  className?: string;
}

/**
 * "How did this turn out? 👍 👎" under a fresh result (design TOOL_FEEDBACK.md §3.1,
 * ADR-0023). Inline and quiet: never a modal or a toast, never a post-result prompt. 👍 or 👎
 * saves at once (optimistic); 👎 opens reason chips + a private note; 👍 offers "Add a note".
 * The vote can change while the result is open, and a reopened result shows the saved vote.
 * Renders nothing where feedback is not offered, or when the API says it is off.
 */
export function ResultFeedbackLine(props: ResultFeedbackLineProps) {
  const pathname = usePathname() ?? '/';
  const allowed = feedbackAllowed({
    pathname,
    readOnly: props.readOnly,
    resultSurface: props.resultSurface,
    translator: isIrreversibleActionHidden(),
  });
  // A host without react-query (a unit test, a stray mount) gets no line rather than a crash.
  const queryClient = React.useContext(QueryClientContext);
  if (!allowed || !queryClient || !props.jobId) return null;
  return <Line {...props} />;
}

type Phase = 'idle' | 'detail' | 'sent';

function Line({ jobId, surface = 'result', tool: toolProp, replaced, className }: ResultFeedbackLineProps) {
  const { t, language } = useLocalization(['interface']);
  // The editors (Aperture, Motion) mount no AuthProvider: the reviews' identity hook reads
  // Firebase there. Until it knows, nobody is treated as a guest (no email field flash).
  const identity = useReviewIdentity();
  const guest = identity.ready && !identity.uid;
  const pageTool = useReviewTool().tool;
  const { toolSlug: analyticsSlug } = useToolAnalytics();
  const query = useJobFeedback(jobId);
  const save = useSaveJobFeedback();
  const questionId = React.useId();

  const [phase, setPhase] = React.useState<Phase>('idle');
  const [focusDetail, setFocusDetail] = React.useState(false);
  const [reasons, setReasons] = React.useState<string[]>([]);
  const [text, setText] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [invalid, setInvalid] = React.useState<'text' | 'email' | null>(null);
  const [gone, setGone] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [announcement, setAnnouncement] = React.useState('');

  const state = query.data;
  const record: Feedback | null = state?.status === 'ok' ? state.feedback : null;
  const verdict = (record?.verdict ?? null) as FeedbackVerdict | null;
  const slugFor = (saved: Feedback | null) => feedbackToolSlug(toolProp ?? pageTool ?? analyticsSlug ?? saved?.tool ?? null);
  const family = toolFamily(toolProp ?? pageTool ?? analyticsSlug ?? record?.tool ?? null, surface);

  if (gone || replaced || state?.status !== 'ok' || verdict === 'failed') return null;

  const failSave = (err: unknown) => {
    if (err instanceof FeedbackApiError && (err.code === 'off' || err.status === 404 || err.code === 'verdict_mismatch')) {
      setGone(true);
      return;
    }
    setError(t('feedback.line.saveFailed'));
  };

  const vote = (next: 'up' | 'down') => {
    setError(null);
    if (verdict === next) {
      // Tapping the chosen 👎 again reopens its details; the chosen 👍 offers its note.
      if (next === 'down' && phase !== 'detail') {
        setFocusDetail(true);
        setPhase('detail');
      }
      return;
    }
    const previous = verdict;
    // The server resets reasons on a verdict change; so does the open form.
    setReasons([]);
    setPhase(next === 'down' ? 'detail' : 'idle');
    setFocusDetail(next === 'down');
    setAnnouncement(next === 'up' ? t('feedback.line.thanksUp') : '');
    save.mutate(
      { jobId, body: votePut(next, surface, language.code) },
      {
        onSuccess: (saved) => trackFeedback('result_feedback_given', givenProps(surface, next, family, previous), slugFor(saved)),
        onError: (err) => {
          failSave(err);
          setPhase('idle');
        },
      },
    );
  };

  const toggleReason = (key: string) =>
    setReasons((rs) => (rs.includes(key) ? rs.filter((r) => r !== key) : [...rs, key]));

  const send = () => {
    if (!verdict) return;
    const problem = validateNote({ text, email }, guest);
    setInvalid(problem === 'tooLong' ? 'text' : problem === 'email' ? 'email' : null);
    if (problem) {
      setError(problem === 'tooLong' ? t('feedback.line.tooLong', { max: FEEDBACK_BODY_MAX }) : t('feedback.line.emailInvalid'));
      return;
    }
    const picked = verdict === 'down' ? reasons : [];
    if (picked.length === 0 && text.trim() === '' && email.trim() === '') {
      // Nothing to add: the same as Skip.
      setPhase('idle');
      return;
    }
    setError(null);
    setSending(true);
    const body = detailPut({ verdict, reasons: picked, text, email }, { surface, locale: language.code, guest });
    save.mutate(
      { jobId, body },
      {
        onSettled: () => setSending(false),
        onSuccess: () => {
          trackFeedback('result_feedback_detailed', detailedProps(surface, verdict, picked.length, text));
          setPhase('sent');
          setAnnouncement(t('feedback.line.sent'));
        },
        onError: failSave,
      },
    );
  };

  const thumb = (which: 'up' | 'down') => {
    const pressed = verdict === which;
    const Icon = which === 'up' ? ThumbsUp : ThumbsDown;
    return (
      <button
        type="button"
        aria-pressed={pressed}
        aria-label={which === 'up' ? t('feedback.line.good') : t('feedback.line.bad')}
        onClick={() => vote(which)}
        data-track={`feedback.result:${which}`}
        data-track-via="result_feedback_given"
        data-testid={`feedback-${which}`}
        className={cn(
          'inline-flex size-11 items-center justify-center rounded-md transition-colors duration-[var(--dur-fast)] ease-[var(--ease-instrument)] pointer-fine:size-9',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
          pressed ? 'bg-data/12 text-data' : 'text-muted-foreground hover:bg-surface-2 hover:text-foreground',
        )}
      >
        <Icon aria-hidden="true" className="size-[18px]" fill={pressed ? 'currentColor' : 'none'} fillOpacity={pressed ? 0.18 : 0} />
      </button>
    );
  };

  return (
    <section
      aria-labelledby={questionId}
      data-testid="feedback-line"
      data-verdict={verdict ?? 'none'}
      data-phase={phase}
      data-section="tool-result-feedback"
      className={cn('border-t border-edge pt-3', className)}
    >
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p id={questionId} className="text-sm text-muted-foreground">
          {t('feedback.line.question')}
        </p>
        <div className="flex items-center gap-1" role="group" aria-labelledby={questionId}>
          {thumb('up')}
          {thumb('down')}
        </div>
        {verdict === 'up' && phase === 'idle' ? (
          <p className="flex flex-wrap items-center gap-x-2 text-sm">
            <span className="text-data">{t('feedback.line.thanksUp')}</span>
            <button
              type="button"
              onClick={() => {
                setFocusDetail(true);
                setPhase('detail');
              }}
              data-track="feedback.result:add-note"
              className="min-h-11 font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-foreground pointer-fine:min-h-0"
            >
              {t('feedback.line.addNote')}
            </button>
          </p>
        ) : null}
        {phase === 'sent' ? <p className="text-sm text-data">{t('feedback.line.sent')}</p> : null}
      </div>
      {error && phase !== 'detail' ? (
        <p role="alert" className="mt-1 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-[220ms] ease-[var(--ease-instrument)] motion-reduce:transition-none',
          phase === 'detail' ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        )}
        inert={phase !== 'detail'}
      >
        <div className="min-h-0 overflow-hidden">
          {phase === 'detail' && verdict ? (
            <div className="pt-3">
              <FeedbackDetailForm
                reasons={reasonsFor(verdict, family)}
                selected={reasons}
                onToggleReason={toggleReason}
                reasonsLabel={t('feedback.line.whatWrong')}
                text={text}
                onText={(v) => {
                  setText(v);
                  if (invalid === 'text') setInvalid(null);
                }}
                email={email}
                onEmail={(v) => {
                  setEmail(v);
                  if (invalid === 'email') setInvalid(null);
                }}
                guest={guest}
                sending={sending}
                error={error}
                invalid={invalid}
                onSend={send}
                onSkip={() => {
                  setError(null);
                  setPhase('idle');
                }}
                autoFocus={focusDetail}
                track="feedback.result"
                sendVia="result_feedback_detailed"
              />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

export default ResultFeedbackLine;
