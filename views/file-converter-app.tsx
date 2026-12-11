'use client';

import React, { lazy, Suspense, useState, useCallback, useRef, useEffect, useMemo } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { Trans } from 'react-i18next';
import { Upload, Download, Loader2, Image, Video, Music, X, Settings, FileText, BookOpen, HelpCircle, Sparkles, Film, Minimize2, type LucideIcon } from 'lucide-react';
import { cn, getFileType } from '@/lib/utils';
import { useLocalization } from '@/i18n/useLocalization';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';
import { withToolShards } from '@/lib/i18n/ensureShard';
import type { ConversionFormData } from '@/schemas/types';

// Each conversion form pulls in its own schema, form fields, and helpers.
// Lazy-loading keeps the homepage chunk light — we only fetch the form
// matching the kind of file the user actually drops in.
//
// `withToolShards` chains the forms/panels translation bundles onto the same
// Suspense boundary, so the homepage never ships those 65 KB of JSON and no
// form can render before its strings have arrived.
const ImageConversionForm = lazy(() => withToolShards(() => import('@/components/image-conversion-form')));
const VideoConversionForm = lazy(() => withToolShards(() => import('@/components/video-conversion-form')));
const AudioConversionForm = lazy(() => withToolShards(() => import('@/components/audio-conversion-form')));
const TranscribeForm = lazy(() => withToolShards(() => import('@/components/transcribe-form')));
const VideoTranscodeForm = lazy(() => withToolShards(() => import('@/components/video-transcode-form')));
// AI Document Scan island — the panel owns its own upload/SSE/result-modal flow,
// so the home page needs no extra job plumbing for it.
const DocumentScanPanel = lazy(() => withToolShards(() => import('@/components/document-scan/document-scan-panel')));
// The focused /tools panels, run on the file the home page already holds (they own their own
// upload/poll/result flow, like the document scan above).
const ExtractAudioPanel = lazy(() => withToolShards(() => import('@/components/extract-audio-panel')));
const VideoCompressorPanel = lazy(() => withToolShards(() => import('@/components/video-compressor-panel')));

const FormFallback: React.FC = () => {
  const { t } = useLocalization('interface');
  return (
    <div className="text-sm text-muted-foreground py-4">{t('home.fileLoadingConverter')}</div>
  );
};
import useConvertFile, { type UploadFileResponse } from '@/lib/useConvertFile';
import useTranscribeFile, { type TranscribeFormData, type TranscribeUploadResponse } from '@/lib/useTranscribeFile';
import type { ConversionJob } from '@/lib/useGetJobStatus';
import useGetJobStatus from '@/lib/useGetJobStatus';
import { downloadResult, useDownloadStatus } from '@/lib/results/downloadController';
import { DownloadStatusLine } from '@/components/results/download-status';
import { describe as describeResult } from '@/lib/results/describe';
import { peekResultBlob } from '@/lib/results/useResultBlob';
import { QuotaChip } from '@/components/quota-chip';
import { UploadLimitsLine } from '@/components/account/upload-limits-line';
import { RecentStrip } from '@/components/history/recent-strip';
import {
  EVENTS,
  getVisitorId,
  normalizeMediaKind,
  safeFileExtension,
  trackFileChoice,
  ToolAnalyticsProvider,
  useAnalytics,
  useToolAnalytics,
} from '@/lib/analytics';
import { useAuth } from '@/lib/auth/AuthProvider';
import { Panel } from '@/components/darkroom/panel';
import { isStemOperation, stemOutputFormat } from '@/lib/audio/stemFormat';
import { isVocalStemJob } from '@/lib/results/mp3Download';
import { ProcessingIndicator } from '@/components/darkroom/processing-indicator';
import { InteractiveHoverButton, InteractiveHoverLink } from '@/components/magicui/interactive-hover-button';
import { ShineBorder } from '@/components/magicui/shine-border';
import { HeroSubtitle } from '@/components/home/hero-subtitle';
import { DarkroomCtaCard } from '@/components/home/darkroom-cta-card';
import { HOME_COUNTER_MIN, JobsCompletedCounter } from '@/components/stats/jobs-completed-counter';
import { useReviewPageGuard } from '@/lib/reviews/pageGuard';

/** MM88: a 44px (min-h-11) tap target that never wraps or shrinks inside the scrolling row. */
const HERO_CHIP = 'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full px-4 transition-colors';

/**
 * MM148 decision 4: the seven tool chips get a quieter cousin of the Interactive Hover
 * Button. On hover or keyboard focus a coral dot slides in at the left and the hairline
 * turns coral; no flood (eight flooding chips would be noise). Transform and colour only:
 * the dot sits in the left padding and the label nudges 6px right, so the chip never
 * changes width and the wrapped row never reflows.
 */
function QuietChip({ href, track, children }: { href: string; track: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      data-track={`home.chip:${track}`}
      className={cn(
        HERO_CHIP,
        'group/chip relative border border-border bg-card text-card-foreground transition-[border-color] duration-[var(--dur-base)] ease-[var(--ease-instrument)] hover:border-primary focus-visible:border-primary',
      )}
    >
      <span
        aria-hidden="true"
        className="absolute top-1/2 left-2 size-1.5 -translate-x-1 -translate-y-1/2 scale-0 rounded-full bg-primary opacity-0 transition-[transform,opacity] duration-[var(--dur-base)] ease-[var(--ease-instrument)] group-hover/chip:translate-x-0 group-hover/chip:scale-100 group-hover/chip:opacity-100 group-focus-visible/chip:translate-x-0 group-focus-visible/chip:scale-100 group-focus-visible/chip:opacity-100"
      />
      <span className="transition-transform duration-[var(--dur-base)] ease-[var(--ease-instrument)] group-hover/chip:translate-x-1.5 group-focus-visible/chip:translate-x-1.5">
        {children}
      </span>
    </Link>
  );
}

/**
 * MM88: the result viewer and the file preview are code-split. Neither can render before
 * the visitor picks a file (the preview) or a job exists (the result panel), and together
 * with their viewers (compare sliders, transcript/caption/summary/archive/stream viewers)
 * they were ~40 KB gzip of the home route's first load.
 *
 * MM01's "see it before you download it" must not wait on the chunk, so choosing a file
 * calls `preloadResultViewers()`: the ResultPanel chunk downloads during the upload and
 * the job, long before a result can exist. The loading states are null because neither is
 * ever on screen before its chunk could have arrived (the preview mounts with the file,
 * and the ResultPanel is a modal that opens after the job finishes).
 */
