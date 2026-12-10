'use client';

import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { Download, Link2, Loader2, RotateCcw } from 'lucide-react';
import { MetadataStrip } from '@/components/metadata/metadata-strip';
import { ReviewPromptStrip } from '@/components/reviews/review-prompt-strip';
import { ResultFeedbackLine } from '@/components/feedback/result-feedback-line';
import type { AutoReviewSurface } from '@/lib/reviews/api';
import { useDownloadMoment } from '@/lib/reviews/pageGuard';
import { QueueLine } from './queue-line';
import { DownloadStatusLine } from './download-status';
import { Mp3DownloadAction } from './mp3-download-action';
import { canDownloadAsMp3 } from '@/lib/results/mp3Download';
import { ConfirmDialog } from '@/components/account/confirm-dialog';
import { useShareAction, type ShareMessages } from '@/components/share/use-share-action';
import { isShareable } from '@/lib/share/shareApi';
import { Panel } from '@/components/darkroom/panel';
import { PHOTO_BRAND } from '@/lib/photo/brand';
import { Segmented } from '@/components/darkroom/segmented';
import { Stat } from '@/components/darkroom/stat';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useLocalization } from '@/i18n/useLocalization';
import { EVENTS, useToolAnalytics } from '@/lib/analytics';
import type { PropsFor } from '@/lib/analytics/events';
import type { ResultDescriptor, ResultKind } from '@/lib/results/describe';
import { useAuth } from '@/lib/auth/AuthProvider';
import { localHistory } from '@/lib/history/localHistory';
import { makeThumbnail, thumbnailable } from '@/lib/history/thumbnail';
import { useResultBlob } from '@/lib/results/useResultBlob';
import { useResultDownload } from '@/lib/results/useResultDownload';
import { isDownloadGuarded } from '@/lib/results/downloadController';
import { summarizeSize, summarizeTarget } from '@/lib/results/sizeSummary';
import { formatDecimalSize } from '@/lib/compressPresets';
import { cn } from '@/lib/utils';
import { compareFor, readCompareMode, writeCompareMode, type CompareMode as CompareViewMode } from './compare';
import { resetResultAnalyticsForTests, useResultAnalytics, type ResultSurface } from './result-analytics';
import { viewerFor } from './viewers';
import { KIND_ICONS } from './viewers/unknown-viewer';

/**
 * Comparison modes. `toggle` on its own is the plain Original/Result switch; the rest come
 * from the compare registry (components/results/compare) per kind.
 */
export type CompareMode = CompareViewMode;

const ALL_COMPARE_MODES: CompareMode[] = ['wipe', 'side_by_side', 'toggle', 'ab'];

