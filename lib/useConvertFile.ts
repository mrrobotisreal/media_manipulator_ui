'use client';

import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import type { ConversionFormData } from '@/schemas/types';
import { useLocalization } from '@/i18n/useLocalization';
import { authedFetch } from '@/lib/auth/authedFetch';
import { noteJobStems, stemsPropOf } from '@/lib/analytics/jobStems';
import { noteJobScale, scalePropOf } from '@/lib/analytics/jobScale';
import { getBaseURL, getFileType } from '@/lib/utils';
import {
  analytics,
  EVENTS,
  getSessionId,
  getToolSlug,
  markJobStarted,
  normalizeMediaKind,
  reportError,
  safeFileExtension,
  trackUploadStarted,
  type MediaKind,
} from '@/lib/analytics';
import type { CompressTargetProps } from '@/lib/analytics/events';

export interface UploadFileResponse {
  jobId: string;
}

/**
 * MM185: the API refused a compress-to-size job before encoding (HTTP 422, reason
 * `target_too_small`) because the target is below the smallest size the video's length allows.
 * The panel turns `minimumBytes` into "the smallest possible is about N MB, or trim the video".
 */
export class TargetTooSmallError extends Error {
  readonly reason = 'target_too_small';
  constructor(
    readonly minimumBytes: number,
    readonly targetBytes: number,
    readonly status: number,
    serverMessage: string,
  ) {
    super(serverMessage);
    this.name = 'TargetTooSmallError';
  }
}

/** Reads a refusal body; a `target_too_small` one becomes a TargetTooSmallError, else null. */
export async function targetRefusal(response: Response): Promise<TargetTooSmallError | null> {
  if (response.status !== 422) return null;
  try {
    const body = (await response.clone().json()) as { error?: unknown; reason?: unknown; minimumBytes?: unknown; targetBytes?: unknown };
    if (body?.reason !== 'target_too_small' || typeof body.minimumBytes !== 'number') return null;
    return new TargetTooSmallError(
      body.minimumBytes,
      typeof body.targetBytes === 'number' ? body.targetBytes : 0,
      response.status,
      typeof body.error === 'string' ? body.error : 'The target size is too small for this video.',
    );
  } catch {
    return null;
  }
}

/**
 * MM195: the API refused an AI upscale before a job existed (HTTP 422, reason `upscale_too_large`)
 * because the result would pass AI_UPSCALE_MAX_OUTPUT_PIXELS. Nothing was spent. The body names
 * the image's size, the size asked for, the limit and the largest size that fits (0 when none).
 */
export class UpscaleTooLargeError extends Error {
  readonly reason = 'upscale_too_large';
  constructor(
    readonly width: number,
    readonly height: number,
    readonly scale: number,
    readonly maxPixels: number,
    readonly largestScale: number,
    readonly status: number,
    serverMessage: string,
  ) {
    super(serverMessage);
    this.name = 'UpscaleTooLargeError';
  }
}

/** Reads a refusal body; an `upscale_too_large` one becomes an UpscaleTooLargeError, else null. */
export async function upscaleRefusal(response: Response): Promise<UpscaleTooLargeError | null> {
  if (response.status !== 422) return null;
  try {
    const body = (await response.clone().json()) as Record<string, unknown>;
    if (body?.reason !== 'upscale_too_large') return null;
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    return new UpscaleTooLargeError(
      n(body.width),
      n(body.height),
      n(body.scale),
      n(body.maxPixels),
      n(body.largestScale),
      response.status,
      typeof body.error === 'string' ? body.error : 'The upscaled image would be too large.',
    );
  } catch {
    return null;
  }
}

type UploadPhase = 'idle' | 'requesting-url' | 'uploading-to-s3' | 'finalizing' | 'processing';

interface VideoUploadTarget {
  uploadUrl: string;
  s3Key: string;
  bucket: string;
  expiresAt: string;
}

const uploadFile = async (file: File, options: ConversionFormData): Promise<{ jobId: string }> => {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('options', JSON.stringify(options));

  const response = await authedFetch(`${getBaseURL()}/upload`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    throw (await targetRefusal(response)) ?? (await upscaleRefusal(response)) ?? new Error(`Upload failed: ${response.statusText}`);
  }

  return response.json();
};

const putFileToS3 = (target: VideoUploadTarget, file: File, contentType: string, onProgress: (progress: number) => void) =>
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

