'use client';

import { AlertTriangle, Loader2 } from "lucide-react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { Trans } from "react-i18next";
import { zodResolver } from "@hookform/resolvers/zod";
import { imageConversionSchema } from "@/schemas/imageSchema";
import ConversionOptions from "@/components/conversion-options";
import ImageCropModal from "@/components/image-crop-modal";
import InfoTooltip from "@/components/info-tooltip";
import FaceSelectionOverlay from "@/components/face-selection-overlay";
import RemoveObjectOverlay, { type RemoveObjectRectangle } from "@/components/remove-object-overlay";
import useDetectFaces, { type FaceDetectionResponse } from "@/lib/useDetectFaces";
import type { ConversionFormData } from "@/schemas/types";
import { mergeDefaults, imageFormDefaults } from "@/lib/assistant/toolOptions/prefill";
import type { ImageFormPresets } from "@/components/embedded-tool-panel";
import { useEffect, useRef, useState } from "react";
import { useLocalization } from "@/i18n/useLocalization";
import { Segmented } from "@/components/darkroom/segmented";
import { CUTOUT_FILLS, CUTOUT_FORMATS } from "@/lib/assistant/toolOptions/fields";
import { CompressTargetField } from "@/components/compress-target-field";
import {
  IMAGE_SIZE_PRESETS,
  IMAGE_TARGET_BOUNDS,
  IMAGE_TARGET_FORMATS,
  KB,
  alreadyUnderTarget,
  compressTags,
  formatDecimalSize,
  imagePresetForBytes,
  targetBytesFrom,
  type ImagePresetId,
} from "@/lib/compressPresets";
import { EVENTS, normalizeMediaKind, safeFileExtension, useToolAnalytics } from "@/lib/analytics";
import { useUpscaleFeatures } from "@/lib/features/useUpscaleFeatures";
import { useImagePixelSize } from "@/lib/useImagePixelSize";
import {
  effectiveUpscaleScale,
  largestFittingScale,
  offeredUpscaleScales,
  upscaleFits,
  type UpscaleScale,
} from "@/lib/image/upscale";
import type { CompressTargetProps } from "@/lib/analytics/events";

type FaceSelectionMode = 'all' | 'only_selected' | 'all_except_selected';

interface CropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

const EXIF_TIFF_FIELDS = [
  'ImageDescription', 'Make', 'Model', 'Software', 'Artist', 'Copyright', 'Orientation', 'DateTime',
  'DateTimeOriginal', 'CreateDate', 'ModifyDate', 'SubSecTime', 'SubSecTimeOriginal', 'SubSecTimeDigitized',
  'OffsetTime', 'OffsetTimeOriginal', 'OffsetTimeDigitized', 'ExposureTime', 'FNumber', 'ExposureProgram',
  'ISO', 'SensitivityType', 'RecommendedExposureIndex', 'ExifVersion', 'ShutterSpeedValue', 'ApertureValue',
  'BrightnessValue', 'ExposureCompensation', 'MaxApertureValue', 'SubjectDistance', 'MeteringMode',
  'LightSource', 'Flash', 'FocalLength', 'FocalLengthIn35mmFormat', 'SubjectArea', 'MakerNote',
  'UserComment', 'FlashpixVersion', 'ColorSpace', 'ExifImageWidth', 'ExifImageHeight', 'SensingMethod',
  'FileSource', 'SceneType', 'CustomRendered', 'ExposureMode', 'WhiteBalance', 'DigitalZoomRatio',
  'SceneCaptureType', 'GainControl', 'Contrast', 'Saturation', 'Sharpness', 'SubjectDistanceRange',
  'LensMake', 'LensModel', 'LensSerialNumber', 'CameraOwnerName', 'BodySerialNumber',
];

const GPS_FIELDS = [
  'GPSVersionID', 'GPSLatitudeRef', 'GPSLatitude', 'GPSLongitudeRef', 'GPSLongitude', 'GPSAltitudeRef',
  'GPSAltitude', 'GPSTimeStamp', 'GPSSatellites', 'GPSStatus', 'GPSMeasureMode', 'GPSDOP', 'GPSSpeedRef',
  'GPSSpeed', 'GPSTrackRef', 'GPSTrack', 'GPSImgDirectionRef', 'GPSImgDirection', 'GPSMapDatum',
  'GPSDestLatitudeRef', 'GPSDestLatitude', 'GPSDestLongitudeRef', 'GPSDestLongitude', 'GPSDestBearingRef',
  'GPSDestBearing', 'GPSDestDistanceRef', 'GPSDestDistance', 'GPSProcessingMethod', 'GPSAreaInformation',
  'GPSDateStamp', 'GPSDifferential', 'GPSHPositioningError',
];

const ADVANCED_TAG_PLACEHOLDERS = ['IPTC:Headline', 'IPTC:Caption-Abstract', 'XMP:CreatorTool', 'XMP:Rights', 'MakerNotes:OwnerName'];

const pruneEmptyValues = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(pruneEmptyValues).filter(item => item !== undefined);
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .map(([key, entryValue]) => [key, pruneEmptyValues(entryValue)] as const)
      .filter(([, entryValue]) => entryValue !== undefined);
    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
  }
  if (value === '' || value === null || value === undefined) {
    return undefined;
  }
  return value;
};

