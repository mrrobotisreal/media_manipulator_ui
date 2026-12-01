'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Upload, Music, Plus, Trash2, Video, X } from 'lucide-react';
import useGetJobStatus, { type ConversionJob } from '@/lib/useGetJobStatus';
import { describe as describeResult } from '@/lib/results/describe';
import { ResultPanel } from '@/components/results/result-panel';
import { FailedJobFeedback } from '@/components/feedback/failed-job-feedback';
import useStitchAudioToVideoTool, {
  type StitchAudioTrackInput,
  type StitchMode,
} from '@/lib/useStitchAudioToVideoTool';
import { useLocalization } from '@/i18n/useLocalization';
import { useDeepLinkContext } from '@/lib/assistant/toolOptions/useDeepLink';

/**
 * StitchAudioToVideoPanel orchestrates the multi-file workflow: one base
 * video plus up to MAX_TRACKS audio files, each with its own volume +
 * offset + optional loop. We deliberately keep this in a single component
 * rather than reusing SpecializedToolShell because the upload UX is
 * meaningfully different (multiple files, per-track settings).
 */

const MAX_TRACKS = 3;

const StitchAudioToVideoPanel: React.FC = () => {
  const { t, formatFileSize } = useLocalization('interface');
  const [video, setVideo] = useState<File | null>(null);
  const [tracks, setTracks] = useState<StitchAudioTrackInput[]>([]);
  const link = useDeepLinkContext();
  const [mode, setMode] = useState<StitchMode>((link?.audioMode as StitchMode | undefined) ?? 'mix');
  const [trimToVideoDuration, setTrimToVideoDuration] = useState(typeof link?.trimToVideoDuration === 'boolean' ? link.trimToVideoDuration : true);
  const [isDragOver, setIsDragOver] = useState(false);
  const [conversionJob, setConversionJob] = useState<ConversionJob | null>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  const { mutate, isPending, uploadProgress } = useStitchAudioToVideoTool((res) => {
    setConversionJob({
      id: res.jobId,
      status: 'processing',
      originalFile: new File([], 'temp'),
      progress: 0,
    });
  });
  const { data: jobStatus } = useGetJobStatus(conversionJob);

  useEffect(() => {
    if (jobStatus) {
      setConversionJob((prev) => (prev ? { ...prev, ...jobStatus } : prev));
    }
  }, [jobStatus]);

  const handleVideoDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) setVideo(f);
  }, []);

  const addAudioFile = (file: File) => {
    if (tracks.length >= MAX_TRACKS) return;
    setTracks((prev) => [
      ...prev,
      { file, volume: 1.0, offsetSeconds: 0, loop: false },
    ]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!video || tracks.length === 0) return;
    mutate({
      video,
      options: { mode, trimToVideoDuration, tracks },
    });
  };

  const isProcessing = isPending || conversionJob?.status === 'processing';
  const isCompleted = conversionJob?.status === 'completed';

  return (
    <div className="space-y-5">
      {!video ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            setIsDragOver(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setIsDragOver(false);
          }}
          onDrop={handleVideoDrop}
          className={`border-2 border-dashed rounded-lg p-6 text-center transition-colors ${
            isDragOver
              ? 'border-primary bg-primary/10'
              : 'border-muted-foreground/25 hover:border-muted-foreground/50'
          }`}
        >
          <Upload className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="font-medium text-card-foreground mb-1">{t('stitchAudioToVideo.dropBaseVideo')}</p>
          <p className="text-sm text-muted-foreground mb-4">
            {t('stitchAudioToVideo.intro')}
          </p>
          <button
            type="button"
            onClick={() => videoInputRef.current?.click()}
            className="bg-primary text-primary-foreground px-5 py-2 rounded-lg hover:bg-[var(--accent-primary-hover)] transition-colors"
          >
            {t('stitchAudioToVideo.selectVideo')}
          </button>
          <input
            ref={videoInputRef}
            type="file"
            accept="video/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setVideo(f);
            }}
            className="hidden"
          />
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
            <div className="flex items-center gap-3 min-w-0">
              <Video className="w-5 h-5 text-primary shrink-0" />
              <div className="min-w-0">
                <p className="font-medium text-card-foreground truncate">{video.name}</p>
                <p className="num text-xs text-muted-foreground">{formatFileSize(video.size)}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setVideo(null);
                setTracks([]);
                setConversionJob(null);
              }}
              className="text-muted-foreground hover:text-card-foreground transition-colors"
              aria-label={t('stitchAudioToVideo.removeBaseVideo')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div>
            <h3 className="text-sm font-medium text-card-foreground mb-2">{t('stitchAudioToVideo.audioTracks')}</h3>
            <div className="space-y-3">
              {tracks.map((track, i) => (
                <div key={i} className="border border-border rounded-lg p-3 bg-background/40 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Music className="w-4 h-4 text-primary shrink-0" />
                      <span className="text-sm font-medium text-card-foreground truncate">{track.file.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTracks((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-muted-foreground hover:text-destructive transition-colors"
                      aria-label={t('stitchAudioToVideo.removeTrack')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-muted-foreground">{t('stitchAudioToVideo.volume')}</label>
                      <input
                        type="number"
                        step={0.1}
                        min={0}
                        max={4}
                        value={track.volume}
                        onChange={(e) => {
                          const v = Math.max(0, Math.min(4, Number(e.target.value) || 0));
                          setTracks((prev) => prev.map((t, idx) => (idx === i ? { ...t, volume: v } : t)));
                        }}
                        className="w-full p-2 text-sm border border-input rounded-lg bg-input text-card-foreground"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground">{t('stitchAudioToVideo.startOffset')}</label>
                      <input
                        type="number"
                        step={0.1}
                        min={0}
                        max={3600}
                        value={track.offsetSeconds}
                        onChange={(e) => {
                          const v = Math.max(0, Math.min(3600, Number(e.target.value) || 0));
                          setTracks((prev) => prev.map((t, idx) => (idx === i ? { ...t, offsetSeconds: v } : t)));
                        }}
                        className="w-full p-2 text-sm border border-input rounded-lg bg-input text-card-foreground"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={track.loop}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setTracks((prev) => prev.map((t, idx) => (idx === i ? { ...t, loop: checked } : t)));
                      }}
                    />
                    {t('stitchAudioToVideo.loopTrack')}
                  </label>
                </div>
              ))}
              {tracks.length < MAX_TRACKS && (
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="w-full border-2 border-dashed border-muted-foreground/25 hover:border-muted-foreground/50 rounded-lg p-3 text-sm text-card-foreground flex items-center justify-center gap-2 transition-colors"
                >
                  <Plus className="w-4 h-4" /> {t('stitchAudioToVideo.addAudioTrack', { count: tracks.length, max: MAX_TRACKS })}
                </button>
              )}
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) addAudioFile(f);
                  if (audioInputRef.current) audioInputRef.current.value = '';
                }}
                className="hidden"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-card-foreground mb-1">{t('stitchAudioToVideo.audioModeLabel')}</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as StitchMode)}
                className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground"
              >
                <option value="mix">{t('stitchAudioToVideo.audioModes.mix')}</option>
                <option value="replace">{t('stitchAudioToVideo.audioModes.replace')}</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-card-foreground mb-1">{t('stitchAudioToVideo.outputLengthLabel')}</label>
              <select
                value={trimToVideoDuration ? 'video' : 'longest'}
                onChange={(e) => setTrimToVideoDuration(e.target.value === 'video')}
                className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground"
              >
                <option value="video">{t('stitchAudioToVideo.outputLength.video')}</option>
                <option value="longest">{t('stitchAudioToVideo.outputLength.longest')}</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={isProcessing || tracks.length === 0}
            className="w-full bg-primary text-primary-foreground py-3 px-6 rounded-lg hover:bg-[var(--accent-primary-hover)] disabled:bg-surface-3 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
          >
            <Music className="w-4 h-4" />
            {isProcessing ? t('stitchAudioToVideo.stitching') : t('stitchAudioToVideo.addAudioToVideo')}
          </button>

          {isProcessing && (
            <div className="text-center">
              <p className="text-sm text-muted-foreground mb-2">
                {uploadProgress > 0 && uploadProgress < 100 ? t('stitchAudioToVideo.uploadingPercent', { percent: uploadProgress }) : t('stitchAudioToVideo.mixingOnServer')}{' '}
                {conversionJob?.progress ? `· ${conversionJob.progress}%` : ''}
              </p>
              <div className="w-full bg-muted rounded-full h-2">
                <div
                  className="bg-primary h-2 rounded-full transition-all duration-300"
                  style={{ width: `${conversionJob?.progress || uploadProgress || 0}%` }}
                />
              </div>
            </div>
          )}

          {isCompleted && conversionJob && (
            <ResultPanel
              descriptor={describeResult({
                job: conversionJob,
                originalFile: video,
                task: 'stitch_audio_to_video',
                fallbackFileName: `${(video?.name ?? 'video').replace(/\.[^.]+$/, '')}_stitched.mp4`,
              })}
              downloadLabel={t('stitchAudioToVideo.downloadStitched')}
              onRunAnother={() => {
                setVideo(null);
                setConversionJob(null);
              }}
            />
          )}
          {conversionJob?.status === 'failed' && (
            <div className="space-y-2">
              <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-3 text-sm text-destructive">
                {conversionJob.error || t('stitchAudioToVideo.stitchFailed')}
              </div>
              {/* MM166: "Tell us what happened" (design TOOL_FEEDBACK.md §3.2). */}
              <FailedJobFeedback jobId={conversionJob.id} />
            </div>
          )}
        </form>
      )}
    </div>
  );
};

export default StitchAudioToVideoPanel;
