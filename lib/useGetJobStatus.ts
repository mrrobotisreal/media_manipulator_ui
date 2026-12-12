'use client';

import { getBaseURL } from '@/lib/utils';
import { authedFetch } from '@/lib/auth/authedFetch';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { useLocalization } from '@/i18n/useLocalization';
import { analytics, reportError, reportJobTerminal, type TrackOptions } from '@/lib/analytics';
import { publishQuotaRefund } from '@/lib/auth/quotaBus';
import type { TranscodeJobStage } from '@/lib/transcodeTypes';
import { jobFailureMessage } from '@/lib/jobFailure';

export interface ConversionJob {
  id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  originalFile: File;
  progress?: number;
  resultUrl?: string;
  error?: string;
  /** Stable failure code (MM237: `interrupted_by_restart`); `error` is already translated for it. */
  errorCode?: string;
  /**
   * Result metadata, when the pipeline that ran the job knows it.
   *
   * Both are OPTIONAL because only some pipelines set them (the API's
   * `ResultSizeBytes` / `ResultFileName` are populated by the ones that package an
   * artifact). They exist here purely so `job_completed` can carry `output_bytes` and
   * `output_format` — the two numbers that turn "the job finished" into "the job
   * produced 4 MB of mp4", which is what makes compression and format reports possible
   * without joining to the download event.
   */
  resultSizeBytes?: number;
  resultFileName?: string;
  /** When the result is deleted (ISO-8601), if the API sent it. */
  expiresAt?: string;
  /**
   * Server-sniffed MIME of the result (MM05, additive). Absent on older APIs, so every
   * reader feature-detects it; it is a hint for inline streaming, never the kind source.
   */
  resultMime?: string;
  /** Which metadata documents exist (MM08, additive). Absent on older APIs. */
  metadataAvailable?: { original: boolean; result: boolean };
  /** Metadata tags a strip job removed (MM08, additive; omitted by the API when 0). */
  strippedCount?: number;
  /** Shared GPU-queue wait in ms (additive; absent until the API reports it). */
  queueWaitMs?: number;
  /**
   * MM75: the staged jobs' extras, passed through when the API sent them (a video summary
   * reports `mode: "summarize"`, its six `stages[]`, the effective `options` and the probe's
   * duration). Absent on every other job, so nothing else changes.
   */
  mode?: string;
  stages?: TranscodeJobStage[];
  options?: Record<string, unknown>;
  /** `transcodeReport.durationSeconds` of the source, when the job probed it. */
  sourceDurationSeconds?: number;
  /** MM79: length of a voice job's generated audio (voice_generated secondsBucket). */
  resultSeconds?: number;
  /** The pipeline stage the job is in (staged jobs only); job_failed reports it as `stage`. */
  currentStage?: string;
}

export const checkJobStatus = async (jobId: string): Promise<ConversionJob> => {
  const response = await authedFetch(`${getBaseURL()}/job/${jobId}`);

  if (!response.ok) {
    throw new Error(`Failed to check job status: ${response.statusText}`);
  }

  const data = await response.json();
  return {
    id: jobId,
    status: data.status,
    progress: data.progress,
    originalFile: new File([], 'temp'), // This would need to be handled differently in a real app
    resultUrl: data.status === 'completed' ? `${getBaseURL()}/download/${jobId}` : undefined,
    // MM237: a job a restart cut off carries errorCode; its message is translated here.
    error: jobFailureMessage(data),
    errorCode: typeof data.errorCode === 'string' ? data.errorCode : undefined,
    // Passed through only when the API actually sent them; `undefined` stays undefined so
    // the properties below are omitted rather than reported as zero.
    resultSizeBytes: typeof data.resultSizeBytes === 'number' ? data.resultSizeBytes : undefined,
    resultFileName: typeof data.resultFileName === 'string' ? data.resultFileName : undefined,
    expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : undefined,
    resultMime: typeof data.resultMime === 'string' ? data.resultMime : undefined,
    metadataAvailable:
      data.metadataAvailable && typeof data.metadataAvailable === 'object'
        ? { original: data.metadataAvailable.original === true, result: data.metadataAvailable.result === true }
        : undefined,
    strippedCount: typeof data.strippedCount === 'number' ? data.strippedCount : undefined,
    queueWaitMs: typeof data.queueWaitMs === 'number' ? data.queueWaitMs : undefined,
    mode: typeof data.mode === 'string' ? data.mode : undefined,
    stages: Array.isArray(data.stages) ? (data.stages as TranscodeJobStage[]) : undefined,
    options: data.options && typeof data.options === 'object' ? (data.options as Record<string, unknown>) : undefined,
    sourceDurationSeconds:
      typeof data.transcodeReport?.durationSeconds === 'number' ? data.transcodeReport.durationSeconds : undefined,
    resultSeconds: typeof data.resultSeconds === 'number' ? data.resultSeconds : undefined,
    currentStage: typeof data.currentStage === 'string' ? data.currentStage : undefined,
  };
};

interface UseGetJobStatusReturns {
  data: ConversionJob | undefined;
  isPending: boolean;
  isError: boolean;
  error: Error | null;
}

/**
 * @param trackOptions `tool_slug` for this job's terminal events, for a surface that runs a job
 *   outside its page's tool context (Medi's job card passes the card's tool slug).
 */
const useGetJobStatus = (conversionJob: ConversionJob | null, trackOptions?: TrackOptions): UseGetJobStatusReturns => {
  const { t } = useLocalization('interface');

  const { data: jobStatusData, isPending, isError, error } = useQuery({
    queryKey: ['job-status', conversionJob?.id],
    queryFn: () => checkJobStatus(conversionJob!.id),
    enabled: !!conversionJob && conversionJob.status !== 'completed' && conversionJob.status !== 'failed',
    refetchInterval: 2000,
  });

  const toolSlug = trackOptions?.tool_slug;

  // Toasts AND the terminal analytics events, once per JOB (lib/analytics/jobTerminal.ts).
  //
  // The once-per-job set is module-level and keyed by job id, not a component ref: a remount
  // that re-reads React Query's cached terminal snapshot, or a second job whose first poll is
  // already terminal, must neither re-fire nor be missed. The toast and the quota refund ride
  // on the same rule, so they too appear exactly once per job.
  useEffect(() => {
    if (!jobStatusData) return;
    const outcome = reportJobTerminal(jobStatusData, toolSlug ? { tool_slug: toolSlug } : undefined);
    if (outcome === 'completed') {
      toast.success(t('toasts.conversionCompleted'), {
        description: t('toasts.readyForDownload')
      });
    } else if (outcome === 'failed') {
      // The API gives a failed job's allowance unit back; the meter must
      // re-read usage rather than keep showing the job as spent.
      publishQuotaRefund();
      toast.error(t('error:conversion.failed'), {
        description: jobStatusData.error || t('error:toasts.conversionFailedFallback')
      });
    }
  }, [jobStatusData, t, toolSlug]);

  // Handle query errors
  useEffect(() => {
    if (isError && error) {
      // A poll failure is an engineering signal, not a funnel stage — the job itself may
      // still be fine. client_error only, and the dedupe stops a persistently failing
      // poll (one every 2s) from flooding the pipeline.
      reportError(analytics, error, { stage: 'job_status_poll' });
      toast.error(t('error:toasts.jobStatusCheckFailed'), {
        description: error.message || t('error:toasts.unableToGetProgress')
      });
    }
  }, [isError, error, conversionJob?.id, t]);

  return {
    data: jobStatusData,
    isPending: isPending,
    isError: isError,
    error: error,
  };
};

export default useGetJobStatus;