const loadResultPanel = () => import('@/components/results/result-panel').then((m) => m.ResultPanel);
const ResultPanel = dynamic(loadResultPanel, { ssr: false });
const FilePreview = dynamic(() => import('@/components/file-preview'), { ssr: false });
// MM166: "Tell us what happened" under a failed job; lazy like every result surface here (MM88).
const FailedJobFeedback = dynamic(() => import('@/components/feedback/failed-job-feedback').then((m) => m.FailedJobFeedback), { ssr: false });
function preloadResultViewers(): void {
  void loadResultPanel().catch(() => undefined);
}

/** One identity per chosen file, so per-file panels remount when the file changes. */
const fileKey = (f: File) => `${f.name}:${f.size}:${f.lastModified}`;

/** Lazy chunk: the inspector flow adds nothing to the home route's first load. */
const HomeMetadata = dynamic(() => import('@/components/metadata/home-metadata'), { ssr: false });

type WorkflowMode = 'convert' | 'transcribe' | 'transcode' | 'document' | 'extract_audio' | 'compress';

/** The workflow switch shown for each media kind, in order. */
const MODE_TABS: Record<'image' | 'video' | 'audio', readonly WorkflowMode[]> = {
  image: ['convert', 'document'],
  video: ['convert', 'transcribe', 'transcode', 'extract_audio', 'compress'],
  audio: ['convert', 'transcribe'],
};
const MODE_ICON: Record<WorkflowMode, LucideIcon> = {
  convert: Settings,
  transcribe: FileText,
  transcode: Film,
  document: FileText,
  extract_audio: Music,
  compress: Minimize2,
};
const MODE_LABEL_KEY: Record<WorkflowMode, string> = {
  convert: 'interface:home.options.convert',
  transcribe: 'interface:home.options.transcribe',
  transcode: 'interface:home.options.transcode',
  document: 'interface:home.options.scanDocument',
  extract_audio: 'interface:home.options.extractAudio',
  compress: 'interface:home.options.compress',
};
const MODE_HEADING_KEY: Record<WorkflowMode, string> = {
  convert: 'interface:home.options.conversionOptions',
  transcribe: 'interface:home.options.transcriptionOptions',
  transcode: 'interface:home.options.transcodeOptions',
  document: 'interface:home.options.documentScanOptions',
  extract_audio: 'interface:home.options.extractAudioOptions',
  compress: 'interface:home.options.compressOptions',
};

interface ConversionHistoryItem {
  jobId: string;
  mediaKind: 'image' | 'video' | 'audio' | 'pdf' | 'unknown';
  mode: WorkflowMode;
  fileName: string;
  outputFileName: string;
  format: string;
  /** MM81: the AI operation, when one ran (offers "Download as MP3" on a WAV stem). */
  aiOperation?: string;
  originalUrl: string;
  /** MM182: byte size of the uploaded original, for the result's before/after size line. */
  originalSizeBytes?: number;
  startedAt: number;
  completedAt?: number;
  status: 'processing' | 'completed' | 'failed';
  blob?: Blob;
  /** From the job snapshot at completion; feed the ResultPanel header and viewer choice. */
  resultSizeBytes?: number;
  expiresAt?: string;
  resultMime?: string;
  metadataAvailable?: { original: boolean; result: boolean };
  strippedCount?: number;
  error?: string;
}

/**
 * MM81: once a stem job exists, the API has rewritten `auto` to the real format in the job's
 * options (an .m4a holding ALAC becomes flac); re-name the history entry to match.
 */
function resolvedStemNames(
  item: ConversionHistoryItem,
  options: Record<string, unknown> | undefined,
): Partial<ConversionHistoryItem> {
  const format = typeof options?.format === 'string' ? options.format : '';
  const ai = options?.ai as { operation?: string } | undefined;
  if (!format || format === 'auto' || !isStemOperation(ai?.operation) || format === item.format) return {};
  const base = item.fileName.substring(0, item.fileName.lastIndexOf('.')) || item.fileName;
  return { format, outputFileName: `${base}.${format}` };
}

interface PendingConversionDetails {
  mediaKind: 'image' | 'video' | 'audio' | 'pdf' | 'unknown';
  mode: WorkflowMode;
  fileName: string;
  outputFileName: string;
  format: string;
  aiOperation?: string;
  originalUrl: string;
  originalSizeBytes?: number;
  startedAt: number;
}

/**
 * The homepage converter.
 *
 * Wrapped in a ToolAnalyticsProvider with slug `null`. That is deliberate and not an
 * oversight: this surface is a tool, but it has no `content/toolPages.ts` record, and giving
 * it a made-up slug would merge its numbers with /tools/image-converter in every per-tool
 * report. `null` means "the homepage converter", the media kind comes from the selected
 * file, and the events are still fully attributed by page_type and pathname.
 */
interface FileConverterAppProps {
  /**
   * MM194: a server-rendered feature card shown beside the Darkroom card (AI video restoration,
   * built from the capabilities response in the server page). Null or absent: Darkroom alone,
   * full width, as before.
   */
  featureCard?: React.ReactNode;
}

const FileConverterApp: React.FC<FileConverterAppProps> = ({ featureCard }) => (
  <ToolAnalyticsProvider slug={null} viewEntryPoint="homepage">
    <FileConverterAppInner featureCard={featureCard} />
  </ToolAnalyticsProvider>
);

/**
 * A history row's Download (MM80): its own spinner + "Preparing download…" label and the
 * shared status line, read from the download controller by job id.
 */
function HistoryDownloadButton({ jobId, disabled, label, preparingLabel, onDownload }: {
  jobId: string;
  disabled: boolean;
  label: string;
  preparingLabel: string;
  onDownload: () => void;
}) {
  const status = useDownloadStatus(jobId);
  const preparing = status.phase === 'preparing';
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={disabled || preparing}
        aria-busy={preparing || undefined}
        onClick={onDownload}
        data-track="home.history:download"
        data-track-via="download_started"
        className="inline-flex items-center gap-1.5 text-sm bg-success text-success-foreground px-3 py-2 rounded-lg hover:bg-success/90 disabled:bg-surface-3 disabled:cursor-not-allowed transition-colors"
      >
        {preparing && <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}
        {preparing ? preparingLabel : label}
      </button>
      {(status.phase === 'started' || status.phase === 'failed') && (
        <DownloadStatusLine status={status} onRetry={onDownload} className="text-xs" />
      )}
    </div>
  );
}