const uploadVideoViaS3 = async (
  file: File,
  options: ConversionFormData,
  setPhase: (phase: UploadPhase) => void,
  setProgress: (progress: number) => void,
  mediaKind: MediaKind | undefined,
): Promise<{ jobId: string }> => {
  const sessionId = getSessionId();
  const contentType = file.type || 'video/mp4';
  setPhase('requesting-url');
  setProgress(0);

  // Measured from the presign request, not from the PUT: from the visitor's point of view
  // the upload starts when they hit the button, and a slow presign is a slow upload.
  const upload = trackUploadStarted(file.size, 'presigned_put', { media_kind: mediaKind });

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
    throw new Error(`Failed to create video upload URL: ${presignResponse.statusText}`);
  }
  const target = await presignResponse.json() as VideoUploadTarget;

  setPhase('uploading-to-s3');
  await putFileToS3(target, file, contentType, setProgress);

  // The bytes are on S3 — that is the upload. `finalizing` below is our own API accepting
  // the job, which the job funnel already covers with job_started.
  upload.completed();

  setPhase('finalizing');
  const completeResponse = await authedFetch(`${getBaseURL()}/video-upload/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      s3Key: target.s3Key,
      fileName: file.name,
      contentType,
      fileSizeBytes: file.size,
      options,
    }),
  });
  if (!completeResponse.ok) {
    throw (await targetRefusal(completeResponse)) ?? new Error(`Failed to finalize video upload: ${completeResponse.statusText}`);
  }
  setPhase('processing');
  return completeResponse.json();
};

/** What a convert call submits. `compress` tags a compress video / compress image job (MM185). */
export interface ConvertVariables {
  file: File;
  options: ConversionFormData;
  compress?: CompressTargetProps;
}

interface UseConvertFileReturns {
  mutate: (variables: ConvertVariables) => void;
  isPending: boolean;
  isError: boolean;
  error: Error | null;
  uploadProgress: number;
  uploadPhase: UploadPhase;
}

const useConvertFile = (
  onSuccess: (res: UploadFileResponse) => void,
  /** Called after the hook's own reporting; MM185's compressor shows a too-small target in place. */
  onError?: (error: Error) => void,
): UseConvertFileReturns => {
  const { t, formatNumber } = useLocalization('interface');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadPhase, setUploadPhase] = useState<UploadPhase>('idle');

  const conversionMutation = useMutation({
    mutationFn: ({ file, options }: ConvertVariables) => {
      const mediaKind = normalizeMediaKind(getFileType(file));
      if (getFileType(file) === 'video') {
        return uploadVideoViaS3(file, options, setUploadPhase, setUploadProgress, mediaKind);
      }
      setUploadPhase('uploading-to-s3');
      setUploadProgress(0);
      // The multipart path has no separate "upload finished" moment — the same request
      // uploads the bytes and creates the job — so the tracker closes when the POST
      // resolves. A local, not state: it must not survive a re-render into the next
      // upload's measurement.
      const upload = trackUploadStarted(file.size, 'post', { media_kind: mediaKind });
      return uploadFile(file, options).then((res) => {
        upload.completed();
        return res;
      });
    },
    onSuccess: (data, variables) => {
      setUploadProgress(100);
      setUploadPhase('processing');
      toast.success(t('toasts.conversionStarted'), {
        description: t('toasts.conversionStartedDescription', { jobId: data.jobId }),
      });
      // job_started, not "conversion_started": the catalog name is the contract, and
      // the API has accepted the job by this point. markJobStarted is what makes the
      // duration on the eventual job_completed real rather than component state.
      const mediaKind = normalizeMediaKind(getFileType(variables.file));
      // getToolSlug(), not null. This hook serves the homepage converter AND every /tools
      // page that uses the generic panel, so a hardcoded slug would be wrong somewhere;
      // passing null made peekJobToolSlug useless for the highest-volume tool on the site.
      markJobStarted(data.jobId, getToolSlug(), mediaKind, variables.compress);
      noteJobStems(data.jobId, variables.options);
      noteJobScale(data.jobId, variables.options);
      analytics.track(
        EVENTS.JOB_STARTED,
        {
          job_id: data.jobId,
          source_format: safeFileExtension(variables.file.name),
          target_format: variables.options.format,
          ...variables.compress,
          // MM201: a stem split's count; nothing for every other job.
          ...stemsPropOf(variables.options),
          // MM195: an AI upscale's size; nothing for every other job.
          ...scalePropOf(variables.options),
        },
        { job_id: data.jobId, media_kind: mediaKind },
      );
      onSuccess(data);
    },
    onError: (error, variables) => {
      setUploadPhase('idle');
      console.error('Conversion failed:', error);
      // Two events, deliberately. upload_failed is the funnel-stage signal (priority 0 —
      // a lost conversion); client_error is the engineering signal, deduped and capped.
      const tooSmall = error instanceof TargetTooSmallError ? error : null;
      const tooLarge = error instanceof UpscaleTooLargeError ? error : null;
      const refusal = tooSmall ?? tooLarge;
      analytics.track(
        EVENTS.UPLOAD_FAILED,
        {
          // MM185: a target below the video's smallest possible size is a refusal, not a fault.
          // MM195: so is an upscale whose result would pass the server's limit.
          reason: refusal ? refusal.reason : error.message || 'unknown',
          ...(refusal ? { status: refusal.status } : {}),
          size_bytes: variables.file.size,
          transport: getFileType(variables.file) === 'video' ? 'presigned_put' : 'post',
        },
        { media_kind: normalizeMediaKind(getFileType(variables.file)) },
      );
      onError?.(error);
      // The panel explains a too-small target in place (with the smallest size); no toast, no error report.
      if (tooSmall) return;
      // MM195: say why in the visitor's language, with the size that fits; not a fault to report.
      if (tooLarge) {
        const args = {
          scale: tooLarge.scale,
          width: formatNumber(tooLarge.width),
          height: formatNumber(tooLarge.height),
          limit: formatNumber(Math.floor(tooLarge.maxPixels / 1_000_000)),
          largest: tooLarge.largestScale,
        };
        toast.error(t('error:toasts.upscaleTooLarge', args), {
          description: tooLarge.largestScale > 0
            ? t('error:toasts.upscaleTooLargeFits', args)
            : t('error:toasts.upscaleTooLargeNone', args),
        });
        return;
      }
      reportError(analytics, error, { stage: 'conversion_upload' });
      toast.error(t('error:toasts.conversionStartFailed'), {
        description: error.message || t('error:toasts.unexpectedFallback'),
      });
    }
  });

  return {
    mutate: (variables: ConvertVariables) => conversionMutation.mutate(variables),
    isPending: conversionMutation.isPending,
    isError: conversionMutation.isError,
    error: conversionMutation.error,
    uploadProgress,
    uploadPhase,
  };
};

export default useConvertFile;