export interface ResultPanelProps {
  /** From `describe()`. The panel is a pure function of this plus the props below. */
  descriptor: ResultDescriptor;
  /** `inline` renders in the page; `modal` wraps the same body in a Radix Dialog. */
  variant?: 'inline' | 'modal';
  /** Modal only: controlled open state. Inline panels ignore it. */
  open?: boolean;
  /** Modal only: called when the dialog asks to close (Esc, overlay, X). */
  onOpenChange?: (open: boolean) => void;
  /** Heading override; defaults to the result file name. */
  title?: ReactNode;
  /** Line under the heading (modal description); defaults to the kind label. */
  subtitle?: ReactNode;
  /** Name the file is saved under; defaults to `descriptor.fileName`. */
  downloadFileName?: string;
  /** Replaces the "Download" label (the embedded panel names the file). */
  downloadLabel?: string;
  /** Replaces the default blob download entirely (rare; the default is analytics-correct). */
  onDownload?: () => void | Promise<void>;
  /** Fired after the default download saved a file (the upgrade nudge hooks in here). */
  onDownloaded?: () => void;
  /**
   * MM81: offer "Download as MP3" next to Download when the result is a WAV (vocal stems made
   * before stems followed the input format). Only the owner's panel; shared pages never show it.
   */
  offerMp3?: boolean;
  /**
   * MM97: offer "Open in {{brand}}" on image results (the photo editor), linking to
   * `/photo/new?from=<jobId>`. Default on for `image` descriptors, never on the read-only
   * share rendering or a tokenised `sourceUrl`.
   */
  offerPhotoEditor?: boolean;
  /** Shows a "Run another" action. */
  onRunAnother?: () => void;
  /** Comparison modes offered when `descriptor.original` exists. */
  compareModes?: CompareMode[];
  /** Fired when the visitor picks a compare mode (the panel already reports `result_compare_used`). */
  onCompareModeChange?: (kind: ResultKind, mode: CompareMode) => void;
  /** Target fps of the result when known (frame interpolation); shown as "target" in video compare. */
  targetFps?: number | null;
  /** Which side opens first. Default `result`. */
  initialView?: 'original' | 'result';
  /** Bytes the caller already holds; used instead of a fetch the first time. */
  seedBlob?: Blob | null;
  /** Called once with the loaded result bytes (home caches them per history entry). */
  onBlobLoaded?: (blob: Blob) => void;
  /**
   * Replaces the viewer slot for the result side. For callers that own a richer view the
   * registry does not have yet (home's transcript view until MM03). Original/Result toggle
   * is hidden while it is set.
   */
  viewerOverride?: ReactNode;
  /** Set false on surfaces that must not count a `result_previewed` (history prefetch). */
  trackPreview?: boolean;
  /** Which surface mounts the panel; rides on `result_viewed` and `result_download_clicked`. Default `tool_page`. */
  surface?: ResultSurface;
  /** Set false when the caller renders its own metadata block (the EXIF page). Default true. */
  metadataStrip?: boolean;
  /**
   * MM29: remember this job in the browser's Recent list. Default true; surfaces that reopen
   * stored jobs (`surface="history"`) never record, whatever this says.
   */
  recordHistory?: boolean;
  /**
   * MM32: the public `/r/[token]` rendering. No "Run another", no Compare, no Share, no
   * metadata strip, and no history recording; keeps the viewers and Download.
   */
  readOnly?: boolean;
  /**
   * MM151: the review ask's surface. When set, the review strip (design REVIEWS.md §4.1) may
   * open under the actions after a download or a copied share link, for an eligible account.
   * Never on `readOnly` or a `history` / `shared` surface, whatever this says.
   */
  reviewSurface?: AutoReviewSurface;
  /**
   * MM166: the private tool feedback line ("How did this turn out? 👍 👎", design
   * TOOL_FEEDBACK.md §3.1) under the actions, on every fresh result. Default on; it follows
   * `reviewSurface` for its API surface (`result`, or an editor export's) and never renders
   * on `readOnly` or a `history` / `shared` surface, whatever this says.
   */
  feedback?: boolean;
  className?: string;
}

const previewKindOf = (kind: ResultKind): NonNullable<PropsFor<'result_previewed'>['preview_kind']> => {
  switch (kind) {
    case 'image':
    case 'gif':
      return 'image';
    case 'video':
      return 'video';
    case 'audio':
      return 'audio';
    case 'transcript':
    case 'captions':
      return 'text';
    case 'summary':
      return 'document';
    default:
      return 'other';
  }
};

/** `result_previewed` fires once per JOB for the page's lifetime, whichever surface opens it. */
const previewed = new Set<string>();
export function resetPreviewedForTests(): void {
  previewed.clear();
  resetResultAnalyticsForTests();
  recorded.clear();
  thumbnailed.clear();
}

/** MM29: jobs already written to the Recent list this page load (the store is idempotent too). */
const recorded = new Set<string>();
const thumbnailed = new Set<string>();
const DAY_MS = 86_400_000;

const whenIdle = (fn: () => void) => {
  const w = globalThis as { requestIdleCallback?: (cb: () => void) => number };
  if (typeof w.requestIdleCallback === 'function') w.requestIdleCallback(fn);
  else setTimeout(fn, 200);
};

/**
 * Writes a completed job's metadata (never the bytes) to the guest history on first mount, then
 * adds a thumbnail off the critical path once the bytes happen to be loaded.
 */
