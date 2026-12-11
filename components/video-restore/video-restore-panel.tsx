'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Circle, Loader2, RotateCcw, Upload, XCircle } from 'lucide-react';
import { useLocalization } from '@/i18n/useLocalization';
import useRestoreCapabilities from '@/lib/useRestoreCapabilities';
import useVideoRestore from '@/lib/useVideoRestore';
import useTranscodeJobStatus from '@/lib/useTranscodeJobStatus';
import type { TranscodeJobStage } from '@/lib/transcodeTypes';
import type { RestoreMode, RestoreModelId } from '@/lib/restoreTypes';
import SnippetSelector, { type SnippetSelection } from './snippet-selector';
import ModelPicker from './model-picker';
import RestoreUpgradeLine from './restore-upgrade-line';
import { Segmented } from '@/components/darkroom/segmented';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useTiers } from '@/lib/billing/useUpgradeAction';
import {
  formatRestoreDuration,
  formatRestoreLength,
  restoreAIJobs,
  restoreModeFrames,
  restoreModeLimit,
  restoreUpgradeLine,
} from '@/lib/restoreRunPlan';
import { describe as describeResult } from '@/lib/results/describe';
import { ResultPanel } from '@/components/results/result-panel';
import { FailedJobFeedback } from '@/components/feedback/failed-job-feedback';
import { useResultAnalytics } from '@/components/results/result-analytics';
import useVideoRestoreResults from '@/lib/useVideoRestoreResults';
import RestoreCompare from './restore-compare';
import { QuotaChip } from '@/components/quota-chip';

/** A selection within this much of the limit counts as "at the limit" for the upgrade line. */
const AT_LIMIT_SLACK_SECONDS = 0.05;

const stageIcon = (status: TranscodeJobStage['status']) => {
  switch (status) {
    case 'completed':
      return <CheckCircle2 className="w-4 h-4 text-data shrink-0" aria-hidden="true" />;
    case 'processing':
      return <Loader2 className="w-4 h-4 text-primary animate-spin shrink-0" aria-hidden="true" />;
    case 'failed':
      return <XCircle className="w-4 h-4 text-destructive shrink-0" aria-hidden="true" />;
    case 'skipped':
      return <Circle className="w-4 h-4 text-muted-foreground/40 shrink-0" aria-hidden="true" />;
    default:
      return <Circle className="w-4 h-4 text-muted-foreground/60 shrink-0" aria-hidden="true" />;
  }
};

