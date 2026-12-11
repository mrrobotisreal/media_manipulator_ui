'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useLocalization } from '@/i18n/useLocalization';
import { getBaseURL } from '@/lib/utils';
import { authedFetch, QuotaExceededError } from '@/lib/auth/authedFetch';
import {
  analytics,
  EVENTS,
  getSessionId,
  markJobStarted,
  reportError,
  trackUploadStarted,
} from '@/lib/analytics';
import type { TranscodeUploadTarget } from './transcodeTypes';
import type { RestoreMode, RestoreModelId, RestoreStartResponse, RestoreUploadPhase } from './restoreTypes';

export interface VideoRestoreInput {
  file: File;
  clipStartSeconds: number;
  clipEndSeconds: number;
  models: RestoreModelId[];
  /** 0 = auto, or explicit 2 / 4. */
  scale: number;
  includeFrames: boolean;
  /** MM236: compare (default) or long (one model, plans that include it). */
  mode?: RestoreMode;
}

interface UseVideoRestoreReturns {
  mutate: (input: VideoRestoreInput) => void;
  isPending: boolean;
  isError: boolean;
  error: Error | null;
  uploadProgress: number;
  uploadPhase: RestoreUploadPhase;
  reset: () => void;
}

const putFileToS3 = (
  target: TranscodeUploadTarget,
  file: File,
  contentType: string,
  onProgress: (progress: number) => void,
) =>
  new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', target.uploadUrl);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
        return;
      }
      reject(new Error(`S3 upload failed: ${xhr.status} ${xhr.statusText}`));
    };
    xhr.onerror = () => reject(new Error('S3 upload failed'));
    xhr.onabort = () => reject(new Error('S3 upload was cancelled'));
    xhr.send(file);
  });

const sizeBucket = (bytes: number): string => {
  if (bytes < 10 * 1024 * 1024) return 'lt10mb';
  if (bytes < 50 * 1024 * 1024) return 'lt50mb';
  if (bytes < 100 * 1024 * 1024) return 'lt100mb';
  if (bytes < 500 * 1024 * 1024) return 'lt500mb';
  return 'gte500mb';
};

// useVideoRestore drives upload + job start for AI Video Restoration:
// presign via the existing /video-upload/presign flow, XHR PUT to S3 with
// progress, then POST /video-restore/start. Job progress is consumed
// separately via useTranscodeJobStatus(jobId) — the restoration job flows
// through the same /job/:jobId machinery.
const useVideoRestore = (onSuccess: (result: RestoreStartResponse) => void): UseVideoRestoreReturns => {
  const { t } = useLocalization('error');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadPhase, setUploadPhase] = useState<RestoreUploadPhase>('idle');

  const mutation = useMutation({
    mutationFn: async (input: VideoRestoreInput): Promise<RestoreStartResponse> => {
      const { file } = input;
      const sessionId = getSessionId();
      const contentType = file.type || 'video/mp4';

      setUploadPhase('requesting-url');
      setUploadProgress(0);
      // From the presign, because the visitor's wait starts there.
      const upload = trackUploadStarted(file.size, 'presigned_put', { media_kind: 'video' });
      const presignResponse = await authedFetch(`${getBaseURL()}/video-upload/presign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          contentType,
          fileSizeBytes: file.size,
          sessionId,
        }),
      });
      if (!presignResponse.ok) {
        throw new Error(`Failed to create upload URL: ${presignResponse.statusText}`);
      }
      const target = (await presignResponse.json()) as TranscodeUploadTarget;

      setUploadPhase('uploading-to-s3');
      await putFileToS3(target, file, contentType, setUploadProgress);
      // Bytes on S3. `starting` below is the API accepting the restoration job.
      upload.completed();

      setUploadPhase('starting');
      const startResponse = await authedFetch(`${getBaseURL()}/video-restore/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          s3Key: target.s3Key,
          fileName: file.name,
          fileSizeBytes: file.size,
          clipStartSeconds: input.clipStartSeconds,
          clipEndSeconds: input.clipEndSeconds,
          models: input.models,
          scale: input.scale,
          includeFrames: input.includeFrames,
          sessionId,
          mode: input.mode ?? 'compare',
        }),
      });
      if (!startResponse.ok) {
        const body = await startResponse.text().catch(() => '');
        throw new Error(body || `Failed to start restoration: ${startResponse.statusText}`);
      }
      const result = (await startResponse.json()) as RestoreStartResponse;
      setUploadPhase('processing');
      return result;
    },
    onSuccess: (data, variables) => {
      setUploadProgress(100);
      markJobStarted(data.jobId, 'video-restore', 'video');
      analytics.track(
        EVENTS.JOB_STARTED,
        {
          job_id: data.jobId,
          // MM236: a `long` token marks the long-video mode (recipe: scale, model count,
          // frames, size bucket, then `long` when in long mode).
          options_hash: [
            `x${variables.scale}`,
            `${variables.models.length}m`,
            variables.includeFrames ? 'frames' : '',
            sizeBucket(variables.file.size),
            variables.mode === 'long' ? 'long' : '',
          ]
            .filter(Boolean)
            .join('-'),
          // Clip length is a genuinely useful GPU-cost dimension, rounded to a tenth of a
          // second so it cannot act as a fingerprint.
          source_format: `${Math.round((variables.clipEndSeconds - variables.clipStartSeconds) * 10) / 10}s`,
        },
        { job_id: data.jobId, media_kind: 'video' },
      );
      onSuccess(data);
    },
    onError: (error, variables) => {
      setUploadPhase('idle');
      // MM236: a 429 (not enough AI jobs left for this length) was already published by
      // authedFetch and opens the quota-exceeded surface; it is not an upload failure.
      if (error instanceof QuotaExceededError) return;
      console.error('Video restore start failed:', error);
      analytics.track(
        EVENTS.UPLOAD_FAILED,
        {
          reason: error.message || 'unknown',
          size_bytes: variables.file.size,
          transport: 'presigned_put',
        },
        { media_kind: 'video' },
      );
      reportError(analytics, error, { stage: 'restore_start', toolSlug: 'video-restore' });
      toast.error(t('toasts.restorationStartFailed'), {
        description: error.message || t('toasts.unexpectedFallback'),
      });
    },
  });

  return {
    mutate: mutation.mutate,
    isPending: mutation.isPending,
    isError: mutation.isError,
    error: mutation.error,
    uploadProgress,
    uploadPhase,
    reset: () => {
      mutation.reset();
      setUploadProgress(0);
      setUploadPhase('idle');
    },
  };
};

export default useVideoRestore;
