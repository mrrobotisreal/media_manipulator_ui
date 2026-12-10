'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Gauge, Minimize2, Target } from 'lucide-react';
import type { ConversionJob } from '@/lib/useGetJobStatus';
import type {
  VideoCompressorPresets,
  EmbeddedVideoFormat,
  EmbeddedVideoCompressionPreset,
  EmbeddedVideoCodec,
} from '@/components/embedded-tool-panel';
import type { ConversionFormData } from '@/schemas/types';
import useConvertFile, { type TargetTooSmallError } from '@/lib/useConvertFile';
import SpecializedToolShell from '@/components/specialized-tool-shell';
import { Segmented } from '@/components/darkroom/segmented';
import { CompressTargetField } from '@/components/compress-target-field';
import { useLocalization } from '@/i18n/useLocalization';
import { EVENTS, normalizeMediaKind, safeFileExtension, useToolAnalytics } from '@/lib/analytics';
import { COMPRESSION_LEVELS, COMPRESSION_RESOLUTIONS, COMPRESSOR_CODEC_CHOICES, COMPRESSOR_CRF, COMPRESSOR_FORMATS, LEVEL_CRF } from '@/lib/assistant/toolOptions/fields';
import { compressorState } from '@/lib/assistant/toolOptions/prefill';
import { compressorRequest } from '@/lib/assistant/toolOptions/requests';
import {
  MB,
  VIDEO_SIZE_PRESETS,
  VIDEO_TARGET_BOUNDS,
  alreadyUnderTarget,
  compressTags,
  formatDecimalSize,
  presetFromHash,
  suggestedMegabytes,
  targetBytesFrom,
  videoPresetById,
  videoPresetForBytes,
  type VideoPresetId,
} from '@/lib/compressPresets';

const LEVELS: readonly EmbeddedVideoCompressionPreset[] = COMPRESSION_LEVELS;
const FORMATS: readonly EmbeddedVideoFormat[] = COMPRESSOR_FORMATS;
const RESOLUTIONS = COMPRESSION_RESOLUTIONS;
type Resolution = (typeof RESOLUTIONS)[number];
type Mode = 'quality' | 'target';

/** The page's preset sections (`#discord`, `#whatsapp`, `#email`) and this panel select each other. */
export const PRESET_HASH_EVENT = 'mm:compress-preset';

/** Mark the page section of a preset as the one in view (`#discord`), without a scroll jump. */
function writeHash(id: VideoPresetId | null): void {
  if (typeof window === 'undefined') return;
  const { pathname, search, hash } = window.location;
  const next = id ? `#${id}` : '';
  if (hash === next || (!id && !presetFromHash(hash))) return;
  window.history.replaceState(window.history.state, '', `${pathname}${search}${next}`);
}

// Friendly compression level -> CRF. Mirrors the backend README mapping
// (smallest ~31, balanced ~26, high quality ~22).
// (The numbers live in lib/assistant/toolOptions/fields.ts, shared with Medi's option schema.)
/**
 * VideoCompressorPanel is the focused UI for /tools/compress-video (and its aliases). It runs the
 * standard video-conversion engine (useConvertFile) with compression-oriented options, in one of
 * two modes:
 *
 *  - Quality: a friendly level that maps to a CRF, an optional codec, an optional resolution
 *    downscale, and an optional audio strip.
 *  - Target size (MM185): a size in MB, typed or set by a preset chip (Discord, WhatsApp, email);
 *    the API plans a two-pass encode that lands at or under it and picks the resolution itself.
 *
 * The home converter also renders it (Compress mode) with the file it already holds.
 */
