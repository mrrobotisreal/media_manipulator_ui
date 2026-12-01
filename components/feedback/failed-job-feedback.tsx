'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { QueryClientContext } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';

import { useLocalization } from '@/i18n/useLocalization';
import { useToolAnalytics } from '@/lib/analytics';
import { trackFeedback } from '@/lib/feedback/analytics';
import { FeedbackApiError } from '@/lib/feedback/api';
import { useJobFeedback, useSaveJobFeedback } from '@/lib/feedback/queries';
import { FAILED_REASONS, feedbackToolSlug, toolFamily } from '@/lib/feedback/reasons';
import { detailPut, detailedProps, feedbackAllowed, FEEDBACK_BODY_MAX, givenProps, validateNote } from '@/lib/feedback/rules';
import { useReviewIdentity } from '@/lib/reviews/queries';
import { useReviewTool } from '@/lib/reviews/toolContext';
import { isIrreversibleActionHidden } from '@/lib/translator/mode';
import { cn } from '@/lib/utils';

import { FeedbackDetailForm } from './feedback-detail-form';

export interface FailedJobFeedbackProps {
  /** The failed job (the API attaches its error class from the job row, never the client). */
  jobId: string | null | undefined;
  /** A page slug or API tool id; defaults to the page's tool. */
  tool?: string | null;
  className?: string;
}

/**
 * "Tell us what happened ▸" under a failed job (design TOOL_FEEDBACK.md §3.2): a disclosure
 * that opens the failure reasons, a private note and Send, saved as `verdict:'failed'`. The
 * only feedback form that follows an error, and it stays inline and optional. Hidden where
 * feedback is not offered, when the API says it is off, and once answered on this job.
 */
export function FailedJobFeedback(props: FailedJobFeedbackProps) {
  const pathname = usePathname() ?? '/';
  const allowed = feedbackAllowed({ pathname, translator: isIrreversibleActionHidden() });
  const queryClient = React.useContext(QueryClientContext);
  if (!allowed || !queryClient || !props.jobId) return null;
  return <Disclosure {...props} jobId={props.jobId} />;
}

function Disclosure({ jobId, tool: toolProp, className }: FailedJobFeedbackProps & { jobId: string }) {
  const { t, language } = useLocalization(['interface']);
  // The editors (Aperture, Motion) mount no AuthProvider: the reviews' identity hook reads
  // Firebase there. Until it knows, nobody is treated as a guest (no email field flash).
  const identity = useReviewIdentity();
  const guest = identity.ready && !identity.uid;
  const pageTool = useReviewTool().tool;
  const { toolSlug: analyticsSlug } = useToolAnalytics();
  const query = useJobFeedback(jobId);
  const save = useSaveJobFeedback();
  const panelId = React.useId();

  const [open, setOpen] = React.useState(false);
  const [reasons, setReasons] = React.useState<string[]>([]);
  const [text, setText] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [invalid, setInvalid] = React.useState<'text' | 'email' | null>(null);
  const [sent, setSent] = React.useState(false);
  const [gone, setGone] = React.useState(false);

  const state = query.data;
  if (gone || state?.status !== 'ok') return null;
  const answered = state.feedback?.verdict === 'failed';
  const tool = toolProp ?? pageTool ?? analyticsSlug ?? state.feedback?.tool ?? null;

  if (sent || (answered && !open)) {
    return (
      <p role="status" data-testid="failed-feedback-sent" className={cn('text-sm text-data', className)}>
        {t('feedback.line.sent')}
      </p>
    );
  }

  const send = () => {
    const problem = validateNote({ text, email }, guest);
    setInvalid(problem === 'tooLong' ? 'text' : problem === 'email' ? 'email' : null);
    if (problem) {
      setError(problem === 'tooLong' ? t('feedback.line.tooLong', { max: FEEDBACK_BODY_MAX }) : t('feedback.line.emailInvalid'));
      return;
    }
    setError(null);
    const body = detailPut({ verdict: 'failed', reasons, text, email }, { surface: 'failed', locale: language.code, guest });
    save.mutate(
      { jobId, body },
      {
        onSuccess: (saved) => {
          const slug = feedbackToolSlug(tool ?? saved.tool);
          trackFeedback('result_feedback_given', givenProps('failed', 'failed', toolFamily(tool ?? saved.tool), null), slug);
          if (reasons.length > 0 || text.trim() !== '') {
            trackFeedback('result_feedback_detailed', detailedProps('failed', 'failed', reasons.length, text));
          }
          setSent(true);
        },
        onError: (err) => {
          if (err instanceof FeedbackApiError && (err.code === 'off' || err.status === 404 || err.code === 'verdict_mismatch')) {
            setGone(true);
            return;
          }
          setError(t('feedback.line.saveFailed'));
        },
      },
    );
  };

  return (
    <div data-testid="failed-feedback" data-open={open} data-section="tool-failed-feedback" className={cn('grid gap-2', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        data-track="feedback.failed:toggle"
        data-track-value={open ? 'closed' : 'open'}
        className="inline-flex min-h-11 w-fit items-center gap-1 rounded-md text-sm font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-foreground pointer-fine:min-h-8"
      >
        {t('feedback.failed.tellUs')}
        <ChevronRight
          aria-hidden="true"
          className={cn('size-4 transition-transform duration-[var(--dur-fast)] rtl:-scale-x-100', open && 'rotate-90 rtl:rotate-90')}
        />
      </button>
      <div id={panelId} hidden={!open}>
        {open ? (
          <div className="rounded-lg border border-edge bg-surface-1 p-3 sm:p-4">
            <FeedbackDetailForm
              reasons={[...FAILED_REASONS]}
              selected={reasons}
              onToggleReason={(key) => setReasons((rs) => (rs.includes(key) ? rs.filter((r) => r !== key) : [...rs, key]))}
              reasonsLabel={t('feedback.failed.whatHappened')}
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
              sending={save.isPending}
              error={error}
              invalid={invalid}
              onSend={send}
              autoFocus
              track="feedback.failed"
              sendVia="result_feedback_given"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default FailedJobFeedback;
