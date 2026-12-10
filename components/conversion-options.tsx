'use client';

import { Controller, useWatch } from 'react-hook-form';
import { Crop, Scissors, Sparkles } from 'lucide-react';
import InfoTooltip from '@/components/info-tooltip';
import type { EmbeddedVideoFormat } from '@/components/embedded-tool-panel';
import { useLocalization } from '@/i18n/useLocalization';
import { Switch } from '@/components/ui/switch';

type ImageOutputFormat = 'jpg' | 'png' | 'webp' | 'gif' | 'avif' | 'pdf' | 'svg' | 'ico';

/** Every image output the converter knows, with its label (format names are not translated). */
const IMAGE_FORMAT_OPTIONS: ReadonlyArray<{ value: ImageOutputFormat; label: string }> = [
  { value: 'jpg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
  { value: 'webp', label: 'WebP' },
  { value: 'gif', label: 'GIF' },
  { value: 'avif', label: 'AVIF' },
  { value: 'pdf', label: 'PDF' },
  { value: 'svg', label: 'SVG' },
  { value: 'ico', label: 'ICO' },
];

const ConversionOptions: React.FC<{
  fileType: 'image' | 'video' | 'audio';
  control: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  onCropClick?: () => void;
  onTrimClick?: () => void;
  cropStatus?: string;
  trimStatus?: string;
  /** When set (image), the output-format select is locked to this value. */
  lockedFormat?: ImageOutputFormat;
  /** When set (image), the output-format select offers only these, in this order (MM218). */
  allowedFormats?: readonly ImageOutputFormat[];
  /** Rendered directly under the image output-format select (MM218: the JPG cutout note and fill). */
  formatAddon?: React.ReactNode;
  /** When set (video), the output-format select is locked to this value. */
  lockedVideoFormat?: EmbeddedVideoFormat;
  /** When true (image), visually highlight the width/height controls. */
  emphasizeResize?: boolean;
  /** When set (audio), the output-format select is locked to this value. */
  lockedAudioFormat?: string;
  /** Highlight one block (the page's subject): image crop/filter, video speed, audio speed/volume/trim. */
  emphasis?: 'crop' | 'filter' | 'speed' | 'volume' | 'trim';
  /** MM185 (image): a target size is set, so the quality number is not sent and the field is off. */
  qualityDisabled?: boolean;
}> = ({ fileType, control, onCropClick, onTrimClick, cropStatus, trimStatus, lockedFormat, allowedFormats, formatAddon, lockedVideoFormat, emphasizeResize, lockedAudioFormat, emphasis, qualityDisabled }) => {
  const { t } = useLocalization('interface');
  const ring = (key: NonNullable<typeof emphasis>) => (emphasis === key ? ' ring-2 ring-primary' : '');

  if (fileType === 'image') {
    return (
      <div className="space-y-4">
        {/* Crop Button */}
        {onCropClick && (
          <div className={`border border-edge rounded-lg p-4${ring('crop')}`} data-emphasis={emphasis === 'crop' ? 'crop' : undefined}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-medium text-card-foreground flex items-center gap-2">
                  {t('conversionOptions.image.cropping.title')}
                  <InfoTooltip
                    ariaLabel={t('conversionOptions.image.cropping.tooltipAria')}
                    content={t('conversionOptions.image.cropping.tooltip')}
                  />
                </h3>
                <p className="text-sm text-muted-foreground">
                  {cropStatus || t('conversionOptions.image.cropping.selectPortion')}
                </p>
              </div>
              <button
                type="button"
                onClick={onCropClick}
                className="bg-primary text-primary-foreground px-4 py-2 rounded-lg hover:bg-[var(--accent-primary-hover)] flex items-center gap-2"
              >
                <Crop className="w-4 h-4" />
                {cropStatus ? t('conversionOptions.image.cropping.editCrop') : t('conversionOptions.image.cropping.cropImage')}
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
              {t('conversionOptions.image.format.label')}
              <InfoTooltip
                ariaLabel={t('conversionOptions.image.format.tooltipAria')}
                content={t('conversionOptions.image.format.tooltip')}
              />
            </label>
            <Controller
              name="format"
              control={control}
              render={({ field }) => (
                <select
                  {...field}
                  disabled={Boolean(lockedFormat)}
                  aria-disabled={Boolean(lockedFormat)}
                  className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {(allowedFormats
                    ? allowedFormats.map((value) => IMAGE_FORMAT_OPTIONS.find((o) => o.value === value)!)
                    : IMAGE_FORMAT_OPTIONS
                  ).map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              )}
            />
            {lockedFormat && (
              <span className="mt-1 inline-flex items-center gap-1 rounded bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                {t('conversionOptions.image.format.locked', { format: lockedFormat.toUpperCase() })}
              </span>
            )}
            {formatAddon}
          </div>
          <div>
            <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
              {t('conversionOptions.image.quality.label')}
              <InfoTooltip
                ariaLabel={t('conversionOptions.image.quality.tooltipAria')}
                content={t('conversionOptions.image.quality.tooltip')}
              />
            </label>
            <Controller
              name="quality"
              control={control}
              render={({ field: { onChange, value, ...field } }) => (
                <input
                  {...field}
                  type="number"
                  min="1"
                  max="100"
                  value={value || ''}
                  disabled={qualityDisabled}
                  aria-disabled={qualityDisabled}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChange(val === '' ? undefined : Number(val));
                  }}
                  className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring disabled:opacity-60 disabled:cursor-not-allowed"
                />
              )}
            />
            {qualityDisabled && (
              <p className="mt-1 text-xs text-muted-foreground" data-testid="quality-by-target">
                {t('compressTarget.image.qualityByTarget')}
              </p>
            )}
          </div>
        </div>

        {emphasizeResize && (
          <div className="rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-sm text-card-foreground">
            {t('conversionOptions.image.resizeEmphasis')}
          </div>
        )}

        <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2${emphasizeResize ? ' rounded-lg ring-2 ring-primary  p-2' : ''}`}>
          <div>
            <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
              {t('conversionOptions.image.width.label')}
              <InfoTooltip
                ariaLabel={t('conversionOptions.image.width.tooltipAria')}
                content={t('conversionOptions.image.width.tooltip')}
              />
            </label>
            <Controller
              name="width"
              control={control}
              render={({ field: { onChange, value, ...field } }) => (
                <input
                  {...field}
                  type="number"
                  placeholder={t('conversionOptions.image.width.placeholder')}
                  value={value || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChange(val === '' ? undefined : Number(val));
                  }}
                  className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground placeholder:text-muted-foreground focus:ring-2 focus:ring-ring"
                />
              )}
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
              {t('conversionOptions.image.height.label')}
              <InfoTooltip
                ariaLabel={t('conversionOptions.image.height.tooltipAria')}
                content={t('conversionOptions.image.height.tooltip')}
              />
            </label>
            <Controller
              name="height"
              control={control}
              render={({ field: { onChange, value, ...field } }) => (
                <input
                  {...field}
                  type="number"
                  placeholder={t('conversionOptions.image.height.placeholder')}
                  value={value || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChange(val === '' ? undefined : Number(val));
                  }}
                  className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground placeholder:text-muted-foreground focus:ring-2 focus:ring-ring"
                />
              )}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className={emphasis === 'filter' ? 'rounded-lg ring-2 ring-primary p-2' : undefined} data-emphasis={emphasis === 'filter' ? 'filter' : undefined}>
            <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
              {t('conversionOptions.image.filter.label')}
              <InfoTooltip
                ariaLabel={t('conversionOptions.image.filter.tooltipAria')}
                content={t('conversionOptions.image.filter.tooltip')}
              />
            </label>
            <Controller
              name="filter"
              control={control}
              render={({ field }) => (
                <select {...field} className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring">
                  <option value="none">{t('conversionOptions.image.filter.options.none')}</option>
                  <option value="grayscale">{t('conversionOptions.image.filter.options.grayscale')}</option>
                  <option value="sepia">{t('conversionOptions.image.filter.options.sepia')}</option>
                  <option value="blur">{t('conversionOptions.image.filter.options.blur')}</option>
                  <option value="sharpen">{t('conversionOptions.image.filter.options.sharpen')}</option>
                  <option value="swirl">{t('conversionOptions.image.filter.options.swirl')}</option>
                  <option value="barrel-distortion">{t('conversionOptions.image.filter.options.barrel-distortion')}</option>
                  <option value="oil-painting">{t('conversionOptions.image.filter.options.oil-painting')}</option>
                  <option value="vintage">{t('conversionOptions.image.filter.options.vintage')}</option>
                  <option value="emboss">{t('conversionOptions.image.filter.options.emboss')}</option>
                  <option value="charcoal">{t('conversionOptions.image.filter.options.charcoal')}</option>
                  <option value="sketch">{t('conversionOptions.image.filter.options.sketch')}</option>
                  <option value="rotate-45º">{t('conversionOptions.image.filter.options.rotate-45º')}</option>
                  <option value="rotate-90º">{t('conversionOptions.image.filter.options.rotate-90º')}</option>
                  <option value="rotate-180º">{t('conversionOptions.image.filter.options.rotate-180º')}</option>
                  <option value="rotate-270º">{t('conversionOptions.image.filter.options.rotate-270º')}</option>
                </select>
              )}
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
              {t('conversionOptions.image.tint.label')}
              <InfoTooltip
                ariaLabel={t('conversionOptions.image.tint.tooltipAria')}
                content={t('conversionOptions.image.tint.tooltip')}
              />
            </label>
            <Controller
              name="tint"
              control={control}
              render={({ field }) => (
                <input
                  {...field}
                  type="color"
                  className="w-full p-1 border border-input rounded-lg h-10 bg-input focus:ring-2 focus:ring-ring"
                />
              )}
            />
          </div>
        </div>
      </div>
    );
  }

  if (fileType === 'video') {
    return (
      <VideoConversionOptions
        control={control}
        onTrimClick={onTrimClick}
        trimStatus={trimStatus}
        lockedFormat={lockedVideoFormat}
        emphasizeSpeed={emphasis === 'speed'}
      />
    );
  }

  if (fileType === 'audio') {
    return (
      <div className="space-y-4">
        {/* Trim Button */}
        {onTrimClick && (
          <div className={`border border-edge rounded-lg p-4${ring('trim')}`} data-emphasis={emphasis === 'trim' ? 'trim' : undefined}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-medium text-card-foreground flex items-center gap-2">
                  {t('conversionOptions.audio.trimming.title')}
                  <InfoTooltip
                    ariaLabel={t('conversionOptions.audio.trimming.tooltipAria')}
                    content={t('conversionOptions.audio.trimming.tooltip')}
                  />
                </h3>
                <p className="text-sm text-muted-foreground">
                  {trimStatus || t('conversionOptions.audio.trimming.selectPortion')}
                </p>
              </div>
              <button
                type="button"
                onClick={onTrimClick}
                className="bg-primary text-primary-foreground px-4 py-2 rounded-lg hover:bg-[var(--accent-primary-hover)] flex items-center gap-2"
              >
                <Scissors className="w-4 h-4" />
                {trimStatus ? t('conversionOptions.audio.trimming.editTrim') : t('conversionOptions.audio.trimming.trimAudio')}
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
              {t('conversionOptions.audio.format.label')}
              <InfoTooltip
                ariaLabel={t('conversionOptions.audio.format.tooltipAria')}
                content={t('conversionOptions.audio.format.tooltip')}
              />
            </label>
            <Controller
              name="format"
              control={control}
              render={({ field }) => (
                <select
                  {...field}
                  disabled={Boolean(lockedAudioFormat)}
                  aria-disabled={Boolean(lockedAudioFormat)}
                  className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <option value="mp3">MP3</option>
                  <option value="wav">WAV</option>
                  <option value="aac">AAC</option>
                  <option value="ogg">OGG</option>
                  <option value="flac">FLAC</option>
                  <option value="opus">OPUS</option>
                  <option value="alac">ALAC</option>
                </select>
              )}
            />
            {lockedAudioFormat && (
              <p className="mt-1 text-xs text-muted-foreground">
                {t('conversionOptions.image.format.locked', { format: lockedAudioFormat.toUpperCase() })}
              </p>
            )}
          </div>
          <div>
            <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
              {t('conversionOptions.audio.bitrate.label')}
              <InfoTooltip
                ariaLabel={t('conversionOptions.audio.bitrate.tooltipAria')}
                content={t('conversionOptions.audio.bitrate.tooltip')}
              />
            </label>
            <Controller
              name="bitrate"
              control={control}
              render={({ field }) => (
                <select {...field} className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring">
                  <option value="128">128</option>
                  <option value="192">192</option>
                  <option value="256">256</option>
                  <option value="320">320</option>
                </select>
              )}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className={emphasis === 'speed' ? 'rounded-lg ring-2 ring-primary p-2' : undefined} data-emphasis={emphasis === 'speed' ? 'speed' : undefined}>
            <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
              {t('conversionOptions.audio.speed.label')}
              <InfoTooltip
                ariaLabel={t('conversionOptions.audio.speed.tooltipAria')}
                content={t('conversionOptions.audio.speed.tooltip')}
              />
            </label>
            <Controller
              name="speed"
              control={control}
              render={({ field: { onChange, value, ...field } }) => (
                <input
                  {...field}
                  type="number"
                  min="0.25"
                  max="4"
                  step="0.25"
                  value={value || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChange(val === '' ? 1 : Number(val));
                  }}
                  className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring"
                />
              )}
            />
          </div>
          <div className={emphasis === 'volume' ? 'rounded-lg ring-2 ring-primary p-2' : undefined} data-emphasis={emphasis === 'volume' ? 'volume' : undefined}>
            <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
              {t('conversionOptions.audio.volume.label')}
              <InfoTooltip
                ariaLabel={t('conversionOptions.audio.volume.tooltipAria')}
                content={t('conversionOptions.audio.volume.tooltip')}
              />
            </label>
            <Controller
              name="volume"
              control={control}
              render={({ field: { onChange, value, ...field } }) => (
                <input
                  {...field}
                  type="number"
                  min="0.1"
                  max="2"
                  step="0.1"
                  value={value || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChange(val === '' ? 1 : Number(val));
                  }}
                  className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring"
                />
              )}
            />
          </div>
        </div>
      </div>
    );
  }

  return null;
};

interface VideoConversionOptionsProps {
  control: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  onTrimClick?: () => void;
  trimStatus?: string;
  /** When set, the output-format select is locked to this value. */
  lockedFormat?: EmbeddedVideoFormat;
  /** Highlight the playback-speed control (the change-video-speed page). */
  emphasizeSpeed?: boolean;
}

// VideoConversionOptions lives in its own component so we can call useWatch
// without breaking the rules of hooks when the parent renders a different
// fileType branch. It also keeps the GIF-only fields close to the format
// dropdown that gates them.
const VideoConversionOptions: React.FC<VideoConversionOptionsProps> = ({ control, onTrimClick, trimStatus, lockedFormat, emphasizeSpeed }) => {
  const { t } = useLocalization('interface');
  const format = useWatch({ control, name: 'format' });
  const isGIF = format === 'gif';

  return (
    <div className="space-y-4">
      {/* Trim Button */}
      {onTrimClick && (
        <div className="border border-edge rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-medium text-card-foreground flex items-center gap-2">
                {t('conversionOptions.video.trimming.title')}
                <InfoTooltip
                  ariaLabel={t('conversionOptions.video.trimming.tooltipAria')}
                  content={t('conversionOptions.video.trimming.tooltip')}
                />
              </h3>
              <p className="text-sm text-muted-foreground">
                {trimStatus || t('conversionOptions.video.trimming.selectPortion')}
              </p>
            </div>
            <button
              type="button"
              onClick={onTrimClick}
              className="bg-primary text-primary-foreground px-4 py-2 rounded-lg hover:bg-[var(--accent-primary-hover)] flex items-center gap-2"
            >
              <Scissors className="w-4 h-4" />
              {trimStatus ? t('conversionOptions.video.trimming.editTrim') : t('conversionOptions.video.trimming.trimVideo')}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
            {t('conversionOptions.video.format.label')}
            <InfoTooltip
              ariaLabel={t('conversionOptions.video.format.tooltipAria')}
              content={t('conversionOptions.video.format.tooltip')}
            />
          </label>
          <Controller
            name="format"
            control={control}
            render={({ field }) => (
              <select
                {...field}
                disabled={Boolean(lockedFormat)}
                aria-disabled={Boolean(lockedFormat)}
                className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <option value="mp4">{t('conversionOptions.video.format.options.mp4')}</option>
                <option value="webm">{t('conversionOptions.video.format.options.webm')}</option>
                <option value="avi">{t('conversionOptions.video.format.options.avi')}</option>
                <option value="mov">{t('conversionOptions.video.format.options.mov')}</option>
                <option value="mkv">{t('conversionOptions.video.format.options.mkv')}</option>
                <option value="flv">{t('conversionOptions.video.format.options.flv')}</option>
                <option value="wmv">{t('conversionOptions.video.format.options.wmv')}</option>
                <option value="prores">{t('conversionOptions.video.format.options.prores')}</option>
                <option value="dnxhd">{t('conversionOptions.video.format.options.dnxhd')}</option>
                <option value="gif">{t('conversionOptions.video.format.options.gif')}</option>
              </select>
            )}
          />
          {lockedFormat && (
            <span className="mt-1 inline-flex items-center gap-1 rounded bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              {t('conversionOptions.video.format.locked', { format: lockedFormat.toUpperCase() })}
            </span>
          )}
        </div>
        <div>
          <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
            {t('conversionOptions.video.quality.label')}
            <InfoTooltip
              ariaLabel={t('conversionOptions.video.quality.tooltipAria')}
              content={t('conversionOptions.video.quality.tooltip')}
            />
          </label>
          <Controller
            name="quality"
            control={control}
            render={({ field }) => (
              <select {...field} disabled={isGIF} className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring disabled:opacity-50">
                <option value="low">{t('conversionOptions.video.quality.options.low')}</option>
                <option value="medium">{t('conversionOptions.video.quality.options.medium')}</option>
                <option value="high">{t('conversionOptions.video.quality.options.high')}</option>
              </select>
            )}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
            {t('conversionOptions.video.width.label')}
            <InfoTooltip
              ariaLabel={t('conversionOptions.video.width.tooltipAria')}
              content={t('conversionOptions.video.width.tooltip')}
            />
          </label>
          <Controller
            name="width"
            control={control}
            render={({ field: { onChange, value, ...field } }) => (
              <input
                {...field}
                type="number"
                placeholder={t('conversionOptions.video.width.placeholder')}
                value={value || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  onChange(val === '' ? undefined : Number(val));
                }}
                className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground placeholder:text-muted-foreground focus:ring-2 focus:ring-ring"
              />
            )}
          />
        </div>
        <div>
          <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
            {t('conversionOptions.video.height.label')}
            <InfoTooltip
              ariaLabel={t('conversionOptions.video.height.tooltipAria')}
              content={t('conversionOptions.video.height.tooltip')}
            />
          </label>
          <Controller
            name="height"
            control={control}
            render={({ field: { onChange, value, ...field } }) => (
              <input
                {...field}
                type="number"
                placeholder={isGIF ? t('conversionOptions.video.height.placeholderGif') : t('conversionOptions.video.height.placeholder')}
                disabled={isGIF}
                value={value || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  onChange(val === '' ? undefined : Number(val));
                }}
                className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground placeholder:text-muted-foreground focus:ring-2 focus:ring-ring disabled:opacity-50"
              />
            )}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className={emphasizeSpeed ? 'rounded-lg ring-2 ring-primary p-2' : undefined} data-emphasis={emphasizeSpeed ? 'speed' : undefined}>
          <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
            {t('conversionOptions.video.speed.label')}
            <InfoTooltip
              ariaLabel={t('conversionOptions.video.speed.tooltipAria')}
              content={t('conversionOptions.video.speed.tooltip')}
            />
          </label>
          <Controller
            name="speed"
            control={control}
            render={({ field: { onChange, value, ...field } }) => (
              <input
                {...field}
                type="number"
                min="0.25"
                max="4"
                step="0.25"
                disabled={isGIF}
                value={value || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  onChange(val === '' ? 1 : Number(val));
                }}
                className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring disabled:opacity-50"
              />
            )}
          />
        </div>
        <div className="flex items-center gap-2">
          <Controller
            name="preserveAspectRatio"
            control={control}
            render={({ field: { onChange, value, ...field } }) => (
              <div className="flex flex-row justify-start items-center space-x-2">
                <Switch {...field} checked={value || false} onCheckedChange={onChange} />
                <span className="text-sm text-card-foreground">{t('conversionOptions.video.preserveAspectRatio.label')}</span>
              </div>
            )}
          />
          <InfoTooltip
            ariaLabel={t('conversionOptions.video.preserveAspectRatio.tooltipAria')}
            content={t('conversionOptions.video.preserveAspectRatio.tooltip')}
          />
        </div>
      </div>

      {isGIF && (
        <div className="border border-premium/30 bg-premium/8 rounded-lg p-4 space-y-4">
          <div className="flex items-start gap-2">
            <Sparkles className="w-4 h-4 text-premium mt-0.5 shrink-0" />
            <div>
              <h3 className="font-medium text-card-foreground flex items-center gap-2">
                {t('conversionOptions.video.gif.title')}
                <InfoTooltip
                  ariaLabel={t('conversionOptions.video.gif.tooltipAria')}
                  content={t('conversionOptions.video.gif.tooltip')}
                />
              </h3>
              <p className="text-sm text-muted-foreground">
                {t('conversionOptions.video.gif.subtitle')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
                {t('conversionOptions.video.gif.width.label')}
                <InfoTooltip
                  ariaLabel={t('conversionOptions.video.gif.width.tooltipAria')}
                  content={t('conversionOptions.video.gif.width.tooltip')}
                />
              </label>
              <Controller
                name="gif.width"
                control={control}
                render={({ field: { onChange, value, ...field } }) => (
                  <input
                    {...field}
                    type="number"
                    min="16"
                    max="2000"
                    value={value ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      onChange(val === '' ? undefined : Number(val));
                    }}
                    className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring"
                  />
                )}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
                {t('conversionOptions.video.gif.fps.label')}
                <InfoTooltip
                  ariaLabel={t('conversionOptions.video.gif.fps.tooltipAria')}
                  content={t('conversionOptions.video.gif.fps.tooltip')}
                />
              </label>
              <Controller
                name="gif.fps"
                control={control}
                render={({ field: { onChange, value, ...field } }) => (
                  <input
                    {...field}
                    type="number"
                    min="1"
                    max="50"
                    value={value ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      onChange(val === '' ? undefined : Number(val));
                    }}
                    className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring"
                  />
                )}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
                {t('conversionOptions.video.gif.colors.label')}
                <InfoTooltip
                  ariaLabel={t('conversionOptions.video.gif.colors.tooltipAria')}
                  content={t('conversionOptions.video.gif.colors.tooltip')}
                />
              </label>
              <Controller
                name="gif.colors"
                control={control}
                render={({ field: { onChange, value, ...field } }) => (
                  <input
                    {...field}
                    type="number"
                    min="2"
                    max="256"
                    value={value ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      onChange(val === '' ? undefined : Number(val));
                    }}
                    className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring"
                  />
                )}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
                {t('conversionOptions.video.gif.delay.label')}
                <InfoTooltip
                  ariaLabel={t('conversionOptions.video.gif.delay.tooltipAria')}
                  content={t('conversionOptions.video.gif.delay.tooltip')}
                />
              </label>
              <Controller
                name="gif.delay"
                control={control}
                render={({ field: { onChange, value, ...field } }) => (
                  <input
                    {...field}
                    type="number"
                    min="1"
                    max="100"
                    value={value ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      onChange(val === '' ? undefined : Number(val));
                    }}
                    className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring"
                  />
                )}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
                {t('conversionOptions.video.gif.optimize.label')}
                <InfoTooltip
                  ariaLabel={t('conversionOptions.video.gif.optimize.tooltipAria')}
                  content={t('conversionOptions.video.gif.optimize.tooltip')}
                />
              </label>
              <Controller
                name="gif.optimize"
                control={control}
                render={({ field: { onChange, value, ...field } }) => (
                  <select
                    {...field}
                    value={value ?? 3}
                    onChange={(e) => onChange(Number(e.target.value))}
                    className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring"
                  >
                    <option value={1}>{t('conversionOptions.video.gif.optimize.options.1')}</option>
                    <option value={2}>{t('conversionOptions.video.gif.optimize.options.2')}</option>
                    <option value={3}>{t('conversionOptions.video.gif.optimize.options.3')}</option>
                  </select>
                )}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ConversionOptions;
