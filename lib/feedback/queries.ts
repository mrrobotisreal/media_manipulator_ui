'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { authedFetch } from '@/lib/auth/authedFetch';
import {
  fetchJobFeedback,
  saveJobFeedback,
  sendGeneralFeedback,
  type Feedback,
  type FeedbackFetcher,
  type GeneralFeedbackPost,
  type JobFeedbackPut,
  type JobFeedbackState,
} from './api';

/**
 * TanStack Query hooks over lib/feedback/api.ts (MM166 decision 2). One cache entry per job,
 * `['feedback','job',jobId]`: the thumbs line reads it (a reopened result shows the saved
 * vote) and every save writes its answer back, optimistically first.
 */

export const jobFeedbackKey = (jobId: string) => ['feedback', 'job', jobId] as const;

const fetcher: FeedbackFetcher = (input, init) => authedFetch(input, init ?? {});

/** GET /api/feedback/jobs/:jobId. `off` / `hidden` data hide the line. */
export function useJobFeedback(jobId: string | null | undefined, enabled = true) {
  return useQuery<JobFeedbackState>({
    queryKey: jobFeedbackKey(jobId ?? ''),
    queryFn: () => fetchJobFeedback(fetcher, jobId as string),
    enabled: enabled && !!jobId,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export interface SaveJobFeedbackInput {
  jobId: string;
  body: JobFeedbackPut;
  keepalive?: boolean;
}

/** The record as it will read after a partial upsert (the server's rule, applied locally). */
export function applyPut(prev: Feedback | null, jobId: string, put: JobFeedbackPut): Feedback {
  const now = new Date().toISOString();
  const verdictChanged = !!prev && prev.verdict !== put.verdict;
  return {
    id: prev?.id ?? 'pending',
    kind: 'result',
    job_id: jobId,
    verdict: put.verdict,
    reasons: put.reasons ?? (verdictChanged ? [] : (prev?.reasons ?? [])),
    body: put.body !== undefined ? put.body || null : (prev?.body ?? null),
    reply_email: put.reply_email !== undefined ? put.reply_email || null : (prev?.reply_email ?? null),
    tool: prev?.tool ?? null,
    surface: put.surface,
    locale: put.locale,
    created_at: prev?.created_at ?? now,
    updated_at: now,
  };
}

/**
 * PUT /api/feedback/jobs/:jobId, optimistic: the cache shows the new answer at once and rolls
 * back when the server refuses it.
 */
export function useSaveJobFeedback() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SaveJobFeedbackInput) => saveJobFeedback(fetcher, input.jobId, input.body, { keepalive: input.keepalive }),
    onMutate: async (input) => {
      const key = jobFeedbackKey(input.jobId);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<JobFeedbackState>(key);
      const prevRecord = previous?.status === 'ok' ? previous.feedback : null;
      const next: JobFeedbackState = { status: 'ok', feedback: applyPut(prevRecord, input.jobId, input.body) };
      qc.setQueryData<JobFeedbackState>(key, () => next);
      return { previous };
    },
    onError: (_err, input, context) => {
      qc.setQueryData(jobFeedbackKey(input.jobId), context?.previous);
    },
    onSuccess: (saved, input) => {
      const next: JobFeedbackState = { status: 'ok', feedback: saved };
      qc.setQueryData<JobFeedbackState>(jobFeedbackKey(input.jobId), () => next);
    },
  });
}

/** POST /api/feedback/general. */
export function useSendGeneralFeedback() {
  return useMutation({
    mutationFn: (body: GeneralFeedbackPost) => sendGeneralFeedback(fetcher, body),
  });
}
