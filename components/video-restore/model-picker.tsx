'use client';

import React from 'react';
import { useLocalization } from '@/i18n/useLocalization';
import { formatRestoreDuration } from '@/lib/restoreRunPlan';
import type { RestoreModelId, RestoreModelInfo } from '@/lib/restoreTypes';

interface ModelPickerProps {
  models: RestoreModelInfo[];
  selected: RestoreModelId[];
  onSelectedChange: (ids: RestoreModelId[]) => void;
  includeFrames: boolean;
  onIncludeFramesChange: (value: boolean) => void;
  /** Estimated frame count of the current selection (for per-model ETAs). */
  estFrames: number;
  /**
   * MM236 long-video mode: exactly one model, from `allowedIds` (the server's
   * RESTORE_LONG_MODELS); no "select all", and no enhanced frames.
   */
  single?: boolean;
  allowedIds?: readonly RestoreModelId[];
  /** MM236: a run longer than one part keeps no frames; this says so under the checkbox. */
  framesNote?: string;
  disabled?: boolean;
}

// ModelPicker renders the two model groups as checkbox cards. Group A
// (frame-by-frame enhancers) results include enhanced frames + video; Group B
// (video restoration models) are video-only. Unavailable models stay visible
// but disabled, with the server's reason as the tooltip.
const ModelPicker: React.FC<ModelPickerProps> = ({
  models,
  selected,
  onSelectedChange,
  includeFrames,
  onIncludeFramesChange,
  estFrames,
  single = false,
  allowedIds,
  framesNote,
  disabled = false,
}) => {
  const { t, language } = useLocalization('interface');
  const locale = language?.code ?? 'en-US';
  const formatEstimate = (totalSeconds: number): string =>
    totalSeconds > 0 ? `~${formatRestoreDuration(totalSeconds, locale)}` : '';

  const shown = single && allowedIds ? models.filter((m) => allowedIds.includes(m.id)) : models;
  const available = shown.filter((m) => m.available);
  const frameModels = shown.filter((m) => m.group === 'frame');
  const videoModels = shown.filter((m) => m.group === 'video');

  const toggle = (id: RestoreModelId) => {
    if (single) {
      onSelectedChange([id]);
      return;
    }
    if (selected.includes(id)) {
      onSelectedChange(selected.filter((s) => s !== id));
    } else {
      onSelectedChange([...selected, id]);
    }
  };

  const totalEstSeconds = shown
    .filter((m) => selected.includes(m.id))
    .reduce((sum, m) => sum + m.estSecondsPerFrame * estFrames, 0);

  const renderCard = (model: RestoreModelInfo) => {
    const checked = selected.includes(model.id);
    const cardDisabled = disabled || !model.available;
    const estSeconds = model.estSecondsPerFrame * estFrames;
    return (
      <label
        key={model.id}
        title={!model.available && model.reason ? model.reason : undefined}
        className={`flex items-start gap-3 rounded-lg border p-3 transition-colors ${
          cardDisabled
            ? 'border-border bg-muted/40 opacity-60 cursor-not-allowed'
            : checked
              ? 'border-primary bg-primary/10 cursor-pointer'
              : 'border-border bg-background/40 hover:border-primary/60 cursor-pointer'
        }`}
      >
        <input
          type={single ? 'radio' : 'checkbox'}
          name={single ? 'restore-long-model' : undefined}
          className="mt-1 h-4 w-4 accent-primary"
          checked={checked}
          disabled={cardDisabled}
          onChange={() => toggle(model.id)}
          aria-label={model.displayName}
        />
        <span className="flex-1 min-w-0">
          <span className="flex items-baseline justify-between gap-2">
            <span className="font-medium text-sm">{model.displayName}</span>
            {model.available && estFrames > 0 && (
              <span className="text-xs text-muted-foreground whitespace-nowrap">{formatEstimate(estSeconds)}</span>
            )}
          </span>
          <span className="block text-xs text-muted-foreground mt-0.5">
            {t(`videoRestore.models.${model.id}.description`)}
          </span>
          {!model.available && (
            <span className="block text-xs text-destructive mt-1">
              {model.reason || t('videoRestore.picker.unavailable')}
            </span>
          )}
        </span>
      </label>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t('videoRestore.picker.title')}</h3>
        {!single && <div className="flex gap-2 text-xs">
          <button
            type="button"
            className="text-primary hover:underline disabled:opacity-50 disabled:no-underline"
            disabled={disabled || available.length === 0}
            onClick={() => onSelectedChange(available.map((m) => m.id))}
          >
            {t('videoRestore.picker.selectAll')}
          </button>
          <span className="text-muted-foreground">·</span>
          <button
            type="button"
            className="text-primary hover:underline disabled:opacity-50 disabled:no-underline"
            disabled={disabled || selected.length === 0}
            onClick={() => onSelectedChange([])}
          >
            {t('videoRestore.picker.selectNone')}
          </button>
        </div>}
      </div>
      {single && <p className="text-xs text-muted-foreground">{t('videoRestore.mode.oneModel')}</p>}

      {single ? (
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={t('videoRestore.picker.title')}>
          {shown.map(renderCard)}
        </div>
      ) : (
        <>
          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
              {t('videoRestore.picker.frameGroup')}
            </legend>
            <div className="grid gap-2 sm:grid-cols-3">{frameModels.map(renderCard)}</div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
              {t('videoRestore.picker.videoGroup')}
            </legend>
            <div className="grid gap-2 sm:grid-cols-3">{videoModels.map(renderCard)}</div>
          </fieldset>
        </>
      )}

      {single ? (
        <p className="text-xs text-muted-foreground">{t('videoRestore.mode.framesNotIncluded')}</p>
      ) : (
      <label className={`flex items-start gap-3 rounded-lg border border-border p-3 ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 accent-primary"
          checked={includeFrames}
          disabled={disabled}
          onChange={(e) => onIncludeFramesChange(e.target.checked)}
        />
        <span className="flex-1">
          <span className="block text-sm font-medium">{t('videoRestore.picker.includeFrames')}</span>
          <span className="block text-xs text-muted-foreground mt-0.5">
            {t('videoRestore.picker.includeFramesHint')}
          </span>
          {includeFrames && (
            <span className="block text-xs text-premium dark:text-premium mt-1">
              {framesNote ?? t('videoRestore.picker.includeFramesWarning')}
            </span>
          )}
        </span>
      </label>
      )}

      <p className="text-sm text-muted-foreground">
        {selected.length === 0
          ? t('videoRestore.picker.noneSelected')
          : t('videoRestore.picker.runningTotal', {
              count: selected.length,
              estimate: formatEstimate(totalEstSeconds) || '—',
            })}
      </p>
    </div>
  );
};

export default ModelPicker;