function useRecordHistory(
  descriptor: ResultDescriptor,
  toolSlug: string | null,
  blob: Blob | null,
  enabled: boolean,
): void {
  const { jobId, kind, fileName, sizeBytes, expiresAt } = descriptor;
  useEffect(() => {
    if (!enabled || recorded.has(jobId)) return;
    recorded.add(jobId);
    const createdAt = Date.now();
    const parsed = expiresAt ? Date.parse(expiresAt) : NaN;
    void localHistory.add({
      jobId,
      tool: toolSlug || 'converter',
      kind,
      fileName,
      sizeBytes,
      createdAt,
      // Guests' results are kept 24 h; use the server's own deadline when it sent one.
      expiresAt: Number.isFinite(parsed) ? parsed : createdAt + DAY_MS,
    });
  }, [enabled, jobId, kind, fileName, sizeBytes, expiresAt, toolSlug]);
  useEffect(() => {
    if (!enabled || !blob || !thumbnailable(kind) || thumbnailed.has(jobId)) return;
    thumbnailed.add(jobId);
    whenIdle(() => {
      void makeThumbnail(blob, kind).then((thumbnail) => {
        if (!thumbnail) return;
        const parsed = expiresAt ? Date.parse(expiresAt) : NaN;
        const createdAt = Date.now();
        return localHistory.add({
          jobId,
          tool: toolSlug || 'converter',
          kind,
          fileName,
          sizeBytes,
          createdAt,
          expiresAt: Number.isFinite(parsed) ? parsed : createdAt + DAY_MS,
          thumbnail,
        });
      });
    });
  }, [enabled, blob, kind, jobId, fileName, sizeBytes, expiresAt, toolSlug]);
}

/** Kinds where an Original/Result comparison means something. */
const COMPARABLE: ReadonlySet<ResultKind> = new Set<ResultKind>(['image', 'gif', 'video', 'audio']);

/** An object URL for the original file, made once and revoked on change/unmount. */
function useOriginalUrl(original: ResultDescriptor['original'], enabled: boolean): string | null {
  const [made, setMade] = useState<{ file: File; url: string } | null>(null);
  const file = original?.file ?? null;
  const supplied = original?.objectUrl ?? null;
  useEffect(() => {
    if (!enabled || supplied || !file) return;
    const url = URL.createObjectURL(file);
    setMade({ file, url });
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [enabled, file, supplied]);
  // `made` can briefly hold a revoked URL for a previous file; only trust the current one.
  return supplied ?? (enabled && file && made?.file === file ? made.url : null);
}

export function ResultPanel(props: ResultPanelProps) {
  const { variant = 'inline', open = true, onOpenChange } = props;
  if (variant === 'modal') {
    return <ResultPanelModal {...props} open={open} onOpenChange={onOpenChange} />;
  }
  return <ResultPanelBody {...props} active />;
}

function ResultPanelModal(props: ResultPanelProps) {
  const { t } = useLocalization(['interface']);
  const { open, onOpenChange, descriptor, title, subtitle } = props;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto p-0 sm:max-w-5xl"
      >
        <DialogTitle className="sr-only">{title ?? descriptor.fileName}</DialogTitle>
        <DialogDescription className="sr-only">{subtitle ?? t('resultPanel.kind.' + descriptor.kind)}</DialogDescription>
        <ResultPanelBody {...props} active={!!open} bare />
      </DialogContent>
    </Dialog>
  );
}

interface BodyProps extends ResultPanelProps {
  /** False while a modal is closed: nothing is fetched or counted. */
  active: boolean;
  /** Inside a dialog the dialog is the chrome, so no Panel frame. */
  bare?: boolean;
}

