/**
 * The terminal half of the generic job funnel: `job_completed` / `job_failed`, plus the
 * activation marker, exactly ONCE per job id per page load.
 *
 * WHY A MODULE SET AND NOT A COMPONENT REF. The pollers (useGetJobStatus,
 * useTranscodeJobStatus) used to key the terminal events on a component-local "previous
 * status" ref, which broke two ways:
 *
 *   1. A remount re-read React Query's cached terminal snapshot as a fresh transition and
 *      emitted job_completed (and its toast) again — e.g. a tool shell that unmounts while
 *      auth resolves and mounts again over the same job.
 *   2. The ref was not keyed by job, so a second job whose first poll already read
 *      `completed` after an earlier completed job looked like "no change" and emitted
 *      nothing at all.
 *
 * Keying a module-level set on the API's job id fixes both, and lets every poller (and
 * every surface showing the same job) share one rule — the pattern result_viewed,
 * summary_generated and voice_generated already use.
 *
 * Content Studio exports report their own terminal events (export-dialog.tsx) and do not
 * pass through here.
 */

import { activationEvents } from './activationEvents';
import { analytics } from './client';
import { EVENTS, normalizeMediaKind, type JobCompletedProps, type TrackOptions } from './events';
import { takeJobTiming } from './jobTimings';
import { takeJobStems } from './jobStems';
import { takeJobScale } from './jobScale';

/** The fields of a polled job snapshot this module reads (both pollers' shapes satisfy it). */
export interface JobTerminalSnapshot {
  id: string;
  status: string;
  resultSizeBytes?: number;
  resultFileName?: string;
  queueWaitMs?: number;
  currentStage?: string;
}

export type JobTerminalOutcome = 'completed' | 'failed';

/** Jobs whose terminal state was already reported this page load. */
const reported = new Set<string>();

/** For tests. */
export function resetJobTerminalForTests(): void {
  reported.clear();
}

/**
 * Extension of a result filename, lowercased, without the dot.
 *
 * THE EXTENSION IS THE ONLY PART THAT MAY BE EMITTED. `resultFileName` is derived from the
 * visitor's own filename, so "mp4" is a format and "wedding video final.mp4" is PII.
 * Anything that does not look like a plain short extension is dropped rather than guessed.
 */
export function resultFormatOf(fileName: string | undefined): string | undefined {
  const ext = (fileName || '').split('.').pop()?.toLowerCase() ?? '';
  return /^[a-z0-9]{1,12}$/.test(ext) && ext !== (fileName || '').toLowerCase() ? ext : undefined;
}

/** A pipeline stage key is a short identifier; anything else is reported as `processing`. */
const stageOf = (stage: string | undefined): string =>
  stage && /^[a-z0-9_-]{1,32}$/i.test(stage) ? stage.toLowerCase() : 'processing';

/**
 * Report a job's terminal state the first time it is seen. Returns the outcome when THIS
 * call reported it (so the caller can tie its toast / refund to the same once-per-job rule),
 * or null when the job is not terminal or was already reported. Never throws.
 *
 * The outcome decision (terminal? first time?) is made OUTSIDE the analytics try/catch and
 * returned regardless of whether tracking works, so a broken or blocked analytics client can
 * never swallow the caller's toast or quota refund.
 *
 * `job_failed.reason` is the fixed `processing_failed`, never the API's `error` text, which
 * can echo the visitor's file name (the mobile app's MA12 rule); `stage` says where instead.
 */
export function reportJobTerminal(job: JobTerminalSnapshot, options?: TrackOptions): JobTerminalOutcome | null {
  if (!job?.id || (job.status !== 'completed' && job.status !== 'failed')) return null;
  if (reported.has(job.id)) return null;
  reported.add(job.id);
  const outcome: JobTerminalOutcome = job.status;

  try {
    const timing = takeJobTiming(job.id);
    // MM201: a stem split's count, repeated on its terminal event.
    const stems = takeJobStems(job.id);
    // MM195: an AI upscale's size, repeated on its terminal event.
    const scale = takeJobScale(job.id);
    const durationMs = timing ? Date.now() - timing.startedAt : undefined;
    // The tool and media kind the job was STARTED under (markJobStarted) win over the page's
    // current context: a visitor who navigated to another tool mid-job must not have this
    // job's outcome attributed to the page they are on now. Explicit options win over both.
    const trackOptions: TrackOptions = {
      job_id: job.id,
      ...(timing?.toolSlug ? { tool_slug: timing.toolSlug } : {}),
      ...(timing?.mediaKind ? { media_kind: normalizeMediaKind(timing.mediaKind) } : {}),
      ...options,
    };

    if (outcome === 'completed') {
      const props: JobCompletedProps = {
        job_id: job.id,
        duration_ms: durationMs,
        output_bytes: job.resultSizeBytes,
        output_format: resultFormatOf(job.resultFileName),
        queue_wait_ms: typeof job.queueWaitMs === 'number' ? job.queueWaitMs : undefined,
        ...timing?.compress,
        ...stems,
        ...scale,
        ...(timing?.speakers ? { speakers: timing.speakers } : {}),
      };
      analytics.track(EVENTS.JOB_COMPLETED, props, trackOptions);
      activationEvents.jobCompleted({ tool_slug: trackOptions.tool_slug, media_kind: trackOptions.media_kind });
    } else {
      analytics.track(
        EVENTS.JOB_FAILED,
        {
          job_id: job.id,
          duration_ms: durationMs,
          reason: 'processing_failed',
          stage: stageOf(job.currentStage),
          ...timing?.compress,
          ...stems,
          ...scale,
          ...(timing?.speakers ? { speakers: timing.speakers } : {}),
        },
        trackOptions,
      );
    }
  } catch {
    // Analytics must never break the poller that observes the job, nor its toast / refund.
  }
  return outcome;
}