const VideoCompressorPanel: React.FC<{ presets?: VideoCompressorPresets; file?: File }> = ({ presets, file: hostFile }) => {
  const { t, formatNumber } = useLocalization('interface');
  const { track } = useToolAnalytics();
  const lockedFormat = presets?.lockedOutputFormat;
  const link = presets?.options ? compressorState(presets.options) : {};
  const linkPreset = videoPresetById(link.preset);
  const linkTargetMB = linkPreset ? linkPreset.megabytes : typeof link.targetMB === 'number' ? link.targetMB : null;
  const [level, setLevel] = useState<EmbeddedVideoCompressionPreset>((link.level as EmbeddedVideoCompressionPreset) ?? presets?.defaultPreset ?? 'balanced');
  const [format, setFormat] = useState<EmbeddedVideoFormat>(lockedFormat ?? (link.format as EmbeddedVideoFormat) ?? presets?.defaultOutputFormat ?? 'mp4');
  const [codec, setCodec] = useState<EmbeddedVideoCodec>((link.codec as EmbeddedVideoCodec) ?? presets?.defaultCodec ?? 'h264');
  const [resolution, setResolution] = useState<Resolution>((link.resolution as Resolution) ?? 'keep');
  const [stripAudio, setStripAudio] = useState(link.stripAudio ?? false);
  // CRF override (MM116a): empty = the level's own CRF. A deep link may set it; the user may edit it.
  const [crfOverride, setCrfOverride] = useState<number | ''>(link.crf ?? '');
  // MM185: a deep link with a target (or a preset) opens in Target size mode.
  const [mode, setMode] = useState<Mode>(linkTargetMB !== null ? 'target' : 'quality');
  const [targetMB, setTargetMB] = useState<number | ''>(linkTargetMB ?? '');
  const [conversionJob, setConversionJob] = useState<ConversionJob | null>(null);
  // MM185: the API's "too small for this video's length" answer, shown under the field.
  const [refusal, setRefusal] = useState<TargetTooSmallError | null>(null);

  const targetBytes = mode === 'target' ? targetBytesFrom(targetMB, MB, VIDEO_TARGET_BOUNDS) : null;
  const activePreset = videoPresetForBytes(targetBytes)?.id ?? null;

  // The page anchor and the chip select each other: a page opened at #discord (or a click on a
  // section's "Use this size" link) picks that chip; picking a chip marks that section in the URL.
  useEffect(() => {
    const fromHash = () => {
      const id = presetFromHash(window.location.hash);
      const preset = videoPresetById(id);
      if (!preset) return;
      setMode('target');
      setTargetMB(preset.megabytes);
      setRefusal(null);
    };
    if (linkTargetMB === null) fromHash();
    window.addEventListener('hashchange', fromHash);
    window.addEventListener(PRESET_HASH_EVENT, fromHash);
    return () => {
      window.removeEventListener('hashchange', fromHash);
      window.removeEventListener(PRESET_HASH_EVENT, fromHash);
    };
    // Mount only: later deep-link changes remount the panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitFormat = lockedFormat ?? format;
  const { mutate, isPending, uploadProgress } = useConvertFile(
    (res) => {
      setConversionJob({
        id: res.jobId,
        status: 'processing',
        originalFile: new File([], 'temp'),
        progress: 0,
        // The result line reads the target back from the job's options (describe.ts).
        options: targetBytes ? { targetSizeBytes: targetBytes } : undefined,
      });
    },
    (error) => {
      // Duck-typed: the API's 422 `target_too_small` refusal carries the smallest possible size.
      if ((error as Partial<TargetTooSmallError>).reason === 'target_too_small') setRefusal(error as TargetTooSmallError);
    },
  );

  const buildOptions = (): ConversionFormData =>
    compressorRequest({ level, format: submitFormat, codec, resolution, stripAudio, crfOverride, targetSizeBytes: targetBytes });

  const chips = useMemo(
    () =>
      VIDEO_SIZE_PRESETS.map((p) => ({
        id: p.id,
        value: p.megabytes,
        label: t('compressTarget.chip', {
          name: p.labelKey ? t(p.labelKey) : p.platform,
          size: `${formatNumber(p.megabytes)} ${t('units.megabytes')}`,
        }),
      })),
    [t, formatNumber],
  );

  const pickPreset = (id: VideoPresetId) => {
    const preset = videoPresetById(id);
    if (!preset) return;
    setTargetMB(preset.megabytes);
    setRefusal(null);
    writeHash(id);
  };

  const changeTarget = (value: number | '') => {
    setTargetMB(value);
    setRefusal(null);
    const bytes = targetBytesFrom(value, MB, VIDEO_TARGET_BOUNDS);
    writeHash(videoPresetForBytes(bytes)?.id ?? null);
  };

  const changeMode = (next: Mode) => {
    setMode(next);
    setRefusal(null);
    if (next === 'quality') writeHash(null);
    else writeHash(activePreset);
  };

  const mb = (bytes: number) => formatDecimalSize(bytes, formatNumber, t);

  return (
    <SpecializedToolShell
      accept="video/*"
      uploadHint={t('videoCompressor.uploadHint')}
      initialFile={hostFile}
      conversionJob={conversionJob}
      setConversionJob={setConversionJob}
      isUploading={isPending}
      uploadProgress={uploadProgress}
      outputExtensionHint={submitFormat}
      previewConfig={{ finalMediaKind: 'video' }}
      resultTask="compress_video"
      renderForm={({ file, isProcessing }) => {
        const underTarget = targetBytes !== null && alreadyUnderTarget(file.size, targetBytes);
        const targetHint = refusal
          ? t('compressTarget.video.tooSmall', { size: mb(refusal.minimumBytes) })
          : underTarget
            ? t('compressTarget.video.alreadyUnder', { size: mb(file.size), target: mb(targetBytes!) })
            : targetBytes !== null
              ? t('compressTarget.video.hint', { target: mb(targetBytes) })
              : t('compressTarget.video.empty');
        const targetTone = refusal || underTarget ? 'warning' : 'muted';
        const blocked = mode === 'target' && targetBytes === null;
        return (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (mode === 'target') {
                if (targetBytes === null) return;
                // A file already at or under the target is stopped here: there is nothing to win.
                if (alreadyUnderTarget(file.size, targetBytes)) {
                  track(
                    EVENTS.FILE_REJECTED,
                    { reason: 'already_under_target', file_extension: safeFileExtension(file.name), size_bytes: file.size, limit_bytes: targetBytes },
                    { media_kind: normalizeMediaKind('video') },
                  );
                  return;
                }
              }
              setRefusal(null);
              mutate(
                { file, options: buildOptions(), compress: compressTags(targetBytes, activePreset) },
              );
            }}
            className="space-y-4"
          >
            {presets?.expectedInput && (
              <p className="text-xs text-muted-foreground">
                {t('videoCompressor.expectedInput', { format: presets.expectedInput.toUpperCase() })}
              </p>
            )}

            <div className="space-y-1">
              <span aria-hidden="true" className="block text-sm font-medium text-card-foreground">
                {t('compressTarget.modeLabel')}
              </span>
              <Segmented<Mode>
                name="compress-mode"
                label={t('compressTarget.modeLabel')}
                value={mode}
                onValueChange={changeMode}
                options={[
                  { value: 'quality', label: t('compressTarget.modes.quality'), icon: <Gauge aria-hidden="true" className="size-4" /> },
                  { value: 'target', label: t('compressTarget.modes.target'), icon: <Target aria-hidden="true" className="size-4" /> },
                ]}
              />
            </div>

            {mode === 'target' ? (
              <div key="target" className="space-y-4 animate-in fade-in-0 slide-in-from-top-1 duration-200" data-testid="compress-target">
                <CompressTargetField<VideoPresetId>
                  testId="video-target-field"
                  label={t('compressTarget.video.label')}
                  unitLabel={t('units.megabytes')}
                  value={targetMB}
                  onValueChange={changeTarget}
                  min={VIDEO_TARGET_BOUNDS.min / MB}
                  max={VIDEO_TARGET_BOUNDS.max / MB}
                  step={0.1}
                  chips={chips}
                  activeChip={activePreset}
                  onChipSelect={pickPreset}
                  chipsLabel={t('compressTarget.video.chipsLabel')}
                  hint={
                    refusal ? (
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1" data-testid="target-too-small">
                        <span>{targetHint}</span>
                        <button
                          type="button"
                          onClick={() => changeTarget(suggestedMegabytes(refusal.minimumBytes))}
                          className="font-medium text-primary underline underline-offset-2 hover:no-underline"
                        >
                          {t('compressTarget.video.useSmallest', { size: mb(Math.ceil(suggestedMegabytes(refusal.minimumBytes) * MB)) })}
                        </button>
                      </span>
                    ) : (
                      <span data-testid={underTarget ? 'target-already-under' : undefined}>{targetHint}</span>
                    )
                  }
                  hintTone={targetTone}
                />
              </div>
            ) : (
              <div key="quality" className="space-y-4 animate-in fade-in-0 slide-in-from-top-1 duration-200" data-testid="compress-quality">
                <div>
                  <label className="block text-sm font-medium text-card-foreground mb-1">{t('videoCompressor.levelLabel')}</label>
                  <select
                    value={level}
                    onChange={(e) => setLevel(e.target.value as EmbeddedVideoCompressionPreset)}
                    className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground"
                  >
                    {LEVELS.map((l) => (
                      <option key={l} value={l}>{t(`videoCompressor.levels.${l}`)}</option>
                    ))}
                  </select>
                  <p className="text-xs text-muted-foreground mt-1">{t(`videoCompressor.levelHints.${level}`)}</p>
                </div>
              </div>
            )}

            <div className={mode === 'quality' ? 'grid grid-cols-2 gap-4' : 'grid grid-cols-1 gap-4'}>
              <div>
                <label className="block text-sm font-medium text-card-foreground mb-1">{t('videoCompressor.formatLabel')}</label>
                <select
                  value={submitFormat}
                  onChange={(e) => setFormat(e.target.value as EmbeddedVideoFormat)}
                  disabled={Boolean(lockedFormat)}
                  aria-disabled={Boolean(lockedFormat)}
                  className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {FORMATS.map((f) => (
                    <option key={f} value={f}>{f.toUpperCase()}</option>
                  ))}
                </select>
                {lockedFormat && (
                  <span className="mt-1 inline-flex items-center gap-1 rounded bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                    {t('videoCompressor.outputLocked', { format: lockedFormat.toUpperCase() })}
                  </span>
                )}
              </div>
              {mode === 'quality' && (
                <div>
                  <label className="block text-sm font-medium text-card-foreground mb-1">{t('videoCompressor.resolutionLabel')}</label>
                  <select
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value as Resolution)}
                    className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground"
                  >
                    {RESOLUTIONS.map((r) => (
                      <option key={r} value={r}>{t(`videoCompressor.resolutions.${r}`)}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {submitFormat !== 'webm' && (
              <div>
                <label className="block text-sm font-medium text-card-foreground mb-1">{t('videoCompressor.codecLabel')}</label>
                <select
                  value={codec}
                  onChange={(e) => setCodec(e.target.value as EmbeddedVideoCodec)}
                  className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground"
                >
                  {COMPRESSOR_CODEC_CHOICES.map((c) => (
                    <option key={c} value={c}>{t(`videoCompressor.codecs.${c}`)}</option>
                  ))}
                </select>
              </div>
            )}

            {mode === 'quality' && (
              <div>
                <label className="block text-sm font-medium text-card-foreground mb-1">{t('videoCompressor.crfLabel')}</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={COMPRESSOR_CRF.min}
                  max={COMPRESSOR_CRF.max}
                  step={1}
                  value={crfOverride}
                  placeholder={String(LEVEL_CRF[level])}
                  onChange={(e) => {
                    const v = e.target.value;
                    setCrfOverride(v === '' ? '' : Math.min(COMPRESSOR_CRF.max, Math.max(COMPRESSOR_CRF.min, Math.round(Number(v)) || COMPRESSOR_CRF.min)));
                  }}
                  className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground"
                />
                <p className="text-xs text-muted-foreground mt-1">{t('videoCompressor.crfHint', { min: COMPRESSOR_CRF.min, max: COMPRESSOR_CRF.max })}</p>
              </div>
            )}

            <label className="flex items-center gap-2 text-sm text-card-foreground">
              <input
                type="checkbox"
                checked={stripAudio}
                onChange={(e) => setStripAudio(e.target.checked)}
                className="rounded border-input bg-input focus:ring-2 focus:ring-ring"
              />
              {t('videoCompressor.stripAudio')}
            </label>

            <p className="text-xs text-muted-foreground">{mode === 'target' ? t('compressTarget.video.note') : t('videoCompressor.note')}</p>

            <button
              type="submit"
              disabled={isProcessing || blocked}
              className="w-full bg-primary text-primary-foreground py-3 px-6 rounded-lg hover:bg-[var(--accent-primary-hover)] disabled:bg-surface-3 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
            >
              <Minimize2 className="w-4 h-4" />
              {isProcessing ? t('videoCompressor.running') : t('videoCompressor.submit')}
            </button>
          </form>
        );
      }}
    />
  );
};

export default VideoCompressorPanel;