function ResultPanelBody({
  descriptor,
  title,
  subtitle,
  downloadFileName,
  downloadLabel,
  onDownload,
  onDownloaded,
  offerMp3 = false,
  offerPhotoEditor = true,
  onRunAnother,
  compareModes = ALL_COMPARE_MODES,
  onCompareModeChange,
  targetFps,
  initialView = 'result',
  seedBlob,
  onBlobLoaded,
  viewerOverride,
  trackPreview = true,
  surface = 'tool_page',
  metadataStrip = true,
  recordHistory = true,
  readOnly = false,
  reviewSurface,
  feedback = true,
  className,
  active,
  bare = false,
}: BodyProps) {
  const { t, formatFileSize, formatNumber, formatDate, formatTime } = useLocalization(['interface']);
  const { track, toolSlug } = useToolAnalytics();
  const groupName = useId();
  // Keyed by job so a new job starts on its own first view without an effect.
  const [viewState, setViewState] = useState({ jobId: descriptor.jobId, view: initialView });
  const view = viewState.jobId === descriptor.jobId ? viewState.view : initialView;
  const setView = (next: 'original' | 'result') => setViewState({ jobId: descriptor.jobId, view: next });

  const canCompare =
    !readOnly &&
    !viewerOverride &&
    !!descriptor.original &&
    COMPARABLE.has(descriptor.kind) &&
    COMPARABLE.has(descriptor.original.kind);
  // A registered compare view (image/video/audio) replaces the plain Original/Result toggle.
  const compareEntry = canCompare && (descriptor.original?.file || descriptor.original?.objectUrl) ? compareFor(descriptor.kind) : undefined;
  const entryModes = compareEntry && compareEntry.originals.includes(descriptor.original!.kind)
    ? compareEntry.modes.filter((m) => compareModes.includes(m))
    : [];
  const [modeState, setModeState] = useState<Partial<Record<ResultKind, CompareMode>>>({});
  const compareMode: CompareMode | null =
    compareEntry && entryModes.length > 0
      ? (modeState[descriptor.kind] && entryModes.includes(modeState[descriptor.kind]!)
          ? modeState[descriptor.kind]!
          : (() => {
              const remembered = readCompareMode(descriptor.kind, compareEntry);
              return entryModes.includes(remembered) ? remembered : entryModes[0];
            })())
      : null;
  const legacyToggle = canCompare && compareMode === null && compareModes.includes('toggle');
  const analytics = useResultAnalytics({
    jobId: descriptor.jobId,
    kind: descriptor.kind,
    surface,
    hasOriginal: !!descriptor.original,
  });
  const setCompareMode = (next: CompareMode) => {
    setModeState((s) => ({ ...s, [descriptor.kind]: next }));
    writeCompareMode(descriptor.kind, next);
    analytics.onCompare(next);
    onCompareModeChange?.(descriptor.kind, next);
  };
  const shown: 'original' | 'result' = legacyToggle ? view : 'result';

  // `result_previewed`: the visitor was shown the result. Once per job.
  useEffect(() => {
    if (!active || readOnly || !trackPreview || previewed.has(descriptor.jobId)) return;
    previewed.add(descriptor.jobId);
    track(
      EVENTS.RESULT_PREVIEWED,
      { job_id: descriptor.jobId, preview_kind: previewKindOf(descriptor.kind) },
      { job_id: descriptor.jobId },
    );
  }, [active, readOnly, descriptor.jobId, descriptor.kind, track, trackPreview]);

  // `result_viewed`: the viewer is on screen (an open modal, an inline panel). Once per job.
  const { onViewed } = analytics;
  useEffect(() => {
    // A shared page's job id is a placeholder, not a job: it must not pollute result_viewed.
    if (active && !readOnly) onViewed();
  }, [active, readOnly, descriptor.jobId, onViewed]);

  // A shared transcript or summary has no owner API to read from: it gets the file card (and Download).
  const resultViewer =
    descriptor.sourceUrl && (descriptor.kind === 'transcript' || descriptor.kind === 'summary')
      ? viewerFor('unknown')
      : viewerFor(descriptor.kind);
  const wantsBytes = active && !viewerOverride && shown === 'result' && resultViewer.needsBlob;
  const blobState = useResultBlob(descriptor, { enabled: wantsBytes, seedBlob });
  const loadedBlob = blobState.blob;
  useEffect(() => {
    if (loadedBlob && onBlobLoaded) onBlobLoaded(loadedBlob);
    // onBlobLoaded is a callback the caller may recreate every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedBlob]);

  // The upsert merges, so the thumbnail pass after the first write never duplicates the entry.
  // A re-created createdAt on the thumbnail write is harmless: add() keeps the existing row's other fields.
  // Signed-in accounts have server history (and the sign-in handover clears the browser copy), so
  // only guests record. Wait out the identity check: a returning member must not leave a stray entry.
  const auth = useAuth();
  const isGuest = !auth || (!auth.loading && !auth.user);
  useRecordHistory(descriptor, toolSlug, loadedBlob ?? seedBlob ?? null, active && isGuest && recordHistory && !readOnly && surface !== 'history');

  const originalUrl = useOriginalUrl(descriptor.original, active && (legacyToggle || compareMode !== null));
  const saveName = downloadFileName ?? descriptor.fileName;
  const { download, isDownloading, status: downloadStatus } = useResultDownload({
    jobId: descriptor.jobId,
    fileName: saveName,
    cachedBlob: loadedBlob ?? seedBlob,
    sizeBytes: descriptor.sizeBytes,
    onDownloaded,
  });
  const { onDownload: trackDownloadClick } = analytics;
  const handleDownload = useCallback(() => {
    // The click is reported only when the download will actually run: a repeat click that the
    // shared controller's guard ignores (preparing, or just started) is not a second click-through.
    // The guard applies only when the click goes through that controller: a custom onDownload and
    // a shared result's public link bypass it, so its state says nothing about them.
    const guarded = !onDownload && !descriptor.sourceUrl && isDownloadGuarded(descriptor.jobId);
    if (!readOnly && !guarded) trackDownloadClick();
    if (onDownload) return void Promise.resolve(onDownload());
    // MM32: a shared result downloads from its public attachment URL, not the owner route.
    if (descriptor.sourceUrl) {
      const a = document.createElement('a');
      a.href = descriptor.downloadUrl;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    return void download();
  }, [descriptor.downloadUrl, descriptor.jobId, descriptor.sourceUrl, download, onDownload, readOnly, trackDownloadClick]);

  // MM32 share: only the owner's panel, only for kinds the API will accept.
  const shareable = !readOnly && !descriptor.sourceUrl && isShareable(descriptor.kind, toolSlug);
  const shareMessages = useMemo<ShareMessages>(
    () => ({
      copied: (when) => t('share.copied', { when }),
      copyManually: (url) => t('share.copyManually', { url }),
      notAllowed: t('share.notAllowed'),
      expired: t('share.expired'),
      limit: t('share.limitBody'),
      signIn: t('share.signIn'),
      failed: t('share.failed'),
      revoked: () => t('share.revoked'),
      revokeNone: t('share.revokeNone'),
      revokeFailed: t('share.revokeFailed'),
    }),
    [t],
  );
  const formatExpiry = useCallback(
    (iso: string) => {
      const when = new Date(iso);
      return Number.isNaN(when.getTime()) ? '' : `${formatDate(when)} ${formatTime(when, { hour: 'numeric', minute: '2-digit' })}`;
    },
    [formatDate, formatTime],
  );
  // MM151: the review ask opens on the result's moment: a download, or a copied share link.
  const [shareCopiedFor, setShareCopiedFor] = useState<string | null>(null);
  const onShareCopied = useCallback(() => setShareCopiedFor(descriptor.jobId), [descriptor.jobId]);
  const downloadMoment = useDownloadMoment(reviewSurface ? descriptor.jobId : null);
  const reviewMoment = downloadMoment || shareCopiedFor === descriptor.jobId;
  // MM166: the review strip replaces the feedback line on the result it opens for.
  const [stripShownFor, setStripShownFor] = useState<string | null>(null);
  const onStripShown = useCallback(() => setStripShownFor(descriptor.jobId), [descriptor.jobId]);
  const shareAction = useShareAction({
    jobId: descriptor.jobId,
    kind: descriptor.kind,
    source: surface === 'history' ? 'history' : 'result_panel',
    messages: shareMessages,
    formatExpiry,
    onCopied: onShareCopied,
  });

  const KindIcon = KIND_ICONS[descriptor.kind];
  const expires = useMemo(() => {
    if (!descriptor.expiresAt) return null;
    const when = new Date(descriptor.expiresAt);
    if (Number.isNaN(when.getTime())) return null;
    return `${formatDate(when)} ${formatTime(when, { hour: 'numeric', minute: '2-digit' })}`;
  }, [descriptor.expiresAt, formatDate, formatTime]);

  const original = descriptor.original;
  // MM182: the result's size is the job's (every standard job reports it), else the bytes the
  // page already loaded for the viewer (older jobs, an API that does not send it yet); a result
  // the page never fetched (file card, inline-streamed video) has none to show.
  const resultSizeBytes = descriptor.sizeBytes ?? loadedBlob?.size ?? seedBlob?.size ?? undefined;
  const originalSizeBytes = original?.file?.size ?? original?.sizeBytes;
  const sizeSummary = summarizeSize({ before: originalSizeBytes, after: resultSizeBytes, compression: descriptor.compression });
  let sizeText: string | null = null;
  if (sizeSummary?.key === 'resultOnly') {
    sizeText = formatFileSize(sizeSummary.after);
  } else if (sizeSummary) {
    const before = formatFileSize(sizeSummary.before);
    const after = formatFileSize(sizeSummary.after);
    sizeText =
      sizeSummary.key === 'smaller'
        ? t('resultPanel.sizeSummary.smaller', {
            before,
            after,
            percent: formatNumber((sizeSummary.savedPercent ?? 0) / 100, { style: 'percent', maximumFractionDigits: 0 }),
          })
        : t(`resultPanel.sizeSummary.${sizeSummary.key}`, { before, after });
  }
  const sizeHint = sizeSummary && sizeSummary.key !== 'resultOnly' && sizeSummary.lowerQualityHint;
  // MM185: a compress-to-a-target job adds "Target 10 MB, result 9.6 MB" (decimal megabytes, the
  // unit the target was asked in, so the two numbers compare at a glance).
  const targetSummary = summarizeTarget({ target: descriptor.targetBytes, after: resultSizeBytes });
  const targetText = targetSummary
    ? t('resultPanel.sizeSummary.target', { target: formatDecimalSize(targetSummary.target, formatNumber, t), after: formatDecimalSize(targetSummary.after, formatNumber, t) })
    : null;
  const sideDescriptor =
    shown === 'original' && original
      ? { kind: original.kind, fileName: original.file?.name ?? original.fileName ?? descriptor.fileName, mime: original.file?.type || original.mime || 'application/octet-stream', sizeBytes: original.file?.size }
      : { kind: descriptor.kind, fileName: descriptor.fileName, mime: descriptor.mime, sizeBytes: resultSizeBytes };
  const sideEntry = shown === 'original' ? viewerFor(sideDescriptor.kind) : resultViewer;
  const Viewer = sideEntry.component;

  let stage: ReactNode;
  if (viewerOverride) {
    stage = viewerOverride;
  } else if (shown === 'original' && !originalUrl) {
    stage = <p className="text-muted-foreground">{t('resultPanel.loading')}</p>;
  } else if (shown === 'result' && sideEntry.needsBlob && blobState.status === 'error') {
    stage = (
      <div role="alert" className="space-y-3 text-center">
        <p className="text-destructive">{blobState.error?.message ?? t('resultPanel.loadFailed')}</p>
        <button
          type="button"
          onClick={blobState.retry}
          className="rounded-lg bg-primary px-4 py-2 text-primary-foreground transition-colors hover:bg-[var(--accent-primary-hover)]"
        >
          {t('resultPanel.retry')}
        </button>
      </div>
    );
  } else if (shown === 'result' && sideEntry.needsBlob && blobState.status !== 'ready') {
    stage = (
      <p role="status" className="flex items-center gap-2 text-muted-foreground">
        <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
        {t('resultPanel.loading')}
      </p>
    );
  } else if (compareEntry && compareMode !== null && (!originalUrl || !blobState.url)) {
    stage = <p className="text-muted-foreground">{t('resultPanel.loading')}</p>;
  } else if (compareEntry && compareMode !== null && originalUrl && blobState.url) {
    const CompareView = compareEntry.component;
    stage = (
      <CompareView
        mode={compareMode}
        descriptor={descriptor}
        targetFps={targetFps}
        original={{
          src: originalUrl,
          fileName: descriptor.original?.file?.name ?? descriptor.original?.fileName ?? descriptor.fileName,
          mime: descriptor.original?.file?.type || descriptor.original?.mime || 'application/octet-stream',
          sizeBytes: originalSizeBytes,
        }}
        result={{ src: blobState.url, fileName: descriptor.fileName, mime: descriptor.mime, sizeBytes: resultSizeBytes }}
      />
    );
  } else {
    stage = (
      <Viewer
        role={shown}
        kind={sideDescriptor.kind}
        src={shown === 'original' ? originalUrl : blobState.url}
        blob={shown === 'original' ? null : blobState.blob}
        fileName={sideDescriptor.fileName}
        mime={sideDescriptor.mime}
        sizeBytes={sideDescriptor.sizeBytes}
        descriptor={descriptor}
        onEntryOpen={analytics.onArchiveEntry}
        onRungSelect={analytics.onRung}
        onSeek={analytics.onSeek}
      />
    );
  }

  const body = (
    <div className={cn('flex flex-col gap-4', bare && 'p-4 sm:p-6', className)} data-kind={descriptor.kind} data-view={shown} data-section="tool-result">
      <header className="flex flex-wrap items-start justify-between gap-3 pr-8">
        <div className="flex min-w-0 items-center gap-3">
          <KindIcon aria-hidden={true} className="size-6 shrink-0 text-data" />
          <div className="min-w-0">
            <h3 className="truncate text-lg font-semibold text-foreground">{title ?? descriptor.fileName}</h3>
            <p className="text-sm text-muted-foreground">{subtitle ?? t(`resultPanel.kind.${descriptor.kind}`)}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          {sizeText && (
            <Stat
              label={t('resultPanel.size')}
              value={sizeText}
              wrap
              accent={sizeSummary?.key !== 'resultOnly' && sizeSummary?.emphasis ? 'data' : 'default'}
              data-testid="result-size"
              data-size-summary={sizeSummary?.key}
            />
          )}
          {expires && <Stat label={t('resultPanel.keepsUntil')} value={expires} />}
        </div>
        {targetText && (
          <p className="basis-full text-sm font-medium text-data" data-testid="result-target" data-target-met={targetSummary?.met ? 'true' : 'false'}>
            {targetText}
          </p>
        )}
        {sizeHint && !targetText && (
          <p className="basis-full text-sm text-muted-foreground" data-testid="result-size-hint">
            {t('resultPanel.sizeSummary.lowerQuality')}
          </p>
        )}
      </header>

      <div
        className="flex min-h-40 items-center justify-center rounded-lg bg-surface-0/40 p-3"
        data-testid="result-stage"
        data-section="tool-result-viewer"
      >
        {stage}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleDownload}
          data-track="tool.download"
          data-track-via={readOnly ? undefined : 'result_download_clicked'}
          disabled={isDownloading}
          aria-busy={isDownloading || undefined}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-success px-5 py-2 font-medium text-success-foreground transition-colors hover:bg-success/90 disabled:cursor-wait disabled:opacity-80"
        >
          {isDownloading ? (
            <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
          ) : (
            <Download aria-hidden="true" className="size-4" />
          )}
          {isDownloading ? t('resultPanel.downloadStatus.preparing') : (downloadLabel ?? t('resultPanel.download'))}
        </button>
        {offerMp3 && !readOnly && !descriptor.sourceUrl && canDownloadAsMp3(saveName) && (
          <Mp3DownloadAction jobId={descriptor.jobId} fileName={saveName} />
        )}
        {offerPhotoEditor && !readOnly && !descriptor.sourceUrl && descriptor.kind === 'image' && (
          <a
            href={`/photo/new?from=${encodeURIComponent(descriptor.jobId)}`}
            data-testid="open-in-photo-editor"
            data-track="tool.result:open-in-aperture"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-control px-4 py-2 font-medium text-foreground transition-colors hover:bg-surface-2"
          >
            {t('resultPanel.openInPhoto', { brand: PHOTO_BRAND })}
          </a>
        )}
        {compareMode !== null && entryModes.length > 1 && (
          <Segmented
            name={`${groupName}-compare`}
            label={t('resultPanel.compare')}
            value={compareMode}
            onValueChange={setCompareMode}
            options={entryModes.map((m) => ({ value: m, label: t(`resultPanel.compareModes.${m}`) }))}
            className={entryModes.length > 2 ? 'w-72' : 'w-56'}
          />
        )}
        {legacyToggle && (
          <Segmented
            name={`${groupName}-compare`}
            label={t('resultPanel.compare')}
            value={shown}
            onValueChange={(next) => {
              setView(next);
              analytics.onCompare('toggle');
            }}
            options={[
              { value: 'original', label: t('resultPanel.original') },
              { value: 'result', label: t('resultPanel.result') },
            ]}
            className="w-56"
          />
        )}
        {shareable && (
          <button
            type="button"
            onClick={() => void shareAction.share()}
            data-track="tool.share"
            data-track-via="share_link_copied"
            disabled={shareAction.busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-edge px-3 py-2 text-sm text-foreground transition-colors hover:bg-surface-2 disabled:opacity-60"
          >
            {shareAction.busy ? (
              <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Link2 aria-hidden="true" className="size-4" />
            )}
            {t('share.button')}
          </button>
        )}
        {!readOnly && onRunAnother && (
          <button
            type="button"
            onClick={onRunAnother}
            data-track="tool.result:run-another"
            className="inline-flex items-center gap-1.5 rounded-lg border border-edge px-3 py-2 text-sm text-foreground transition-colors hover:bg-surface-2"
          >
            <RotateCcw aria-hidden="true" className="size-4" />
            {t('resultPanel.runAnother')}
          </button>
        )}
      </div>
      {/* MM80: status of this job's download (shared store: the default path and callers that
          route through downloadResult, like home, both report here). A share page's download
          is a plain link and stays idle. */}
      {!descriptor.sourceUrl && (
        <DownloadStatusLine status={downloadStatus} onRetry={() => void download()} />
      )}

      {feedback && active ? (
        <ResultFeedbackLine
          key={descriptor.jobId}
          jobId={descriptor.jobId}
          surface={reviewSurface ?? 'result'}
          readOnly={readOnly || !!descriptor.sourceUrl}
          resultSurface={surface}
          replaced={stripShownFor === descriptor.jobId}
        />
      ) : null}

      {reviewSurface && active ? (
        <ReviewPromptStrip
          key={descriptor.jobId}
          surface={reviewSurface}
          trigger={reviewMoment}
          jobId={descriptor.jobId}
          readOnly={readOnly || !!descriptor.sourceUrl}
          resultSurface={surface}
          editInNewTab={reviewSurface !== 'result'}
          onShown={onStripShown}
        />
      ) : null}

      {shareable && (
        <ConfirmDialog
          open={shareAction.limitOpen}
          onOpenChange={shareAction.setLimitOpen}
          title={t('share.limitTitle')}
          description={t('share.limitBody')}
          confirmLabel={t('share.revokeConfirm')}
          cancelLabel={t('share.cancel')}
          busy={shareAction.revoking}
          onConfirm={() => void shareAction.revoke()}
        />
      )}

      <QueueLine waitMs={descriptor.queueWaitMs} />

      {metadataStrip && !readOnly && active && !viewerOverride ? (
        <MetadataStrip
          jobId={descriptor.jobId}
          kind={descriptor.kind}
          available={descriptor.metadataAvailable}
          originalName={descriptor.original?.file?.name ?? descriptor.original?.fileName ?? descriptor.fileName}
          resultName={descriptor.fileName}
          surface="result"
        />
      ) : null}
    </div>
  );

  return bare ? body : <Panel level="1" as="section" aria-label={t('resultPanel.ariaLabel')}>{body}</Panel>;
}

export default ResultPanel;