// Form components for each file type
const ImageConversionForm: React.FC<{
  /** `compress` tags a compress-image job for analytics (MM185). */
  onSubmit: (data: ConversionFormData, compress?: CompressTargetProps) => void;
  isLoading: boolean;
  imageUrl?: string;
  file?: File;
  /** Tool-page preset/lock configuration (embedded SEO landing pages). */
  presets?: ImageFormPresets;
}> = ({ onSubmit, isLoading, imageUrl, file, presets }) => {
  const { t, formatNumber } = useLocalization(['interface', 'error', 'accessibility']);
  const { track } = useToolAnalytics();
  const lockedFormat = presets?.lockedOutputFormat;
  const lockedAIOperation = Boolean(presets?.lockedAIImageOperation);
  const initialFormat = lockedFormat ?? presets?.defaultOutputFormat ?? 'jpg';
  const initialAIOperation = presets?.defaultAIImageOperation ?? 'none';
  const [showCropModal, setShowCropModal] = useState(false);
  const [cropArea, setCropArea] = useState<CropArea | null>(null);
  const [showAdvancedMetadata, setShowAdvancedMetadata] = useState(false);
  const [faceDetection, setFaceDetection] = useState<FaceDetectionResponse | null>(null);
  const [selectedFaceIds, setSelectedFaceIds] = useState<string[]>([]);
  const [faceSelectionMode, setFaceSelectionMode] = useState<FaceSelectionMode>('all');
  const [faceDetectError, setFaceDetectError] = useState<string | null>(null);
  const [removeObjectRects, setRemoveObjectRects] = useState<RemoveObjectRectangle[]>([]);
  const [removeObjectError, setRemoveObjectError] = useState<string | null>(null);
  // React Query returns a new mutation-result object every render; only the
  // method references are stable. Destructure them so useEffect deps don't
  // churn and trigger an infinite re-render loop.
  const {
    mutateAsync: detectFacesAsync,
    reset: resetDetectFaces,
    isPending: isDetectingFaces,
  } = useDetectFaces();

  const { control, handleSubmit, setValue, getValues, clearErrors, unregister, formState: { errors } } = useForm({
    resolver: zodResolver(imageConversionSchema),
    shouldUnregister: true,
    defaultValues: mergeDefaults({
      format: initialFormat,
      quality: presets?.defaultQuality ?? 85,
      width: presets?.defaultWidth,
      height: presets?.defaultHeight,
      filter: (presets?.defaultFilter ?? 'none') as 'none',
      tint: '#000000',
      textOverlay: {
        text: '',
        size: 48,
        color: '#ffffff',
        strokeColor: '#000000',
        strokeWidth: 0,
        gravity: 'South' as const,
        font: 'default' as const,
        x: 0,
        y: 0,
      },
      metadataMode: (presets?.defaultMetadataMode ?? 'keep') as 'keep' | 'strip' | 'custom',
      metadata: {
        title: '',
        author: '',
        description: '',
        copyright: '',
        comment: '',
        keywords: '',
        exifTiff: {},
        gpsLocation: {},
        iptc: {},
        advanced: {},
      },
      gpsOptions: {
        removeLocationData: false,
        replaceLocationData: false,
        roundLocationPrecision: false,
        precisionDecimals: 3,
        removeCaptureDirection: false,
        removeGpsTimestamp: false,
        removeAltitude: false,
        removeDestinationFields: false,
      },
      advancedTags: {},
      vectorize: {
        threshold: 50,
        turdSize: 2,
      },
      ai: {
        enabled: initialAIOperation !== 'none',
        operation: initialAIOperation,
        faceMode: 'blur' as const,
        backgroundModel: 'birefnet-general' as const,
        upscaleScale: 4 as const,
        upscaleModel: 'realesrgan-x4plus' as const,
        textDetect: 'pii' as const,
        textRedaction: 'blackbox' as const,
        faceSelection: {
          sessionId: undefined,
          selectionMode: 'all' as const,
          selectedFaceIds: [] as string[],
        },
      },
    }, presets?.options ? imageFormDefaults(presets.options) : undefined) as never,
    mode: 'onChange',
  });
  const metadataMode = useWatch({ control, name: 'metadataMode' });
  const replaceLocationData = useWatch({ control, name: 'gpsOptions.replaceLocationData' });
  const aiOperation = useWatch({ control, name: 'ai.operation' });
  const aiUpscaleScale = useWatch({ control, name: 'ai.upscaleScale' });
  const aiUpscaleModel = useWatch({ control, name: 'ai.upscaleModel' });
  const selectedFormat = useWatch({ control, name: 'format' });
  const previousAIOperation = useRef<string | undefined>(undefined);
  // MM218: the JPG cutout's fill lives here (it is not a registered field), seeded from a Medi prefill.
  const [backgroundFill, setBackgroundFill] = useState<(typeof CUTOUT_FILLS)[number]>(
    presets?.options?.backgroundFill === 'black' ? 'black' : 'white',
  );
  // MM218: the background remover saves PNG, WebP (both transparent) or JPG on white or black.
  const isCutout = aiOperation === 'remove_background';
  const cutoutFormats = isCutout && !lockedFormat
    ? (presets?.allowedOutputFormats?.length ? presets.allowedOutputFormats : CUTOUT_FORMATS)
    : presets?.allowedOutputFormats;
  // PDF, SVG (vectorize), and ICO outputs ignore AI, text overlay, and metadata
  // editing, so hide those sections when one is selected to keep the form focused.
  const showImageEditing =
    selectedFormat !== 'pdf' && selectedFormat !== 'svg' && selectedFormat !== 'ico';
  // MM185: the compress-image page aims at a size in KB (JPG and WebP), instead of the quality number.
  const targetSizeBytes = useWatch({ control, name: 'targetSizeBytes' }) as number | undefined;
  const targetKB: number | '' = typeof targetSizeBytes === 'number' ? targetSizeBytes / KB : '';
  const targetFormatOk = (IMAGE_TARGET_FORMATS as readonly string[]).includes(selectedFormat);
  const imageTargetActive = Boolean(presets?.targetSize) && targetFormatOk && typeof targetSizeBytes === 'number';
  const activeImagePreset = imagePresetForBytes(targetSizeBytes)?.id ?? null;
  const setTargetKB = (value: number | '') => {
    const bytes = targetBytesFrom(value, KB, IMAGE_TARGET_BOUNDS);
    setValue('targetSizeBytes', bytes ?? undefined, { shouldValidate: true });
  };
  const imageChips = presets?.targetSize
    ? IMAGE_SIZE_PRESETS.map((p) => ({ id: p.id, value: p.bytes / KB, label: formatDecimalSize(p.bytes, formatNumber, t) }))
    : [];
  const underImageTarget = imageTargetActive && file ? alreadyUnderTarget(file.size, targetSizeBytes!) : false;
  // MM195: the upscaler offers 8x only while the server has it on, and greys out any size whose
  // result would pass the server's limit for the chosen image (read here, in the browser).
  const isUpscale = aiOperation === 'ai_upscale';
  const upscale = useUpscaleFeatures(isUpscale);
  const imageSize = useImagePixelSize(imageUrl, isUpscale);
  const upscaleOffered = offeredUpscaleScales(upscale.eightOn);
  // The visitor's choice stays in the form; what runs is the largest offered size at or under it
  // that fits (a linked 8 while 8x is off runs at 4, a 4 on a very large photo at 2).
  const upscaleScale = effectiveUpscaleScale(aiUpscaleScale, imageSize, upscale.maxPixels, upscale.eightOn);
  const upscaleLargest = largestFittingScale(imageSize, upscale.maxPixels, upscale.eightOn);
  const upscaleBlocked = isUpscale && upscaleScale === null;
  const upscaleLimitShown = isUpscale && imageSize !== null && upscale.maxPixels !== null && upscaleLargest !== upscaleOffered[upscaleOffered.length - 1];
  const upscaleSizeArgs = imageSize && upscale.maxPixels
    ? {
        width: formatNumber(imageSize.width),
        height: formatNumber(imageSize.height),
        // Whole megapixels, as the API's own message counts them (67 at the default).
        limit: formatNumber(Math.floor(upscale.maxPixels / 1_000_000)),
        largest: upscaleLargest ?? 0,
      }
    : null;
  // The side of the largest square 8x takes (1024 at the default limit of 67,108,864 pixels).
  const eightSide = upscale.maxPixels ? Math.floor(Math.sqrt(upscale.maxPixels / 64)) : null;
  const eightMethod = upscaleScale === 8 ? upscale.methods[String(aiUpscaleModel ?? 'realesrgan-x4plus')] : undefined;

  useEffect(() => {
    // Keep ai.enabled in sync with the operation selection so the API can rely
    // on a single boolean to route the job.
    const active = aiOperation && aiOperation !== 'none';
    setValue('ai.enabled', !!active);
    if (active && aiOperation === 'ai_upscale') {
      // AI Upscale always writes PNG.
      setValue('format', 'png');
    }
    if (active && aiOperation === 'remove_background') {
      // MM218: the cutout is PNG, WebP or JPG. Choosing the operation starts on PNG (transparent);
      // a page that opens on it keeps the cutout format it was given (a Medi prefill), else PNG.
      const current = getValues('format');
      const previous = previousAIOperation.current;
      const switchedTo = previous !== undefined && previous !== aiOperation;
      if (switchedTo || !(CUTOUT_FORMATS as readonly string[]).includes(current)) setValue('format', 'png');
    }
    previousAIOperation.current = aiOperation;
    if (aiOperation !== 'face_privacy') {
      // Drop any in-flight face selection if the user switches to another op
      // so we don't accidentally send a stale session to /upload. Use
      // functional / conditional setters so a no-op (already cleared) does
      // NOT create a fresh array/object reference and trigger a re-render
      // loop.
      setFaceDetection((prev) => (prev === null ? prev : null));
      setSelectedFaceIds((prev) => (prev.length === 0 ? prev : []));
      setFaceSelectionMode((prev) => (prev === 'all' ? prev : 'all'));
      setFaceDetectError((prev) => (prev === null ? prev : null));
      resetDetectFaces();
    }
    if (aiOperation !== 'remove_object') {
      // Clear any in-progress rectangles when switching away so a different
      // op doesn't accidentally inherit them, and use the conditional-setter
      // trick to avoid a re-render loop.
      setRemoveObjectRects((prev) => (prev.length === 0 ? prev : []));
      setRemoveObjectError((prev) => (prev === null ? prev : null));
    }
  }, [aiOperation, setValue, getValues, resetDetectFaces]);

  useEffect(() => {
    // The detect session is bound to the exact bytes of the chosen file. If
    // the user picks a different file, force them to re-detect. Conditional
    // setters avoid spurious re-renders when the state is already clean.
    setFaceDetection((prev) => (prev === null ? prev : null));
    setSelectedFaceIds((prev) => (prev.length === 0 ? prev : []));
    setFaceDetectError((prev) => (prev === null ? prev : null));
    resetDetectFaces();
    // Rectangles target a specific image, so reset them when the file changes
    // too.
    setRemoveObjectRects((prev) => (prev.length === 0 ? prev : []));
    setRemoveObjectError((prev) => (prev === null ? prev : null));
  }, [file, resetDetectFaces]);

  useEffect(() => {
    if (metadataMode !== 'custom') {
      clearErrors(['metadata', 'gpsOptions', 'advancedTags']);
      unregister(['metadata', 'gpsOptions', 'advancedTags']);
      setShowAdvancedMetadata(false);
    }
  }, [clearErrors, metadataMode, unregister]);

  const handleDetectFaces = async () => {
    if (!file) {
      setFaceDetectError('Choose an image first.');
      return;
    }
    setFaceDetectError(null);
    try {
      const result = await detectFacesAsync(file);
      setFaceDetection(result);
      setSelectedFaceIds([]);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Face detection failed';
      setFaceDetectError(message);
      setFaceDetection(null);
    }
  };

  const onSubmitHandler = (data: unknown) => {
    const formData = { ...(data as Record<string, unknown>) };

    // Add crop data if it exists
    if (cropArea) {
      formData.crop = cropArea;
    }

    if (formData.metadataMode !== 'custom') {
      delete formData.metadata;
      delete formData.gpsOptions;
      delete formData.advancedTags;
    } else {
      formData.metadata = pruneEmptyValues(formData.metadata);
      formData.gpsOptions = pruneEmptyValues(formData.gpsOptions);
      formData.advancedTags = pruneEmptyValues(formData.advancedTags);
    }

    // Only attach faceSelection for face_privacy. For non-"all" selection
    // modes we require a session ID so the backend can reuse the same boxes
    // the user just confirmed in the overlay.
    const ai = formData.ai as Record<string, unknown> | undefined;
    if (ai && ai.operation === 'face_privacy') {
      const selection = {
        sessionId: faceDetection?.faceDetectionSessionId,
        selectionMode: faceSelectionMode,
        selectedFaceIds,
      };
      if (faceSelectionMode !== 'all' && !selection.sessionId) {
        setFaceDetectError('Detect faces first to use selected-face mode.');
        return;
      }
      ai.faceSelection = selection;
    } else if (ai) {
      delete ai.faceSelection;
    }

    // MM195: the size that runs is the one the form shows selected (see effectiveUpscaleScale).
    if (ai && ai.operation === 'ai_upscale') {
      if (upscaleScale === null) return;
      ai.upscaleScale = upscaleScale;
    }

    // MM218: the fill only means something for a JPG cutout; PNG and WebP keep transparency.
    if (ai && ai.operation === 'remove_background' && formData.format === 'jpg') {
      ai.backgroundFill = backgroundFill;
    } else if (ai) {
      delete ai.backgroundFill;
    }

    // remove_object: require at least one rectangle and ship the normalized
    // coordinates only (drop the UI-only id field so the backend payload is
    // clean).
    if (ai && ai.operation === 'remove_object') {
      if (removeObjectRects.length === 0) {
        setRemoveObjectError('Draw at least one rectangle over the object you want to remove.');
        return;
      }
      setRemoveObjectError(null);
      ai.removeObjectMask = {
        rectangles: removeObjectRects.map(({ x, y, width, height }) => ({ x, y, width, height })),
      };
    } else if (ai) {
      delete ai.removeObjectMask;
    }

    // MM185: a target replaces the quality number; it only goes with JPG and WebP, and a file
    // already at or under it is stopped here with a note.
    let compress: CompressTargetProps | undefined;
    if (presets?.targetSize) {
      const target = typeof formData.targetSizeBytes === 'number' && targetFormatOk ? formData.targetSizeBytes : undefined;
      if (target === undefined) delete formData.targetSizeBytes;
      if (target !== undefined && file && alreadyUnderTarget(file.size, target)) {
        track(
          EVENTS.FILE_REJECTED,
          { reason: 'already_under_target', file_extension: safeFileExtension(file.name), size_bytes: file.size, limit_bytes: target },
          { media_kind: normalizeMediaKind('image') },
        );
        return;
      }
      compress = compressTags(target, target !== undefined ? (imagePresetForBytes(target)?.id ?? null) : null);
    } else {
      delete formData.targetSizeBytes;
    }

    console.log('Image form submitted with data:', formData);
    onSubmit(formData as ConversionFormData, compress);
  };

  const onErrorHandler = (errors: Record<string, { message?: string }>) => {
    console.log('Image form validation errors:', errors);
  };

  const handleCropSave = (newCropArea: CropArea) => {
    setCropArea(newCropArea);
    setValue('crop', newCropArea);
  };

  const handleCropClick = () => {
    if (imageUrl) {
      setShowCropModal(true);
    }
  };

  const getCropStatus = (): string | undefined => {
    if (!cropArea) return undefined;
    return t('interface:imageForm.cropStatus', {
      width: cropArea.width,
      height: cropArea.height,
      x: cropArea.x,
      y: cropArea.y,
    });
  };

  const renderTextInput = (name: string, label: string, placeholder?: string) => (
    <Controller
      name={name as never}
      control={control}
      render={({ field }) => (
        <label className="block">
          <span className="block text-sm font-medium mb-1 text-card-foreground">{label}</span>
          <input
            {...field}
            value={typeof field.value === 'string' || typeof field.value === 'number' ? field.value : ''}
            placeholder={placeholder}
            className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground placeholder:text-muted-foreground focus:ring-2 focus:ring-ring"
          />
        </label>
      )}
    />
  );

  const renderNumberInput = (name: string, label: string, min?: number, max?: number, step = '1') => (
    <Controller
      name={name as never}
      control={control}
      render={({ field: { onChange, value, ...field } }) => (
        <label className="block">
          <span className="block text-sm font-medium mb-1 text-card-foreground">{label}</span>
          <input
            {...field}
            type="number"
            min={min}
            max={max}
            step={step}
            value={typeof value === 'number' || typeof value === 'string' ? value : ''}
            onChange={(event) => onChange(event.target.value === '' ? undefined : Number(event.target.value))}
            className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring"
          />
        </label>
      )}
    />
  );

  const renderCheckbox = (name: string, label: string) => (
    <Controller
      name={name as never}
      control={control}
      render={({ field }) => (
        <label className="flex items-center gap-2 text-sm text-card-foreground">
          <input
            type="checkbox"
            checked={Boolean(field.value)}
            onChange={(event) => field.onChange(event.target.checked)}
            className="rounded border-input bg-input focus:ring-2 focus:ring-ring"
          />
          {label}
        </label>
      )}
    />
  );

  return (
    <>
      <form onSubmit={handleSubmit(onSubmitHandler, onErrorHandler)} className="space-y-6">
        <ConversionOptions
          fileType="image"
          control={control}
          onCropClick={imageUrl ? handleCropClick : undefined}
          cropStatus={getCropStatus()}
          lockedFormat={lockedFormat}
          allowedFormats={cutoutFormats}
          formatAddon={isCutout && selectedFormat === 'jpg' ? (
            <div
              data-testid="cutout-jpg-note"
              className="mt-2 space-y-2 rounded-md border border-edge bg-surface-2 p-3 animate-in fade-in-0 slide-in-from-top-1 duration-200"
            >
              <p id="cutout-jpg-warning" className="flex gap-2 text-xs leading-relaxed text-card-foreground">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span>{t('interface:imageForm.ai.background.jpgWarning')}</span>
              </p>
              <Segmented
                name="cutout-background-fill"
                label={t('interface:imageForm.ai.background.fillLabel')}
                value={backgroundFill}
                onValueChange={setBackgroundFill}
                options={CUTOUT_FILLS.map((fill) => ({
                  value: fill,
                  label: (
                    <>
                      <span
                        aria-hidden="true"
                        className={`size-3 rounded-full ring-1 ring-edge-strong ${fill === 'white' ? 'bg-white' : 'bg-black'}`}
                      />
                      {t(`interface:imageForm.ai.background.fill.${fill}`)}
                    </>
                  ),
                }))}
              />
            </div>
          ) : undefined}
          emphasizeResize={presets?.emphasizeResize}
          emphasis={presets?.effect === 'crop' || presets?.effect === 'filter' ? presets.effect : undefined}
          qualityDisabled={imageTargetActive}
        />

        {presets?.targetSize && (
          <div className="rounded-lg border border-edge p-4" data-testid="image-target">
            <CompressTargetField<ImagePresetId>
              testId="image-target-field"
              label={t('interface:compressTarget.image.label')}
              unitLabel={t('interface:units.kilobytes')}
              value={targetKB}
              onValueChange={setTargetKB}
              min={IMAGE_TARGET_BOUNDS.min / KB}
              max={IMAGE_TARGET_BOUNDS.max / KB}
              step={1}
              chips={imageChips}
              activeChip={activeImagePreset}
              onChipSelect={(id) => setTargetKB(IMAGE_SIZE_PRESETS.find((p) => p.id === id)!.bytes / KB)}
              chipsLabel={t('interface:compressTarget.image.chipsLabel')}
              hintTone={!targetFormatOk && typeof targetSizeBytes === 'number' ? 'warning' : underImageTarget ? 'warning' : 'muted'}
              hint={
                !targetFormatOk ? (
                  <span data-testid="image-target-format">{t('interface:compressTarget.image.formatOnly')}</span>
                ) : underImageTarget && file ? (
                  <span data-testid="target-already-under">
                    {t('interface:compressTarget.image.alreadyUnder', { size: formatDecimalSize(file.size, formatNumber, t), target: formatDecimalSize(targetSizeBytes!, formatNumber, t) })}
                  </span>
                ) : typeof targetSizeBytes === 'number' ? (
                  t('interface:compressTarget.image.hint', { target: formatDecimalSize(targetSizeBytes, formatNumber, t) })
                ) : (
                  t('interface:compressTarget.image.empty')
                )
              }
            />
          </div>
        )}

        {selectedFormat === 'svg' && (
          <div className="border border-edge rounded-lg p-4 space-y-4">
            <div>
              <h3 className="font-medium text-card-foreground">{t('interface:imageForm.vectorize.title')}</h3>
              <p className="text-sm text-muted-foreground mt-1">{t('interface:imageForm.vectorize.note')}</p>
            </div>
            <Controller
              name="vectorize.threshold"
              control={control}
              render={({ field: { onChange, value, ...field } }) => (
                <label className="block">
                  <span className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
                    {t('interface:imageForm.vectorize.thresholdLabel')}
                    <InfoTooltip
                      ariaLabel={t('accessibility:imageForm.vectorizeThresholdTooltip')}
                      content={t('interface:imageForm.vectorize.thresholdTooltip')}
                    />
                  </span>
                  <input
                    {...field}
                    type="range"
                    min="1"
                    max="99"
                    value={typeof value === 'number' ? value : 50}
                    onChange={(e) => onChange(Number(e.target.value))}
                    className="w-full"
                  />
                  <span className="text-xs text-muted-foreground">{typeof value === 'number' ? value : 50}%</span>
                </label>
              )}
            />
          </div>
        )}

        {selectedFormat === 'ico' && (
          <div className="rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-sm text-card-foreground">
            {t('interface:imageForm.ico.note')}
          </div>
        )}

        {showImageEditing && (
        <>
        <div className="border border-edge rounded-lg p-4 space-y-4">
          <div>
            <h3 className="font-medium text-card-foreground flex items-center gap-2">
              {t('interface:imageForm.ai.title')}
              <InfoTooltip
                ariaLabel={t('accessibility:imageForm.aiTooltip')}
                width="lg"
                content={
                  <div className="space-y-1">
                    <p>{t('interface:imageForm.ai.tooltipIntro')}</p>
                    <ul className="list-disc pl-4 space-y-1 mt-1">
                      <li><Trans i18nKey="interface:imageForm.ai.tooltipFacePrivacy" components={{ strong: <strong /> }} /></li>
                      <li><Trans i18nKey="interface:imageForm.ai.tooltipRemoveBackground" components={{ strong: <strong /> }} /></li>
                      <li><Trans i18nKey="interface:imageForm.ai.tooltipAiUpscale" components={{ strong: <strong /> }} /></li>
                      <li><Trans i18nKey="interface:imageForm.ai.tooltipRedactText" components={{ strong: <strong /> }} /></li>
                      <li><Trans i18nKey="interface:imageForm.ai.tooltipRemoveObject" components={{ strong: <strong /> }} /></li>
                    </ul>
                  </div>
                }
              />
            </h3>
            <p className="text-sm text-muted-foreground">
              {t('interface:imageForm.ai.intro')}
            </p>
          </div>
          <Controller
            name="ai.operation"
            control={control}
            render={({ field }) => (
              <label className="block">
                <span className="block text-sm font-medium mb-1 text-card-foreground">{t('interface:imageForm.ai.operationLabel')}</span>
                <select
                  {...field}
                  disabled={lockedAIOperation}
                  aria-disabled={lockedAIOperation}
                  className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <option value="none">{t('interface:imageForm.ai.operations.none')}</option>
                  <option value="face_privacy">{t('interface:imageForm.ai.operations.face_privacy')}</option>
                  <option value="remove_background">{t('interface:imageForm.ai.operations.remove_background')}</option>
                  <option value="ai_upscale">{t('interface:imageForm.ai.operations.ai_upscale')}</option>
                  <option value="redact_text">{t('interface:imageForm.ai.operations.redact_text')}</option>
                  <option value="remove_object">{t('interface:imageForm.ai.operations.remove_object')}</option>
                </select>
                {lockedAIOperation && (
                  <span className="mt-1 inline-flex items-center gap-1 rounded bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                    {t('interface:imageForm.ai.operationLocked')}
                  </span>
                )}
              </label>
            )}
          />

          {aiOperation === 'face_privacy' && (
            <div className="space-y-4">
              <Controller
                name="ai.faceMode"
                control={control}
                render={({ field }) => (
                  <label className="block">
                    <span className="block text-sm font-medium mb-1 text-card-foreground">{t('interface:imageForm.ai.faceMode.label')}</span>
                    <select {...field} className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring">
                      <option value="blur">{t('interface:imageForm.ai.faceMode.blur')}</option>
                      <option value="pixelate">{t('interface:imageForm.ai.faceMode.pixelate')}</option>
                      <option value="blackbox">{t('interface:imageForm.ai.faceMode.blackbox')}</option>
                    </select>
                  </label>
                )}
              />

              <div className="border border-border rounded-lg p-3 space-y-3 bg-card/50">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-medium text-card-foreground flex items-center gap-2">
                    {t('interface:imageForm.ai.selectiveFaces.title')}
                    <InfoTooltip
                      ariaLabel={t('accessibility:imageForm.selectiveFacesTooltip')}
                      width="lg"
                      content={
                        <div className="space-y-1">
                          <p>{t('interface:imageForm.ai.selectiveFaces.tooltipDefault')}</p>
                          <p><Trans i18nKey="interface:imageForm.ai.selectiveFaces.tooltipDetect" components={{ strong: <strong /> }} /></p>
                          <p className="text-xs">{t('interface:imageForm.ai.selectiveFaces.tooltipExpire')}</p>
                        </div>
                      }
                    />
                  </h4>
                </div>

                <label className="block">
                  <span className="block text-sm font-medium mb-1 text-card-foreground">{t('interface:imageForm.ai.selectiveFaces.selectionModeLabel')}</span>
                  <select
                    value={faceSelectionMode}
                    onChange={(event) => setFaceSelectionMode(event.target.value as FaceSelectionMode)}
                    className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring"
                  >
                    <option value="all">{t('interface:imageForm.ai.selectiveFaces.selectionMode.all')}</option>
                    <option value="only_selected">{t('interface:imageForm.ai.selectiveFaces.selectionMode.only_selected')}</option>
                    <option value="all_except_selected">{t('interface:imageForm.ai.selectiveFaces.selectionMode.all_except_selected')}</option>
                  </select>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDetectFaces}
                    disabled={!file || isDetectingFaces}
                    className="px-3 py-1.5 text-sm rounded-md bg-success text-success-foreground hover:bg-success/90 disabled:bg-surface-3 disabled:cursor-not-allowed flex items-center gap-2"
                  >
                    {isDetectingFaces ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        {t('interface:imageForm.ai.selectiveFaces.detecting')}
                      </>
                    ) : (
                      faceDetection ? t('interface:imageForm.ai.selectiveFaces.reDetect') : t('interface:imageForm.ai.selectiveFaces.detect')
                    )}
                  </button>
                  {faceDetection && faceDetection.faces.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedFaceIds(faceDetection.faces.map((f) => f.id))}
                        className="px-2 py-1 text-xs rounded-md border border-input bg-input text-card-foreground hover:bg-muted"
                      >
                        {t('interface:imageForm.ai.selectiveFaces.selectAll')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedFaceIds([])}
                        className="px-2 py-1 text-xs rounded-md border border-input bg-input text-card-foreground hover:bg-muted"
                      >
                        {t('interface:imageForm.ai.selectiveFaces.clearSelection')}
                      </button>
                    </>
                  )}
                </div>

                {!file && (
                  <p className="text-xs text-muted-foreground">{t('interface:imageForm.ai.selectiveFaces.chooseFile')}</p>
                )}
                {faceDetectError && (
                  <p className="text-xs text-destructive">{faceDetectError}</p>
                )}
                {faceDetection && faceDetection.faces.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    {t('interface:imageForm.ai.selectiveFaces.noFaces')}
                  </p>
                )}
                {faceDetection && faceDetection.faces.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">
                      {t('interface:imageForm.ai.selectiveFaces.detected', { count: faceDetection.faces.length, selected: selectedFaceIds.length })}
                    </p>
                    {imageUrl && (
                      <FaceSelectionOverlay
                        imageUrl={imageUrl}
                        faces={faceDetection.faces}
                        selectedFaceIds={selectedFaceIds}
                        onToggleFace={(id) =>
                          setSelectedFaceIds((prev) =>
                            prev.includes(id) ? prev.filter((existing) => existing !== id) : [...prev, id],
                          )
                        }
                      />
                    )}
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  {t('interface:imageForm.ai.selectiveFaces.defaultNote')}
                </p>
              </div>
            </div>
          )}

          {aiOperation === 'remove_background' && (
            <>
              <Controller
                name="ai.backgroundModel"
                control={control}
                render={({ field }) => (
                  <label className="block">
                    <span className="block text-sm font-medium mb-1 text-card-foreground">{t('interface:imageForm.ai.background.modelLabel')}</span>
                    <select {...field} className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring">
                      <option value="birefnet-general">{t('interface:imageForm.ai.background.models.birefnet-general')}</option>
                      <option value="birefnet-general-lite">{t('interface:imageForm.ai.background.models.birefnet-general-lite')}</option>
                      <option value="birefnet-portrait">{t('interface:imageForm.ai.background.models.birefnet-portrait')}</option>
                      <option value="isnet-general-use">{t('interface:imageForm.ai.background.models.isnet-general-use')}</option>
                      <option value="u2net">{t('interface:imageForm.ai.background.models.u2net')}</option>
                      <option value="u2netp">{t('interface:imageForm.ai.background.models.u2netp')}</option>
                      <option value="u2net_human_seg">{t('interface:imageForm.ai.background.models.u2net_human_seg')}</option>
                    </select>
                  </label>
                )}
              />
              <p className="text-xs text-muted-foreground">{t('interface:imageForm.ai.background.formatNote')}</p>
            </>
          )}

          {aiOperation === 'ai_upscale' && (
            <>
              <div className="grid grid-cols-2 gap-4">
                {/* A Controller keeps ai.upscaleScale registered (shouldUnregister drops what is not),
                    so a linked size reaches the form. It holds the visitor's choice; the group
                    shows the size that will run. */}
                <Controller
                  name="ai.upscaleScale"
                  control={control}
                  render={({ field }) => (
                    <div>
                      <span className="block text-sm font-medium mb-1 text-card-foreground">{t('interface:imageForm.ai.upscale.scaleLabel')}</span>
                      <Segmented<`${UpscaleScale}`>
                        name="upscale-scale"
                        label={t('interface:imageForm.ai.upscale.scaleLabel')}
                        value={`${upscaleScale ?? field.value ?? 4}` as `${UpscaleScale}`}
                        onValueChange={(v) => field.onChange(Number(v) as UpscaleScale)}
                        options={upscaleOffered.map((s) => ({
                          value: `${s}` as `${UpscaleScale}`,
                          label: t(`interface:imageForm.ai.upscale.scale${s}x`),
                          disabled: !upscaleFits(imageSize, s, upscale.maxPixels),
                        }))}
                        className="min-h-10"
                      />
                    </div>
                  )}
                />
                <Controller
                  name="ai.upscaleModel"
                  control={control}
                  render={({ field }) => (
                    <label className="block">
                      <span className="block text-sm font-medium mb-1 text-card-foreground">{t('interface:imageForm.ai.upscale.modelLabel')}</span>
                      <select {...field} className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring">
                        <option value="realesrgan-x4plus">{t('interface:imageForm.ai.upscale.models.realesrgan-x4plus')}</option>
                        <option value="realesrgan-x4plus-anime">{t('interface:imageForm.ai.upscale.models.realesrgan-x4plus-anime')}</option>
                        <option value="realesr-animevideov3">{t('interface:imageForm.ai.upscale.models.realesr-animevideov3')}</option>
                      </select>
                    </label>
                  )}
                />
              </div>
              {upscaleLimitShown && upscaleSizeArgs && (
                <p
                  data-testid="upscale-limit-note"
                  aria-live="polite"
                  className="flex gap-2 text-xs leading-relaxed text-card-foreground animate-in fade-in-0 slide-in-from-top-1 duration-200"
                >
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    {upscaleLargest === null
                      ? t('interface:imageForm.ai.upscale.limitNoneNote', upscaleSizeArgs)
                      : t('interface:imageForm.ai.upscale.limitNote', upscaleSizeArgs)}
                  </span>
                </p>
              )}
              {upscaleScale === 8 && (
                <div data-testid="upscale-eight-note" className="space-y-1 animate-in fade-in-0 slide-in-from-top-1 duration-200">
                  {eightSide !== null && (
                    <p className="text-xs text-muted-foreground">
                      {t('interface:imageForm.ai.upscale.eightNote', { side: formatNumber(eightSide) })}
                    </p>
                  )}
                  {eightMethod && (
                    <p data-testid="upscale-eight-method" className="text-xs text-muted-foreground">
                      {t(`interface:imageForm.ai.upscale.method.${eightMethod}`)}
                    </p>
                  )}
                </div>
              )}
              {upscaleScale === 2 && (
                <p className="text-xs text-muted-foreground">
                  {t('interface:imageForm.ai.upscale.experimentalNote')}
                </p>
              )}
              <p className="text-xs text-muted-foreground">{t('interface:imageForm.ai.upscale.pngNote')}</p>
            </>
          )}

          {aiOperation === 'redact_text' && (
            <>
              <div className="grid grid-cols-2 gap-4">
                <Controller
                  name="ai.textDetect"
                  control={control}
                  render={({ field }) => (
                    <label className="block">
                      <span className="block text-sm font-medium mb-1 text-card-foreground">{t('interface:imageForm.ai.redact.detectLabel')}</span>
                      <select {...field} className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring">
                        <option value="pii">{t('interface:imageForm.ai.redact.detect.pii')}</option>
                        <option value="all-text">{t('interface:imageForm.ai.redact.detect.all-text')}</option>
                      </select>
                    </label>
                  )}
                />
                <Controller
                  name="ai.textRedaction"
                  control={control}
                  render={({ field }) => (
                    <label className="block">
                      <span className="block text-sm font-medium mb-1 text-card-foreground">{t('interface:imageForm.ai.redact.redactionLabel')}</span>
                      <select {...field} className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring">
                        <option value="blackbox">{t('interface:imageForm.ai.redact.redaction.blackbox')}</option>
                        <option value="blur">{t('interface:imageForm.ai.redact.redaction.blur')}</option>
                        <option value="pixelate">{t('interface:imageForm.ai.redact.redaction.pixelate')}</option>
                      </select>
                    </label>
                  )}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {t('interface:imageForm.ai.redact.ocrNote')}
              </p>
            </>
          )}

          {aiOperation === 'remove_object' && (
            <div className="border border-border rounded-lg p-3 space-y-3 bg-card/50">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-medium text-card-foreground flex items-center gap-2">
                  {t('interface:imageForm.ai.removeObject.title')}
                  <InfoTooltip
                    ariaLabel={t('accessibility:imageForm.removeObjectTooltip')}
                    width="lg"
                    content={
                      <div className="space-y-1">
                        <p>{t('interface:imageForm.ai.removeObject.tooltipDraw')}</p>
                        <p>{t('interface:imageForm.ai.removeObject.tooltipResult')}</p>
                        <p className="text-xs">{t('interface:imageForm.ai.removeObject.tooltipTip')}</p>
                      </div>
                    }
                  />
                </h4>
                {removeObjectRects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setRemoveObjectRects([])}
                    className="px-2 py-1 text-xs rounded-md border border-input bg-input text-card-foreground hover:bg-muted"
                  >
                    {t('interface:imageForm.ai.removeObject.clearAll')}
                  </button>
                )}
              </div>
              {imageUrl ? (
                <RemoveObjectOverlay
                  imageUrl={imageUrl}
                  rectangles={removeObjectRects}
                  onChange={setRemoveObjectRects}
                />
              ) : (
                <p className="text-xs text-muted-foreground">{t('interface:imageForm.ai.removeObject.chooseFile')}</p>
              )}
              <p className="text-xs text-muted-foreground">
                {removeObjectRects.length === 0
                  ? t('interface:imageForm.ai.removeObject.atLeastOne')
                  : t('interface:imageForm.ai.removeObject.readyToInpaint', { count: removeObjectRects.length })}
              </p>
              {removeObjectError && (
                <p className="text-xs text-destructive">{removeObjectError}</p>
              )}
              <p className="text-xs text-muted-foreground">
                {t('interface:imageForm.ai.removeObject.formatNote')}
              </p>
            </div>
          )}

          {aiOperation && aiOperation !== 'none' && (
            <p className="text-xs text-muted-foreground">
              {t(isCutout ? 'interface:imageForm.ai.aiActiveNoteCutout' : 'interface:imageForm.ai.aiActiveNote')}
            </p>
          )}
        </div>

        <div
          className={`border border-edge rounded-lg p-4 space-y-4${presets?.effect === 'text' ? ' ring-2 ring-primary' : ''}`}
          data-emphasis={presets?.effect === 'text' ? 'text' : undefined}
        >
          <h3 className="font-medium text-card-foreground flex items-center gap-2">
            {t('interface:imageForm.textOverlay.title')}
            <InfoTooltip
              ariaLabel={t('interface:imageForm.textOverlay.tooltipAria')}
              width="lg"
              content={t('interface:imageForm.textOverlay.tooltip')}
            />
          </h3>
          {renderTextInput('textOverlay.text', t('interface:imageForm.textOverlay.overlayText'), t('interface:imageForm.textOverlay.overlayPlaceholder'))}
          <div className="grid grid-cols-2 gap-4">
            {renderNumberInput('textOverlay.size', t('interface:imageForm.textOverlay.size'), 8, 512)}
            <Controller
              name="textOverlay.gravity"
              control={control}
              render={({ field }) => (
                <label className="block">
                  <span className="block text-sm font-medium mb-1 text-card-foreground">{t('interface:imageForm.textOverlay.position')}</span>
                  <select {...field} className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring">
                    <option value="NorthWest">{t('interface:imageForm.textOverlay.gravity.NorthWest')}</option>
                    <option value="North">{t('interface:imageForm.textOverlay.gravity.North')}</option>
                    <option value="NorthEast">{t('interface:imageForm.textOverlay.gravity.NorthEast')}</option>
                    <option value="West">{t('interface:imageForm.textOverlay.gravity.West')}</option>
                    <option value="Center">{t('interface:imageForm.textOverlay.gravity.Center')}</option>
                    <option value="East">{t('interface:imageForm.textOverlay.gravity.East')}</option>
                    <option value="SouthWest">{t('interface:imageForm.textOverlay.gravity.SouthWest')}</option>
                    <option value="South">{t('interface:imageForm.textOverlay.gravity.South')}</option>
                    <option value="SouthEast">{t('interface:imageForm.textOverlay.gravity.SouthEast')}</option>
                  </select>
                </label>
              )}
            />
            <Controller
              name="textOverlay.color"
              control={control}
              render={({ field }) => (
                <label className="block">
                  <span className="block text-sm font-medium mb-1 text-card-foreground">{t('interface:imageForm.textOverlay.textColor')}</span>
                  <input {...field} type="color" className="w-full p-1 border border-input rounded-lg h-10 bg-input focus:ring-2 focus:ring-ring" />
                </label>
              )}
            />
            <Controller
              name="textOverlay.strokeColor"
              control={control}
              render={({ field }) => (
                <label className="block">
                  <span className="block text-sm font-medium mb-1 text-card-foreground">{t('interface:imageForm.textOverlay.strokeColor')}</span>
                  <input {...field} type="color" className="w-full p-1 border border-input rounded-lg h-10 bg-input focus:ring-2 focus:ring-ring" />
                </label>
              )}
            />
            {renderNumberInput('textOverlay.strokeWidth', t('interface:imageForm.textOverlay.strokeWidth'), 0, 32)}
            {renderNumberInput('textOverlay.x', t('interface:imageForm.textOverlay.xOffset'), 0)}
            {renderNumberInput('textOverlay.y', t('interface:imageForm.textOverlay.yOffset'), 0)}
          </div>
        </div>

        <div className="border border-edge rounded-lg p-4 space-y-4">
          <div>
            <h3 className="font-medium text-card-foreground flex items-center gap-2">
              {t('interface:imageForm.metadata.title')}
              <InfoTooltip
                ariaLabel={t('accessibility:imageForm.metadataTooltip')}
                width="lg"
                content={
                  <div className="space-y-1">
                    <p><Trans i18nKey="interface:imageForm.metadata.tooltipKeep" components={{ strong: <strong /> }} /></p>
                    <p><Trans i18nKey="interface:imageForm.metadata.tooltipStrip" components={{ strong: <strong /> }} /></p>
                    <p><Trans i18nKey="interface:imageForm.metadata.tooltipCustom" components={{ strong: <strong /> }} /></p>
                  </div>
                }
              />
            </h3>
            <p className="text-sm text-muted-foreground">{t('interface:imageForm.metadata.intro')}</p>
          </div>
          <Controller
            name="metadataMode"
            control={control}
            render={({ field }) => (
              <select {...field} className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring">
                <option value="keep">{t('interface:imageForm.metadata.modes.keep')}</option>
                <option value="strip">{t('interface:imageForm.metadata.modes.strip')}</option>
                <option value="custom">{t('interface:imageForm.metadata.modes.custom')}</option>
              </select>
            )}
          />

          {metadataMode === 'custom' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {renderTextInput('metadata.title', t('interface:imageForm.metadata.fields.title'))}
                {renderTextInput('metadata.author', t('interface:imageForm.metadata.fields.author'))}
                {renderTextInput('metadata.description', t('interface:imageForm.metadata.fields.description'))}
                {renderTextInput('metadata.copyright', t('interface:imageForm.metadata.fields.copyright'))}
                {renderTextInput('metadata.comment', t('interface:imageForm.metadata.fields.comment'))}
                {renderTextInput('metadata.keywords', t('interface:imageForm.metadata.fields.keywords'))}
              </div>

              <div className="space-y-3">
                <h4 className="font-medium text-card-foreground flex items-center gap-2">
                  {t('interface:imageForm.metadata.gps.title')}
                  <InfoTooltip
                    ariaLabel={t('interface:imageForm.metadata.gps.tooltipAria')}
                    width="lg"
                    content={t('interface:imageForm.metadata.gps.tooltip')}
                  />
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {renderCheckbox('gpsOptions.removeLocationData', t('interface:imageForm.metadata.gps.removeLocationData'))}
                  {renderCheckbox('gpsOptions.replaceLocationData', t('interface:imageForm.metadata.gps.replaceLocationData'))}
                  {renderCheckbox('gpsOptions.roundLocationPrecision', t('interface:imageForm.metadata.gps.roundPrecision'))}
                  {renderCheckbox('gpsOptions.removeCaptureDirection', t('interface:imageForm.metadata.gps.removeCaptureDirection'))}
                  {renderCheckbox('gpsOptions.removeGpsTimestamp', t('interface:imageForm.metadata.gps.removeTimestamp'))}
                  {renderCheckbox('gpsOptions.removeAltitude', t('interface:imageForm.metadata.gps.removeAltitude'))}
                  {renderCheckbox('gpsOptions.removeDestinationFields', t('interface:imageForm.metadata.gps.removeDestination'))}
                </div>
                {replaceLocationData && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {renderNumberInput('gpsOptions.latitude', t('interface:imageForm.metadata.gps.latitude'), -90, 90, '0.000001')}
                    {renderNumberInput('gpsOptions.longitude', t('interface:imageForm.metadata.gps.longitude'), -180, 180, '0.000001')}
                    {renderNumberInput('gpsOptions.altitude', t('interface:imageForm.metadata.gps.altitude'), undefined, undefined, '0.1')}
                    {renderNumberInput('gpsOptions.precisionDecimals', t('interface:imageForm.metadata.gps.precisionDecimals'), 0, 8)}
                  </div>
                )}
              </div>

              <details className="border border-border rounded-lg p-3">
                <summary className="cursor-pointer font-medium text-card-foreground">{t('interface:imageForm.metadata.exifFields')}</summary>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3 max-h-96 overflow-y-auto pr-1">
                  {EXIF_TIFF_FIELDS.map(field => renderTextInput(`metadata.exifTiff.${field}`, field))}
                </div>
              </details>

              <details className="border border-border rounded-lg p-3">
                <summary className="cursor-pointer font-medium text-card-foreground">{t('interface:imageForm.metadata.gpsFields')}</summary>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3 max-h-96 overflow-y-auto pr-1">
                  {GPS_FIELDS.map(field => renderTextInput(`metadata.gpsLocation.${field}`, field))}
                </div>
              </details>

              <div className="border border-border rounded-lg p-3">
                <button
                  type="button"
                  onClick={() => setShowAdvancedMetadata(!showAdvancedMetadata)}
                  className="text-sm font-medium text-card-foreground hover:text-primary"
                >
                  {showAdvancedMetadata ? t('interface:imageForm.metadata.hideAdvanced') : t('interface:imageForm.metadata.showAdvanced')}
                </button>
                {showAdvancedMetadata && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
                    {ADVANCED_TAG_PLACEHOLDERS.map(tag => renderTextInput(`advancedTags.${tag}`, tag))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        </>
        )}

        {Object.keys(errors).length > 0 && (
          <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4">
            <p className="text-destructive text-sm">{t('error:forms.fixErrors')}</p>
            <ul className="text-destructive text-sm mt-1">
              {Object.entries(errors).map(([field, error]) => (
                <li key={field}>• {field}: {typeof error?.message === 'string' ? error.message : t('error:forms.invalidValue')}</li>
              ))}
            </ul>
          </div>
        )}
        <button
          type="submit"
          disabled={isLoading || upscaleBlocked}
          className="w-full bg-primary text-primary-foreground py-3 px-6 rounded-lg hover:bg-[var(--accent-primary-hover)] disabled:bg-surface-3 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {t('interface:imageForm.converting')}
            </>
          ) : (
            t('interface:imageForm.submit')
          )}
        </button>
      </form>

      {/* Crop Modal */}
      {imageUrl && (
        <ImageCropModal
          isOpen={showCropModal}
          onClose={() => setShowCropModal(false)}
          imageUrl={imageUrl}
          onCropSave={handleCropSave}
          initialCrop={cropArea || undefined}
        />
      )}
    </>
  );
};

export default ImageConversionForm;