const formatCountdown = (expiresAt: string, now: number): string | null => {
  const remainingMs = new Date(expiresAt).getTime() - now;
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return null;
  const totalMinutes = Math.floor(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
};

// VideoRestorePanel is the interactive island for /tools/ai-video-restoration:
// pick a video → choose Compare or Long video (MM236) → drag-select a stretch →
// choose restoration models (one in long mode) → see what it costs → upload +
// start → live stage checklist → download the results tarball.
const VideoRestorePanel: React.FC = () => {
  const { t, formatFileSize, language } = useLocalization('interface');
  const locale = language?.code ?? 'en-US';
  const capabilitiesQuery = useRestoreCapabilities();
  const caps = capabilitiesQuery.data;
  const auth = useAuth();
  const tier = auth?.tier ?? 'anonymous';
  // The served plan table, for the upgrade line's "next plan" numbers (never a literal).
  const tiers = useTiers(!!caps)?.tiers;

  const [file, setFile] = useState<File | null>(null);
  const [selection, setSelection] = useState<SnippetSelection>({ start: 0, end: 5 });
  const [selectedModels, setSelectedModels] = useState<RestoreModelId[]>(['realesrgan']);
  const [mode, setMode] = useState<RestoreMode>('compare');
  const [lockedLongAsked, setLockedLongAsked] = useState(false);
  const [mediaInfo, setMediaInfo] = useState<{ width: number; height: number } | null>(null);
  const [includeFrames, setIncludeFrames] = useState(true);
  const [jobId, setJobId] = useState<string | null>(null);
  const [fileError, setFileError] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const [downloadedOnce, setDownloadedOnce] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const fileInputRef = useRef<HTMLInputElement>(null);

  const restore = useVideoRestore((result) => setJobId(result.jobId));
  // RestoreCompare is a viewerOverride, so the panel cannot see its model picker; the same
  // once-per-(job, mode) memory dedupes against the ResultPanel's own hook.
  const resultAnalytics = useResultAnalytics({ jobId: jobId ?? '', kind: 'archive', surface: 'tool_page', hasOriginal: true });
  const { data: job } = useTranscodeJobStatus(jobId);
  // MM05 per-model manifest; null (404) means an older API, so the tarball path stays.
  const manifestQuery = useVideoRestoreResults(jobId, job?.status === 'completed');
  const manifest = manifestQuery.data ?? null;

  // Every limit is the server's (capabilities for this caller's plan); until it answers the
  // form is not shown, so there is no fallback number to invent.
  const isLong = mode === 'long';
  const longCaps = caps?.long;
  const maxClipSeconds = caps ? restoreModeLimit(caps, mode) : 0;
  const recommendedClipSeconds = caps ? (isLong ? maxClipSeconds : caps.recommendedClipSeconds) : 0;
  const maxFrames = caps ? restoreModeFrames(caps, mode) : 0;
  // The frame rate the frame cap assumes (RESTORE_MAX_FRAMES / RESTORE_MAX_CLIP_SECONDS).
  const assumedFps = caps && caps.maxClipSeconds > 0 ? caps.maxFrames / caps.maxClipSeconds : 0;

  const windowSeconds = Math.max(0, selection.end - selection.start);
  const estFrames = Math.round(windowSeconds * assumedFps);
  const runModels = useMemo(
    () => (isLong ? selectedModels.filter((id) => longCaps?.models.includes(id)).slice(0, 1) : selectedModels),
    [isLong, longCaps, selectedModels],
  );
  const estSecondsPerFrameTotal = useMemo(() => {
    if (!caps) return 0;
    return caps.models
      .filter((m) => runModels.includes(m.id))
      .reduce((sum, m) => sum + m.estSecondsPerFrame, 0);
  }, [caps, runModels]);

  // MM236: what the run costs, one AI job per started `aiJobSeconds`, and what is left today.
  const aiJobs = restoreAIJobs(windowSeconds, caps?.aiJobSeconds);
  const remaining = auth?.remainingFor('ai_ops') ?? null;
  const notEnough = remaining !== null && aiJobs > remaining;
  const estProcessSeconds = estFrames * estSecondsPerFrameTotal;
  // Enhanced frames are kept only for a one-part run (the server ignores the flag above it).
  const framesFit = !caps?.chunkFrames || estFrames <= caps.chunkFrames;
  const longSourceTooLarge =
    isLong &&
    !!mediaInfo &&
    !!longCaps &&
    longCaps.maxSourceWidth > 0 &&
    (mediaInfo.width > longCaps.maxSourceWidth || mediaInfo.height > longCaps.maxSourceHeight);
  const atLimit = maxClipSeconds > 0 && windowSeconds >= maxClipSeconds - AT_LIMIT_SLACK_SECONDS;
  const upgradeLine = caps ? restoreUpgradeLine({ tier, mode, lockedLongAsked, atLimit, caps, tiers }) : null;

  const changeMode = (next: RestoreMode) => {
    if (next === 'long' && !longCaps?.allowed) {
      // Locked: show the upgrade line instead of switching (MM236 decision 11).
      setLockedLongAsked(true);
      return;
    }
    setLockedLongAsked(false);
    setMode(next);
    if (next === 'long' && longCaps) {
      const keep = selectedModels.find((id) => longCaps.models.includes(id)) ?? longCaps.models[0];
      if (keep) setSelectedModels([keep]);
    }
    // Keep the selection inside the new mode's limit.
    if (caps) {
      const limit = restoreModeLimit(caps, next);
      setSelection((cur) => (cur.end - cur.start > limit ? { start: cur.start, end: cur.start + limit } : cur));
    }
  };

  const acceptFile = (candidate: File | undefined) => {
    setFileError('');
    if (!candidate) return;
    if (!candidate.type.startsWith('video/')) {
      setFileError(t('videoRestore.panel.notAVideo'));
      return;
    }
    if (caps && candidate.size > caps.maxUploadSizeBytes) {
      setFileError(t('videoRestore.panel.tooLarge', { max: formatFileSize(caps.maxUploadSizeBytes) }));
      return;
    }
    setFile(candidate);
  };

  // No auto-download: these archives are routinely multi-GB, so we surface the
  // exact size and let the user free up disk space and click Download when
  // they're ready, rather than kicking off a huge transfer unprompted.

  // Expiry countdown tick.
  useEffect(() => {
    if (job?.status !== 'completed' || !job.expiresAt) return;
    const timer = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [job?.status, job?.expiresAt]);

  const handleDownload = () => {
    if (!job?.resultUrl) return;
    const a = document.createElement('a');
    a.href = job.resultUrl;
    a.download = job.resultFileName || 'restoration_results.tar.gz';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setDownloadedOnce(true);
  };

  const handleReset = () => {
    setFile(null);
    setJobId(null);
    setFileError('');
    setSelection({ start: 0, end: 5 });
    setDownloadedOnce(false);
    setMediaInfo(null);
    restore.reset();
  };

  const selectionValid = windowSeconds >= 0.5 && windowSeconds <= maxClipSeconds + 0.001;
  const canSubmit =
    !!file && selectionValid && runModels.length > 0 && !notEnough && !longSourceTooLarge && !restore.isPending && !jobId;
  const longOffered = !!longCaps?.offered;

  const modelStages = (job?.stages ?? []).filter((s) => s.key.startsWith('model_'));
  const countdown = job?.expiresAt ? formatCountdown(job.expiresAt, nowTick) : null;

  if (capabilitiesQuery.isLoading) {
    return (
      <div className="my-6 rounded-lg border border-border bg-background/40 p-8 text-center text-sm text-muted-foreground">
        {t('videoRestore.panel.loading')}
      </div>
    );
  }
  if (caps && !caps.enabled) {
    return (
      <div className="my-6 rounded-lg border border-border bg-background/40 p-8 text-center text-sm text-muted-foreground">
        {t('videoRestore.panel.disabled')}
      </div>
    );
  }

  return (
    <div className="my-6 space-y-6">
      <QuotaChip task="ai_video_restoration" />
      {/* Step 1 — file */}
      {!file && (
        <div
          className={`rounded-lg border-2 border-dashed p-10 text-center transition-colors cursor-pointer ${
            isDragOver ? 'border-primary bg-primary/10' : 'border-border bg-background/40 hover:border-primary/60'
          }`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            acceptFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
        >
          <Upload className="w-8 h-8 mx-auto mb-3 text-muted-foreground" aria-hidden="true" />
          <p className="font-medium">{t('videoRestore.panel.dropTitle')}</p>
          <p className="text-sm text-muted-foreground mt-1">{t('videoRestore.panel.dropHint')}</p>
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => acceptFile(e.target.files?.[0])}
          />
        </div>
      )}
      {fileError && <p className="text-sm text-destructive">{fileError}</p>}

      {/* Step 2+3 — snippet + models */}
      {file && !jobId && (
        <>
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm truncate">
              <span className="text-muted-foreground">{t('videoRestore.panel.fileLabel')}</span>{' '}
              <span className="font-medium">{file.name}</span>{' '}
              <span className="num text-muted-foreground">({formatFileSize(file.size)})</span>
            </p>
            <button type="button" onClick={handleReset} className="text-xs text-primary hover:underline whitespace-nowrap">
              {t('videoRestore.panel.changeFile')}
            </button>
          </div>

          {/* MM236: Compare (several models, short clip) or Long video (one model, longer). Hidden
              when no public plan has long mode; shown locked, with its upgrade line, otherwise. */}
          {longOffered && longCaps && (
            <Segmented<RestoreMode>
              name="restore-mode"
              label={t('videoRestore.mode.label')}
              orientation="vertical"
              className="sm:grid-cols-2"
              value={mode}
              onValueChange={changeMode}
              options={[
                {
                  value: 'compare',
                  label: t('videoRestore.mode.compare'),
                  description: t('videoRestore.mode.compareHint'),
                  disabled: restore.isPending,
                },
                {
                  value: 'long',
                  label: longCaps.allowed ? t('videoRestore.mode.long') : t('videoRestore.mode.longLocked'),
                  description: t('videoRestore.mode.longHint', { duration: formatRestoreLength(longCaps.maxSeconds, locale) }),
                  disabled: restore.isPending,
                },
              ]}
            />
          )}

          {caps && (
            <SnippetSelector
              file={file}
              maxClipSeconds={maxClipSeconds}
              recommendedClipSeconds={recommendedClipSeconds}
              maxFrames={maxFrames}
              selection={selection}
              onSelectionChange={setSelection}
              estSecondsPerFrameTotal={estSecondsPerFrameTotal}
              assumedFps={assumedFps}
              onMediaInfo={({ width, height }) => setMediaInfo({ width, height })}
              disabled={restore.isPending}
            />
          )}

          {upgradeLine && <RestoreUpgradeLine line={upgradeLine} />}

          {longSourceTooLarge && longCaps && mediaInfo && (
            <p className="text-sm rounded-md border border-premium/50 bg-premium/10 text-premium px-3 py-2">
              {t('videoRestore.mode.sourceTooLarge', {
                width: longCaps.maxSourceWidth,
                height: longCaps.maxSourceHeight,
                videoWidth: mediaInfo.width,
                videoHeight: mediaInfo.height,
              })}
            </p>
          )}

          {caps && (
            <ModelPicker
              models={caps.models}
              selected={runModels}
              onSelectedChange={setSelectedModels}
              includeFrames={includeFrames}
              onIncludeFramesChange={setIncludeFrames}
              estFrames={estFrames}
              single={isLong}
              allowedIds={longCaps?.models}
              framesNote={
                !framesFit && caps.chunkFrames
                  ? t('videoRestore.picker.framesOnlyShort', { frames: caps.chunkFrames })
                  : undefined
              }
              disabled={restore.isPending}
            />
          )}

          {restore.isPending ? (
            <div className="space-y-2" aria-live="polite">
              <p className="text-sm text-muted-foreground">
                {restore.uploadPhase === 'uploading-to-s3'
                  ? t('videoRestore.panel.uploading', { percent: restore.uploadProgress })
                  : restore.uploadPhase === 'starting'
                    ? t('videoRestore.panel.startingJob')
                    : t('videoRestore.panel.preparingUpload')}
              </p>
              <div className="w-full bg-muted rounded-full h-2">
                <div
                  className="bg-primary h-2 rounded-full transition-all duration-300"
                  style={{ width: `${restore.uploadProgress}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                disabled={!canSubmit}
                onClick={() =>
                  restore.mutate({
                    file,
                    clipStartSeconds: Math.round(selection.start * 1000) / 1000,
                    clipEndSeconds: Math.round(selection.end * 1000) / 1000,
                    models: runModels,
                    scale: 0,
                    includeFrames: isLong ? false : includeFrames && framesFit,
                    mode,
                  })
                }
                className="w-full rounded-md bg-primary px-4 py-2.5 text-primary-foreground font-medium hover:bg-[var(--accent-primary-hover)] disabled:bg-surface-3 disabled:cursor-not-allowed transition-colors"
              >
                {isLong && runModels[0]
                  ? t('videoRestore.panel.submitLong', {
                      model: caps?.models.find((m) => m.id === runModels[0])?.displayName ?? runModels[0],
                    })
                  : t('videoRestore.panel.submit', { count: runModels.length })}
              </button>
              {/* MM236 decision 10: the cost and the time before Start. */}
              {caps && (
                <div className="space-y-0.5 text-sm text-muted-foreground" data-testid="restore-cost" aria-live="polite">
                  <p className="num">
                    {caps.aiJobSeconds
                      ? t('videoRestore.cost.uses', { count: aiJobs, unit: formatRestoreLength(caps.aiJobSeconds, locale) })
                      : t('videoRestore.cost.usesRun')}
                    {remaining !== null && <> · {t('videoRestore.cost.left', { count: remaining })}</>}
                  </p>
                  {notEnough && <p className="text-premium">{t('videoRestore.cost.notEnough')}</p>}
                  {estProcessSeconds > 0 && (
                    <p>{t('videoRestore.cost.estimate', { duration: formatRestoreDuration(estProcessSeconds, locale) })}</p>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Step 4 — job progress */}
      {jobId && job && (
        <div className="space-y-4">
          <ul className="space-y-1.5" aria-live="polite">
            {(job.stages ?? []).map((stage) => (
              <li key={stage.key} className="flex items-center gap-2 text-sm">
                {stageIcon(stage.status)}
                <span className={stage.status === 'pending' ? 'text-muted-foreground' : ''}>{stage.label}</span>
                {stage.status === 'failed' && stage.key.startsWith('model_') && (
                  <span className="text-xs rounded bg-destructive/10 text-destructive px-1.5 py-0.5">
                    {t('videoRestore.panel.modelFailedBadge')}
                  </span>
                )}
                {stage.status === 'failed' && !stage.key.startsWith('model_') && stage.message && (
                  <span className="text-xs text-destructive">{stage.message}</span>
                )}
              </li>
            ))}
          </ul>

          {job.status === 'processing' || job.status === 'pending' ? (
            <div className="w-full bg-muted rounded-full h-2">
              <div
                className="bg-primary h-2 rounded-full transition-all duration-300"
                style={{ width: `${job.progress ?? 0}%` }}
              />
            </div>
          ) : null}

          {job.status === 'failed' && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4 space-y-3">
              <p className="text-sm text-destructive">{job.error || t('videoRestore.panel.genericFailure')}</p>
              {/* MM166: "Tell us what happened" (design TOOL_FEEDBACK.md §3.2). */}
              <FailedJobFeedback jobId={jobId} />
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-md border border-input px-3 py-1.5 text-sm hover:bg-muted"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                {t('videoRestore.panel.startOver')}
              </button>
            </div>
          )}

          {job.status === 'completed' && (
            <div className="rounded-md border border-data/40 bg-data/10 p-4 space-y-3">
              <p className="text-sm font-medium text-data">
                {t('videoRestore.panel.completedTitle')}
              </p>
              {modelStages.length > 0 && (
                <ul className="text-xs text-muted-foreground space-y-0.5">
                  {modelStages.map((stage) => (
                    <li key={stage.key}>
                      {stage.label}:{' '}
                      {stage.status === 'completed'
                        ? t('videoRestore.panel.modelSucceeded')
                        : t('videoRestore.panel.modelFailed')}
                    </li>
                  ))}
                </ul>
              )}
              {job.resultSizeBytes ? (
                <p className="text-xs text-muted-foreground">
                  {t('videoRestore.panel.downloadSizeHint', { size: formatFileSize(job.resultSizeBytes) })}
                </p>
              ) : null}
              {/* The package is a multi-GB tarball, so the panel keeps its direct presigned
                  download (onDownload) instead of buffering it as a blob. */}
              <ResultPanel
                descriptor={describeResult({
                  job,
                  originalFile: file,
                  task: 'ai_video_restoration',
                  fallbackFileName: 'restoration_results.tar.gz',
                })}
                downloadLabel={downloadedOnce ? t('videoRestore.panel.downloadAgain') : t('videoRestore.panel.download')}
                onDownload={handleDownload}
                viewerOverride={
                  manifest && jobId ? (
                    <RestoreCompare
                      jobId={jobId}
                      manifest={manifest}
                      modelNames={Object.fromEntries((caps?.models ?? []).map((m) => [m.id, m.displayName]))}
                      onModelSelect={() => resultAnalytics.onCompare('ab')}
                    />
                  ) : manifestQuery.isLoading ? (
                    <p role="status" className="text-muted-foreground">{t('resultPanel.restore.loading')}</p>
                  ) : undefined
                }
              />
              <span className="text-xs text-muted-foreground">
                {countdown
                  ? t('videoRestore.panel.linkExpiresIn', { countdown })
                  : t('videoRestore.panel.linkExpired')}
              </span>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-md border border-input px-3 py-1.5 text-sm hover:bg-muted"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                {t('videoRestore.panel.restoreAnother')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default VideoRestorePanel;