const FileConverterAppInner: React.FC<FileConverterAppProps> = ({ featureCard }) => {
  const { t, formatFileSize, formatTime } = useLocalization(['interface', 'accessibility', 'error']);
  const localized = useLocalizedHref();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  // One object URL per chosen file (the audio form reads its duration from it, MM81).
  const selectedFileUrl = useMemo(() => (selectedFile ? URL.createObjectURL(selectedFile) : undefined), [selectedFile]);
  useEffect(() => () => {
    if (selectedFileUrl) URL.revokeObjectURL(selectedFileUrl);
  }, [selectedFileUrl]);
  const [conversionJob, setConversionJob] = useState<ConversionJob | null>(null);
  const [conversionOptions, setConversionOptions] = useState<ConversionFormData | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [conversionStartTime, setConversionStartTime] = useState<number | null>(null);
  const [originalImageUrl, setOriginalImageUrl] = useState<string | null>(null);
  const [isResultModalOpen, setIsResultModalOpen] = useState(false);
  const [resultSurface, setResultSurface] = useState<'home' | 'history'>('home');
  const [autoOpenedResultJobId, setAutoOpenedResultJobId] = useState<string | null>(null);
  const [conversionHistory, setConversionHistory] = useState<ConversionHistoryItem[]>([]);
  const [activeResultJobId, setActiveResultJobId] = useState<string | null>(null);
  const conversionHistoryRef = useRef<ConversionHistoryItem[]>([]);
  const pendingConversionRef = useRef<PendingConversionDetails | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [workflowMode, setWorkflowMode] = useState<WorkflowMode>('convert');
  // MM151: a failed job (or an error toast / quota dialog) closes the review ask for this page view.
  useReviewPageGuard(conversionJob?.status === 'failed');

  // slug (null) + media_kind ride along on everything trackTool emits.
  const { track: trackTool, setMediaKind: setToolMediaKind } = useToolAnalytics();
  // Nullable: this view also renders inside the chromeless trees where there is no
  // AuthProvider. Only used to read the tier's file-size ceiling for `file_rejected`.
  const auth = useAuth();
  const { reportError } = useAnalytics();

  const { data: jobStatusData } = useGetJobStatus(conversionJob);

  /**
   * One place for `file_selected`, shared by the picker and the drop handler.
   *
   * The two paths used to duplicate the call, which is how they came to disagree about what
   * they sent. `source` distinguishes them, because drag-and-drop versus click is a real UX
   * signal on a file-conversion site.
   */
  const trackFileChosen = useCallback(
    (file: File, source: 'picker' | 'drop') => {
      const fileKind = getFileType(file);
      setToolMediaKind(normalizeMediaKind(fileKind));
      // `unsupported` is what this converter's own render decides: with no recognised
      // media kind it shows "unsupported file" and offers no form, so the file never
      // enters the funnel. trackFileChoice turns that into `file_rejected` instead of
      // `file_selected` — see its comment for why the two are mutually exclusive here and
      // additive for the size ceiling.
      trackFileChoice(trackTool, file, fileKind, {
        source,
        unsupported: fileKind === 'unknown',
        limitBytes: auth?.limits?.maxFileBytes,
      });
    },
    [auth?.limits?.maxFileBytes, setToolMediaKind, trackTool],
  );

  const handleUploadStart = useCallback((jobId: string) => {
    setConversionStartTime(Date.now());
    const pending = pendingConversionRef.current;
    setConversionJob({
      id: jobId,
      status: 'processing',
      originalFile: selectedFile!,
      progress: 0,
    });
    if (pending) {
      setConversionHistory(prev => [
        {
          jobId,
          mediaKind: pending.mediaKind,
          mode: pending.mode,
          fileName: pending.fileName,
          outputFileName: pending.outputFileName,
          format: pending.format,
          aiOperation: pending.aiOperation,
          originalUrl: pending.originalUrl,
          originalSizeBytes: pending.originalSizeBytes,
          startedAt: pending.startedAt,
          status: 'processing',
        },
        ...prev,
      ]);
    }
  }, [selectedFile]);

  const { mutate, isPending, uploadProgress, uploadPhase } = useConvertFile((res: UploadFileResponse) => {
    handleUploadStart(res.jobId);
  });

  const {
    mutate: transcribeMutate,
    isPending: isTranscribePending,
    uploadProgress: transcribeUploadProgress,
    uploadPhase: transcribeUploadPhase,
  } = useTranscribeFile((res: TranscribeUploadResponse) => {
    handleUploadStart(res.jobId);
  });


  const fileType = selectedFile ? getFileType(selectedFile) : null;

  useEffect(() => {
    if (!selectedFile || getFileType(selectedFile) !== 'image') {
      setOriginalImageUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setOriginalImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  useEffect(() => {
    conversionHistoryRef.current = conversionHistory;
  }, [conversionHistory]);

  useEffect(() => {
    return () => {
      conversionHistoryRef.current.forEach(item => {
        URL.revokeObjectURL(item.originalUrl);
      });
    };
  }, []);

  // The homepage converter IS a tool, so it announces itself at the top of the funnel with
  // slug `null` — it has no toolPages.ts record, and inventing one would make it collide
  // with /tools/image-converter in every per-tool report.
  //
  // Identity bootstrap is gone: lib/analytics/identity.ts mints the visitor id
  // synchronously on first read, so there is nothing to await and nothing to fail. The old
  // `trackUserSession({ user_type })` call is gone too — new-vs-returning is now derived
  // server-side from `visitors.visit_count`, which is correct across devices and does not
  // depend on a `hasVisited` localStorage flag that a cleared browser resets.
  //
  // `tool_viewed` itself is emitted by the ToolAnalyticsProvider above (viewEntryPoint
  // 'homepage'), so the same one component owns the top of the funnel on every tool
  // surface — including the four /tools pages with custom panels, which is why it moved.
  useEffect(() => {
    // Touch the visitor id so it exists before the first tool event needs it.
    getVisitorId();
  }, []);

  React.useEffect(() => {
    if (jobStatusData) {
      const previousStatus = conversionJob?.status;
      setConversionJob(prev => prev ? { ...prev, ...jobStatusData } : null);

      // The terminal funnel events, on the status TRANSITION.
      //
      // NOTE: useGetJobStatus also emits job_completed / job_failed on the same transition,
      // and takeJobDuration consumes the timing entry — so whichever runs first gets the
      // duration and the other is a duplicate. That duplication is REMOVED here: this view
      // now only maintains its own history state, and the events come from the hook, which
      // is the one place every tool's polling goes through.
      if (previousStatus === 'processing' && jobStatusData.status === 'completed') {
        setConversionHistory(prev => prev.map(item => item.jobId === jobStatusData.id
          ? {
              ...item,
              ...resolvedStemNames(item, jobStatusData.options),
              status: 'completed',
              completedAt: Date.now(),
              resultSizeBytes: jobStatusData.resultSizeBytes,
              expiresAt: jobStatusData.expiresAt,
              resultMime: jobStatusData.resultMime,
              metadataAvailable: jobStatusData.metadataAvailable,
              strippedCount: jobStatusData.strippedCount,
            }
          : item
        ));
      }

      // Same reasoning as the completed branch: job_failed comes from useGetJobStatus.
      if (previousStatus === 'processing' && jobStatusData.status === 'failed') {
        setConversionHistory(prev => prev.map(item => item.jobId === jobStatusData.id
          ? { ...item, status: 'failed', error: jobStatusData.error || 'Conversion failed' }
          : item
        ));
      }
    }
  }, [jobStatusData, conversionJob?.status, conversionStartTime, conversionOptions, fileType, selectedFile]);

  // File drop handlers
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);

    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      const file = files[0];
      preloadResultViewers();
      setSelectedFile(file);
      setConversionJob(null);
      setConversionOptions(null);
      setIsResultModalOpen(false);
      setActiveResultJobId(null);
      setWorkflowMode('convert');

      trackFileChosen(file, 'drop');
    }
    // trackFileChosen is a stable useCallback; listing it would churn this handler's
    // identity on every render for no benefit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      preloadResultViewers();
      setSelectedFile(file);
      setConversionJob(null);
      setConversionOptions(null);
      setIsResultModalOpen(false);
      setActiveResultJobId(null);
      setWorkflowMode('convert');

      trackFileChosen(file, 'picker');
    }
  };

  const handleConvert = (data: ConversionFormData) => {
    if (!selectedFile) return;
    const originalName = selectedFile.name;
    const nameWithoutExt = originalName.substring(0, originalName.lastIndexOf('.')) || originalName;
    // MM81: a vocal stem's "Same as input" is sent as `auto`; name it by what it will be.
    const aiOp = (data as { ai?: { operation?: string } }).ai?.operation;
    const outputFormat = isStemOperation(aiOp) ? stemOutputFormat(data.format, selectedFile.name, selectedFile.type) : data.format;
    const outputFileName = `${nameWithoutExt}.${outputFormat}`;
    const mediaKind = getFileType(selectedFile);
    pendingConversionRef.current = {
      mediaKind,
      mode: 'convert',
      fileName: selectedFile.name,
      outputFileName,
      format: outputFormat,
      aiOperation: aiOp,
      originalUrl: URL.createObjectURL(selectedFile),
      originalSizeBytes: selectedFile.size,
      startedAt: Date.now(),
    };
    setConversionOptions(data); // Store the conversion options
    setConversionJob(null);
    setIsResultModalOpen(false);
    setAutoOpenedResultJobId(null);
    setActiveResultJobId(null);
    setActiveResultJobId(null);

    // Which options people actually touch, one priority-3 event per non-default option.
    // These are the lowest-value events in the catalog and the first evicted under
    // pressure, which is exactly right for a slider.
    Object.entries(data)
      .filter(([key, value]) => key !== 'format' && value !== null && value !== undefined && value !== '')
      .forEach(([key, value]) => {
        trackTool(EVENTS.OPTIONS_CHANGED, {
          option: key,
          value: typeof value === 'object' ? JSON.stringify(value) : String(value),
        });
      });

    // No "conversion started" event here. `job_started` is emitted by useConvertFile once
    // the API has ACCEPTED the job and returned a jobId — counting clicks the server later
    // rejected as conversions made the funnel's success rate look worse than it was.
    mutate({ file: selectedFile, options: data });
  };

  const handleTranscribe = (data: TranscribeFormData) => {
    if (!selectedFile) return;
    const mediaKind = getFileType(selectedFile);
    if (mediaKind !== 'video' && mediaKind !== 'audio') return;
    const originalName = selectedFile.name;
    const nameWithoutExt = originalName.substring(0, originalName.lastIndexOf('.')) || originalName;
    const outputFileName = `${nameWithoutExt}_transcript.${data.format}`;
    pendingConversionRef.current = {
      mediaKind,
      mode: 'transcribe',
      fileName: selectedFile.name,
      outputFileName,
      format: data.format,
      originalUrl: URL.createObjectURL(selectedFile),
      originalSizeBytes: selectedFile.size,
      startedAt: Date.now(),
    };
    setConversionOptions({ format: data.format } as unknown as ConversionFormData);
    setConversionJob(null);
    setIsResultModalOpen(false);
    setAutoOpenedResultJobId(null);
    setActiveResultJobId(null);
    transcribeMutate({ file: selectedFile, options: data });
    // The transcribe workflow's own job_started comes from useTranscribeFile. This records
    // the workflow CHOICE, which is a different question: how many homepage visitors reach
    // for transcription rather than conversion.
    trackTool(
      EVENTS.FEATURE_USED,
      { feature: 'transcribe', action: 'submitted', value: data.format },
      { media_kind: normalizeMediaKind(mediaKind), feature: 'transcribe' },
    );
  };

  const getConvertedFilename = () => {
    if (!selectedFile || !conversionOptions) return selectedFile?.name || 'converted_file';

    const originalName = selectedFile.name;
    const nameWithoutExt = originalName.substring(0, originalName.lastIndexOf('.')) || originalName;
    const aiOp = (conversionOptions as { ai?: { operation?: string } }).ai?.operation;
    const newExtension = isStemOperation(aiOp)
      ? stemOutputFormat(conversionOptions.format, originalName, selectedFile.type, conversionJob?.options)
      : conversionOptions.format;
    if (workflowMode === 'transcribe') {
      return `${nameWithoutExt}_transcript.${newExtension}`;
    }

    return `${nameWithoutExt}.${newExtension}`;
  };

  /**
   * Open the shared ResultPanel for a finished job.
   *
   * Four buttons reach this (the inline Show result, the history list, the transcribe view
   * and the auto-open effect after a conversion completes). Fetching the bytes, the
   * Original/Result toggle and `result_previewed` (once per job) now belong to ResultPanel,
   * so all this does is pick the job and open the dialog.
   */
  const loadResultPreview = useCallback((jobId = conversionJob?.id, openModal = true, surface: 'home' | 'history' = 'home') => {
    if (!jobId) return;
    const historyItem = conversionHistory.find(item => item.jobId === jobId);
    const isCompleted = historyItem?.status === 'completed' || (conversionJob?.id === jobId && conversionJob.status === 'completed');
    if (!historyItem || !isCompleted) return;
    setActiveResultJobId(jobId);
    setResultSurface(surface);
    if (openModal) setIsResultModalOpen(true);
  }, [conversionHistory, conversionJob?.id, conversionJob?.status]);

  const cacheHistoryBlob = useCallback((jobId: string, blob: Blob) => {
    setConversionHistory(prev => prev.some(item => item.jobId === jobId && !item.blob)
      ? prev.map(item => item.jobId === jobId && !item.blob ? { ...item, blob } : item)
      : prev);
  }, []);

  useEffect(() => {
    if (
      conversionJob?.status === 'completed' &&
      conversionJob.id !== autoOpenedResultJobId &&
      conversionHistory.some(item => item.jobId === conversionJob.id)
    ) {
      setAutoOpenedResultJobId(conversionJob.id);
      loadResultPreview(conversionJob.id, true);
    }
  }, [autoOpenedResultJobId, conversionHistory, conversionJob?.id, conversionJob?.status, loadResultPreview]);

  // MM80: small bytes already in memory are saved directly; anything else gets a signed link
  // and the browser's own download manager (never `response.blob()` of a huge result).
  // Status (preparing / started / failed) and the double-click guard live in the shared
  // download controller, so this button, the history row and the result modal agree.
  const handleDownload = async (jobId = conversionJob?.id, fileName = getConvertedFilename()) => {
    if (!jobId) return;
    const historyItem = conversionHistory.find(item => item.jobId === jobId);
    const mediaKind = normalizeMediaKind(historyItem?.mediaKind || fileType || undefined);
    const result = await downloadResult({
      jobId,
      fileName,
      cachedBlob: historyItem?.blob ?? peekResultBlob(jobId),
      sizeBytes: historyItem?.resultSizeBytes,
      track: trackTool,
      trackOptions: { job_id: jobId, media_kind: mediaKind },
      outputFormat: historyItem?.format || conversionOptions?.format || safeFileExtension(fileName),
    });
    if (result.outcome === 'failed') {
      console.error('Download failed:', result.error);
      reportError(result.error, { stage: 'download' });
    }
  };

  const mainDownloadStatus = useDownloadStatus(conversionJob?.id);

  const clearFile = () => {
    // `after` is what makes this event worth having: a reset following a failure is a RETRY
    // (the visitor is still trying), and one following a completed job is a fresh start
    // (they succeeded and came back for more). Those are opposite signals.
    trackTool(EVENTS.TOOL_RESET, {
      after:
        conversionJob?.status === 'failed'
          ? 'failure'
          : conversionJob?.status === 'completed'
            ? 'success'
            : 'idle',
    });
    setSelectedFile(null);
    setConversionJob(null);
    setConversionOptions(null);
    setConversionStartTime(null);
    setIsResultModalOpen(false);
    setAutoOpenedResultJobId(null);
    setWorkflowMode('convert');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Which workflow homepage visitors reach for per file kind (the job events then carry the
  // tool's own `feature`, e.g. extract_audio, from the hook that starts it).
  const selectWorkflowMode = (mode: WorkflowMode) => {
    if (mode === workflowMode) return;
    setWorkflowMode(mode);
    trackTool(EVENTS.FEATURE_USED, { feature: 'home_workflow', action: 'mode_selected', value: mode });
  };

  const getFileIcon = (type: string) => {
    switch (type) {
      case 'image': return <Image className="w-6 h-6" />;
      case 'video': return <Video className="w-6 h-6" />;
      case 'audio': return <Music className="w-6 h-6" />;
      default: return <Upload className="w-6 h-6" />;
    }
  };

  const isLoading = isPending || isTranscribePending || conversionJob?.status === 'processing';
  // Transcode, document scan, extract audio and compress run in panels that own their job.
  const usesHomeJob = workflowMode === 'convert' || workflowMode === 'transcribe';
  const activePhase = isTranscribePending ? transcribeUploadPhase : uploadPhase;
  const activeProgress = isTranscribePending ? transcribeUploadProgress : uploadProgress;
  const uploadPhaseLabel = activePhase === 'requesting-url'
    ? t('interface:home.progress.preparingUpload')
    : activePhase === 'uploading-to-s3'
      ? t('interface:home.progress.uploadingToS3')
      : activePhase === 'finalizing'
        ? t('interface:home.progress.finalizing')
        : workflowMode === 'transcribe'
          ? t('interface:home.progress.startingTranscription')
          : t('interface:home.progress.startingConversion');

  const formatHistoryTime = (timestamp: number) => formatTime(timestamp);
  const activeHistoryItem = activeResultJobId
    ? conversionHistory.find(item => item.jobId === activeResultJobId)
    : undefined;
  const activeDescriptor = useMemo(() => {
    if (!activeHistoryItem) return null;
    const originalKind = activeHistoryItem.mediaKind === 'image' || activeHistoryItem.mediaKind === 'video' || activeHistoryItem.mediaKind === 'audio'
      ? activeHistoryItem.mediaKind
      : 'unknown';
    return describeResult({
      job: {
        id: activeHistoryItem.jobId,
        resultFileName: activeHistoryItem.outputFileName,
        resultSizeBytes: activeHistoryItem.resultSizeBytes,
        expiresAt: activeHistoryItem.expiresAt,
        resultMime: activeHistoryItem.resultMime,
        metadataAvailable: activeHistoryItem.metadataAvailable,
        strippedCount: activeHistoryItem.strippedCount,
      },
      mode: activeHistoryItem.mode,
      original: {
        file: null,
        objectUrl: activeHistoryItem.originalUrl,
        fileName: activeHistoryItem.fileName,
        sizeBytes: activeHistoryItem.originalSizeBytes,
        kind: originalKind,
      },
    });
  }, [activeHistoryItem]);

  return (
    <>
      {activeHistoryItem && (
        <ResultPanel
          variant="modal"
          surface={resultSurface}
          open={isResultModalOpen}
          onOpenChange={setIsResultModalOpen}
          descriptor={activeDescriptor!}
          title={activeHistoryItem.mode === 'transcribe' ? t('interface:home.result.transcriptResult') : t('interface:home.result.convertedPreview')}
          subtitle={activeHistoryItem.mode === 'transcribe'
            ? t('interface:home.result.transcriptSubtitle', { filename: activeHistoryItem.fileName })
            : t('interface:home.result.convertedSubtitle', { filename: activeHistoryItem.fileName })}
          downloadFileName={activeHistoryItem.outputFileName}
          offerMp3={isVocalStemJob(activeHistoryItem.aiOperation)}
          onDownload={() => handleDownload(activeHistoryItem.jobId, activeHistoryItem.outputFileName)}
          reviewSurface="result"
          seedBlob={activeHistoryItem.blob}
          onBlobLoaded={(blob) => cacheHistoryBlob(activeHistoryItem.jobId, blob)}
        />
      )}

      {/* MM148 decision 10: mm-motion-always, so the home page's animations (rotating word,
          hover floods, drag shine, Darkroom beam, counter) run even with "Reduce motion" on. */}
      <div className="mm-motion-always mx-auto flex max-w-[1600px] flex-col items-center justify-center p-4 pt-8">
        <header className="relative w-full max-w-5xl text-center mb-10" data-section="home-hero">
          <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold text-card-foreground tracking-tight">
            {t('interface:home.hero.title')}
          </h1>
          <HeroSubtitle className="mx-auto mt-4 max-w-3xl" />
          <QuotaChip busy={isLoading} className="mt-4 justify-center" />
          {/* MM148 decision 7: shown only from HOME_COUNTER_MIN (1,000) completed jobs. It
              arrives after a fetch, so it sits out of flow in the header's bottom margin
              (mb-10): the upload panel never moves when it appears (decision 9, CLS 0). */}
          <div className="pointer-events-none absolute inset-x-0 top-full flex justify-center pt-2">
            <JobsCompletedCounter variant="hero" min={HOME_COUNTER_MIN} className="pointer-events-auto" />
          </div>
        </header>

        <RecentStrip className="mx-auto mb-6 w-full max-w-5xl" section="home-recent" />

        <div className="mx-auto grid w-full max-w-[1600px] grid-cols-1 gap-6 lg:grid-cols-2" data-section="home-converter">
          {/* File Upload Section */}
          <Panel level="1" className="w-full shadow-lg" data-section="home-upload">
            <h2 className="text-xl font-semibold mb-4 flex items-center gap-2 text-card-foreground">
              <Upload className="w-5 h-5" />
              {t('interface:home.upload.title')}
            </h2>

            {!selectedFile ? (
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                data-drag-over={isDragOver ? 'true' : undefined}
                className={cn(
                  'relative flex min-h-[200px] flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center sm:p-8',
                  'transition-[background-color,border-color] duration-[var(--dur-base)] ease-[var(--ease-instrument)]',
                  isDragOver
                    ? 'border-primary/40 bg-primary/10'
                    : 'border-edge-strong hover:border-primary/60 hover:bg-surface-2/40'
                )}
              >
                {/* MM148 decision 6: Shine Border runs only while a file is over the zone. */}
                {isDragOver ? <ShineBorder className="-inset-0.5 size-auto" /> : null}
                <Upload
                  aria-hidden="true"
                  className={cn(
                    'mb-4 size-10 transition-colors duration-[var(--dur-base)] sm:size-12',
                    isDragOver ? 'text-primary' : 'text-muted-foreground'
                  )}
                />
                <p className="mb-2 text-lg font-medium text-card-foreground">
                  {t('interface:home.upload.dragDrop')}
                </p>
                <p className="mb-4 text-muted-foreground">
                  {t('interface:home.upload.orClickSelect')}
                </p>
                <InteractiveHoverButton tone="primary" onClick={() => fileInputRef.current?.click()} className="text-base font-medium" data-track="home.hero:choose-file">
                  {t('interface:home.upload.chooseFile')}
                </InteractiveHoverButton>
                <p className="num mt-4 text-xs text-muted-foreground">image · video · audio</p>
                {/* MM178: the visitor's limits and how long files are kept. The home box takes
                    video and audio, so the length cap applies; it spends an everyday job. */}
                <UploadLimitsLine className="mt-2 max-w-xl" length="media" metric="ops" />
                {/* Visually hidden but still in the a11y tree, so it needs
                    its own name — the visible button is a sibling, not a label. */}
                <input
                  ref={fileInputRef}
                  type="file"
                  onChange={handleFileSelect}
                  accept="image/*,video/*,audio/*"
                  className="hidden"
                  aria-label={t('interface:home.upload.chooseFile')}
                />
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
                  <div className="flex items-center gap-3">
                    {getFileIcon(fileType!)}
                    <div>
                      <p className="font-medium text-card-foreground">{selectedFile.name}</p>
                      <p className="num text-sm text-muted-foreground">
                        {formatFileSize(selectedFile.size)}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={clearFile}
                    className="text-muted-foreground hover:text-card-foreground transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Preview */}
                <FilePreview
                  file={selectedFile}
                  resultAvailable={conversionJob?.status === 'completed'}
                  onShowResult={() => loadResultPreview(conversionJob?.id, true)}
                />

                {/* Metadata inspector (MM11): auto for images, documents and files up to 100 MB. */}
                <HomeMetadata
                  key={fileKey(selectedFile)}
                  file={selectedFile}
                  kind={getFileType(selectedFile)}
                  uploading={isPending || isTranscribePending}
                />

              </div>
            )}

            {conversionHistory.length > 0 && (
              <div className="bg-card rounded-lg border p-4 space-y-3 mt-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-medium text-card-foreground">{t('interface:home.history.title')}</h3>
                    <p className="text-sm text-muted-foreground">
                      {t('interface:home.history.subtitle')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={clearFile}
                    className="text-sm bg-primary text-primary-foreground px-3 py-2 rounded-lg hover:bg-[var(--accent-primary-hover)] transition-colors"
                  >
                    {t('interface:home.history.newConversion')}
                  </button>
                </div>
                <div className="space-y-2">
                  {conversionHistory.map((item, index) => (
                    <div key={item.jobId} className="border border-border rounded-lg p-3">
                      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                        <div>
                          <div className="text-sm font-medium text-card-foreground flex items-center gap-2">
                            {item.mode === 'transcribe' ? <FileText className="w-6 h-6" /> : getFileIcon(item.mediaKind)}
                            <span>
                              {t('interface:home.history.itemLabel', { number: conversionHistory.length - index, filename: item.outputFileName })}
                              {item.mode === 'transcribe' && (
                                <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                                  {t('interface:home.history.transcriptBadge')}
                                </span>
                              )}
                            </span>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {item.status === 'processing'
                              ? t('interface:home.history.startedProcessing', { time: formatHistoryTime(item.startedAt) })
                              : item.status === 'completed'
                                ? t('interface:home.history.completedAt', { time: formatHistoryTime(item.completedAt || item.startedAt) })
                                : item.error || (item.mode === 'transcribe' ? t('interface:home.history.transcriptionFailed') : t('interface:home.history.conversionFailed'))}
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={item.status !== 'completed'}
                            onClick={() => loadResultPreview(item.jobId, true, 'history')}
                            className="text-sm bg-primary text-primary-foreground px-3 py-2 rounded-lg hover:bg-[var(--accent-primary-hover)] disabled:bg-surface-3 disabled:cursor-not-allowed transition-colors"
                          >
                            {t('interface:home.history.preview')}
                          </button>
                          <HistoryDownloadButton
                            jobId={item.jobId}
                            disabled={item.status !== 'completed'}
                            label={t('interface:home.history.download')}
                            preparingLabel={t('interface:resultPanel.downloadStatus.preparing')}
                            onDownload={() => void handleDownload(item.jobId, item.outputFileName)}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </Panel>

          {/* Conversion Options */}
          <Panel level="1" className="w-full max-w-4xl shadow-lg" data-section="home-options">
            <h2 id="home-options-heading" className="text-xl font-semibold mb-4 flex items-center gap-2 text-card-foreground">
              <Settings className="w-5 h-5" />
              {t(MODE_HEADING_KEY[workflowMode])}
            </h2>

            {/* The workflow switch: one segmented row per media kind. Video has five
                modes, so on a narrow panel the row wraps and each line's buttons stretch to
                fill it (no empty cells showing the 1px separator colour). */}
            {selectedFile && (fileType === 'image' || fileType === 'video' || fileType === 'audio') && (
              <div
                role="group"
                aria-labelledby="home-options-heading"
                className="mb-4 flex flex-wrap gap-px overflow-hidden rounded-lg border bg-border"
              >
                {MODE_TABS[fileType].map((mode) => {
                  const Icon = MODE_ICON[mode];
                  const active = workflowMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={active}
                      onClick={() => selectWorkflowMode(mode)}
                      data-track={`home.mode:${mode}`}
                      className={cn(
                        'flex min-h-10 flex-1 basis-34 items-center justify-center gap-2 px-3 py-2 text-center text-sm leading-tight transition-colors',
                        active ? 'bg-primary text-primary-foreground' : 'bg-background text-card-foreground hover:bg-muted',
                      )}
                    >
                      <Icon aria-hidden="true" className="size-4 shrink-0" />
                      {t(MODE_LABEL_KEY[mode])}
                    </button>
                  );
                })}
              </div>
            )}

            {selectedFile && fileType && fileType !== 'unknown' ? (
              <div className="space-y-6">
                <Suspense fallback={<FormFallback />}>
                  {workflowMode === 'document' && fileType === 'image' ? (
                    <DocumentScanPanel
                      enableReorder={false}
                      initialFiles={selectedFile ? [selectedFile] : []}
                    />
                  ) : workflowMode === 'transcode' && fileType === 'video' ? (
                    <VideoTranscodeForm file={selectedFile} />
                  ) : workflowMode === 'extract_audio' && fileType === 'video' ? (
                    <ExtractAudioPanel key={fileKey(selectedFile)} file={selectedFile} />
                  ) : workflowMode === 'compress' && fileType === 'video' ? (
                    <VideoCompressorPanel key={fileKey(selectedFile)} file={selectedFile} />
                  ) : workflowMode === 'transcribe' && (fileType === 'video' || fileType === 'audio') ? (
                    <TranscribeForm
                      mediaKind={fileType}
                      isLoading={isLoading}
                      onSubmit={handleTranscribe}
                    />
                  ) : (
                    <>
                      {fileType === 'image' && (
                        <ImageConversionForm
                          onSubmit={handleConvert}
                          isLoading={isLoading}
                          imageUrl={originalImageUrl || undefined}
                          file={selectedFile || undefined}
                        />
                      )}
                      {fileType === 'video' && (
                        <VideoConversionForm
                          onSubmit={handleConvert}
                          isLoading={isLoading}
                          videoUrl={selectedFile ? URL.createObjectURL(selectedFile) : undefined}
                        />
                      )}
                      {fileType === 'audio' && (
                        <AudioConversionForm
                          onSubmit={handleConvert}
                          isLoading={isLoading}
                          audioUrl={selectedFileUrl}
                          fileName={selectedFile?.name}
                          fileType={selectedFile?.type}
                        />
                      )}
                    </>
                  )}
                </Suspense>

                {/* Download Button (the convert/transcribe job; the other modes' panels show their own result) */}
                {usesHomeJob && conversionJob?.status === 'completed' && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => void handleDownload()}
                      data-track="home.result:download"
                      data-track-via="download_started"
                      disabled={mainDownloadStatus.phase === 'preparing'}
                      aria-busy={mainDownloadStatus.phase === 'preparing' || undefined}
                      className="w-full bg-success text-success-foreground py-3 px-6 rounded-lg hover:bg-success/90 transition-colors flex items-center justify-center gap-2 disabled:cursor-wait disabled:opacity-80"
                    >
                      {mainDownloadStatus.phase === 'preparing' ? (
                        <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin motion-reduce:animate-none" />
                      ) : (
                        <Download aria-hidden="true" className="w-4 h-4" />
                      )}
                      {mainDownloadStatus.phase === 'preparing'
                        ? t('interface:resultPanel.downloadStatus.preparing')
                        : t('interface:home.download.downloadAs', { filename: getConvertedFilename() })}
                    </button>
                    {mainDownloadStatus.phase === 'started' || mainDownloadStatus.phase === 'failed' ? (
                      <DownloadStatusLine
                        status={mainDownloadStatus}
                        onRetry={() => void handleDownload()}
                        className="justify-center text-center"
                      />
                    ) : (
                      <p className="text-xs text-muted-foreground text-center">
                        {t('interface:home.download.fileWillBeDownloaded', { filename: getConvertedFilename() })}
                      </p>
                    )}
                  </div>
                )}

                {/* Progress Display */}
                {(isPending || isTranscribePending) && (fileType === 'video' || workflowMode === 'transcribe') && (
                  <ProcessingIndicator
                    value={activeProgress > 0 ? activeProgress : undefined}
                    label={uploadPhaseLabel}
                  />
                )}

                {usesHomeJob && isLoading && conversionJob?.progress && (
                  <ProcessingIndicator
                    value={conversionJob.progress}
                    showValue={false}
                    label={t('interface:home.progress.percentComplete', { percent: conversionJob.progress })}
                  />
                )}

                {usesHomeJob && conversionJob?.status === 'failed' && (
                  <div className="space-y-2">
                    <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4">
                      <p className="text-destructive">
                        {t('interface:home.progress.conversionFailed')}
                      </p>
                    </div>
                    <FailedJobFeedback jobId={conversionJob.id} />
                  </div>
                )}
              </div>
            ) : selectedFile ? (
              <div className="text-center py-8">
                <p className="text-muted-foreground">
                  {t('interface:home.upload.unsupportedFile')}
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div>
                  <h3 className="font-semibold text-card-foreground mb-2">{t('interface:home.gettingStarted.title')}</h3>
                  <ol className="space-y-3">
                    <li className="flex gap-3">
                      <span className="shrink-0 w-7 h-7 rounded-full bg-primary/10 text-primary font-semibold flex items-center justify-center text-sm">1</span>
                      <div>
                        <p className="font-medium text-card-foreground">{t('interface:home.gettingStarted.step1.title')}</p>
                        <p className="text-sm text-muted-foreground">
                          <Trans i18nKey="interface:home.gettingStarted.step1.body" components={{ em: <em /> }} />
                        </p>
                      </div>
                    </li>
                    <li className="flex gap-3">
                      <span className="shrink-0 w-7 h-7 rounded-full bg-data/10 text-data font-semibold flex items-center justify-center text-sm">2</span>
                      <div>
                        <p className="font-medium text-card-foreground">{t('interface:home.gettingStarted.step2.title')}</p>
                        <p className="text-sm text-muted-foreground">
                          <Trans i18nKey="interface:home.gettingStarted.step2.body" components={{ em: <em /> }} />
                        </p>
                      </div>
                    </li>
                    <li className="flex gap-3">
                      <span className="shrink-0 w-7 h-7 rounded-full bg-premium/10 text-premium font-semibold flex items-center justify-center text-sm">3</span>
                      <div>
                        <p className="font-medium text-card-foreground">{t('interface:home.gettingStarted.step3.title')}</p>
                        <p className="text-sm text-muted-foreground">
                          <Trans i18nKey="interface:home.gettingStarted.step3.body" components={{ em: <em /> }} />
                        </p>
                      </div>
                    </li>
                    <li className="flex gap-3">
                      <span className="shrink-0 w-7 h-7 rounded-full bg-premium/10 dark:bg-premium/60 text-premium dark:text-premium font-semibold flex items-center justify-center text-sm">4</span>
                      <div>
                        <p className="font-medium text-card-foreground">{t('interface:home.gettingStarted.step4.title')}</p>
                        <p className="text-sm text-muted-foreground">
                          <Trans i18nKey="interface:home.gettingStarted.step4.body" components={{ em: <em /> }} />
                        </p>
                      </div>
                    </li>
                  </ol>
                </div>

                <div className="border border-primary/30 bg-primary/10 rounded-lg p-4">
                  <div className="flex items-start gap-3">
                    <Sparkles className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                    <div>
                      <p className="font-medium text-card-foreground">{t('interface:home.localAi.title')}</p>
                      <p className="text-sm text-muted-foreground mt-1">
                        {t('interface:home.localAi.body')}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="border border-border rounded-lg p-4">
                  <div className="flex items-start gap-3">
                    <BookOpen className="w-5 h-5 text-data mt-0.5 shrink-0" />
                    <div>
                      <p className="font-medium text-card-foreground">{t('interface:home.notSure.title')}</p>
                      <p className="text-sm text-muted-foreground mt-1">
                        {t('interface:home.notSure.body')}
                      </p>
                      <InteractiveHoverLink href={localized('/tutorials')} tone="primary" className="mt-3 px-4" data-track="home.hero:browse-tutorials">
                        {t('interface:home.notSure.cta')}
                      </InteractiveHoverLink>
                    </div>
                  </div>
                </div>

                <div className="border border-border rounded-lg p-4">
                  <div className="flex items-start gap-3">
                    <HelpCircle className="w-5 h-5 text-premium mt-0.5 shrink-0" />
                    <div>
                      <p className="font-medium text-card-foreground">{t('interface:home.howItWorks.title')}</p>
                      <p className="text-sm text-muted-foreground mt-1">
                        {t('interface:home.howItWorks.body')}
                      </p>
                      <InteractiveHoverLink href={localized('/how-it-works')} tone="quiet" className="mt-3 px-4" data-track="home.hero:how-it-works">
                        {t('interface:home.howItWorks.cta')}
                      </InteractiveHoverLink>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </Panel>
        </div>

        {/* Progress Bar */}
        {conversionJob?.status === 'processing' && (
          <div className="mt-6 bg-card rounded-xl shadow-lg p-6 border">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-card-foreground">{t('interface:home.progress.converting')}</span>
              <span className="text-sm text-muted-foreground">
                {conversionJob.progress || 0}%
              </span>
            </div>
            <div className="w-full bg-muted rounded-full h-2">
              <div
                className="bg-primary h-2 rounded-full transition-all duration-300"
                style={{ width: `${conversionJob.progress || 0}%` }}
              />
            </div>
          </div>
        )}

        {/* MM85: the converter comes first on every viewport; the popular chips and
            the Darkroom card follow it rather than pushing it below the fold. */}
        <p className="mt-8 text-sm font-medium text-muted-foreground">{t('interface:home.hero.popularLabel')}</p>
        {/* MM88: 44px chips. On a phone they are one horizontally scrolling row
            (bleeding to the screen edges) instead of three or four wrapped rows of
            44px; from `sm` they wrap and centre. Only this row scrolls, never the page. */}
        <nav aria-label={t('accessibility:home.popularTools')} data-section="home-tool-chips" className="-mx-4 mt-3 flex w-[calc(100%+2rem)] max-w-5xl flex-nowrap items-center justify-start gap-2 overflow-x-auto px-4 pb-1 text-sm sm:mx-auto sm:w-full sm:flex-wrap sm:justify-center sm:overflow-visible sm:px-0 sm:pb-0">
          <InteractiveHoverLink href={localized('/tools')} tone="primary" className="shrink-0 rounded-full px-5 font-medium" data-track="home.hero:all-tools">{t('interface:home.hero.allTools')}</InteractiveHoverLink>
          <QuietChip href={localized('/tools/remove-exif-metadata')} track="remove-exif-metadata">{t('interface:home.hero.removeExif')}</QuietChip>
          <QuietChip href={localized('/tools/compress-video')} track="compress-video">{t('interface:home.hero.compressVideo')}</QuietChip>
          <QuietChip href={localized('/tools/transcribe-video')} track="transcribe-video">{t('interface:home.hero.transcribeVideo')}</QuietChip>
          <QuietChip href={localized('/tools/transcode-to-hls')} track="transcode-to-hls">{t('interface:home.hero.transcodeHls')}</QuietChip>
          {/* Review-visible chips link only to review-allowlisted tool pages. */}
          <QuietChip href={localized('/tools/compress-image')} track="compress-image">{t('interface:home.hero.compressImage')}</QuietChip>
          <QuietChip href={localized('/tools/image-resizer')} track="image-resizer">{t('interface:home.hero.resizeImage')}</QuietChip>
          <QuietChip href={localized('/tools/extract-audio-from-video')} track="extract-audio-from-video">{t('interface:home.hero.extractAudio')}</QuietChip>
        </nav>

        {/* Content Studio call-to-action: MM148's one focal moment (Backlight, teal Border
            Beam, Magic Card spotlight). MM194: AI video restoration's quiet card sits beside
            it (stacked on a phone, one row from lg), the same height. */}
        {featureCard ? (
          <div className="mt-8 mb-8 grid w-full max-w-5xl grid-cols-1 gap-6 lg:grid-cols-2" data-testid="home-feature-cards">
            <DarkroomCtaCard className="w-full" stretch />
            {featureCard}
          </div>
        ) : (
          <DarkroomCtaCard />
        )}
      </div>
    </>
  );
};

export default FileConverterApp;
