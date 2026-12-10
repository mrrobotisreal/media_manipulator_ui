/**
 * MM185: the size presets of the two compressors, in one table.
 *
 * Video presets are the three places people send video. Each one carries the platform's own
 * help page and the day it was read, so a number that changes can be checked and updated in
 * one place; the chip shows the number ("Discord · 20 MB") and so stays honest if a platform
 * moves. Platform names are plain text, no logos.
 *
 * Sizes are decimal megabytes (1 MB = 1,000,000 bytes), the smaller reading of "MB": a file
 * under 20,000,000 bytes is under the limit whether the platform means 10^6 or 2^20.
 *
 * Image presets are the sizes people search for ("compress image to 100kb", "compress jpeg to
 * 200kb", "compress image to 50kb", "compress image to 1mb"; docs/growth/02-keyword-map.csv in
 * the private docs repo), so they carry no source address.
 *
 * Read 2026-12-10:
 *   - Discord: the developer reference says "The default limit is 20 MiB for all users"
 *     (Uploading Files). Discord's help article on attachments could not be loaded from the
 *     session (403 to automated requests); the search result for it says free uploads rose
 *     from 10 MB to 20 MB in August 2026.
 *   - WhatsApp: "For users with a slower internet connection, the default video size limit is
 *     64MB and 480p resolution" (100MB and 720p on a faster connection). The chip uses 64 MB,
 *     the limit every sender meets.
 *   - Gmail: "For personal Gmail accounts, the limit is 25 MB."
 */

export const MB = 1_000_000;
export const KB = 1_000;

export type VideoPresetId = 'discord' | 'whatsapp' | 'email';
export type ImagePresetId = '50kb' | '100kb' | '200kb' | '1mb';
/** What the analytics `target_preset` prop carries: a chip id, or `custom` when typed. */
export type TargetPresetProp = VideoPresetId | ImagePresetId | 'custom';

export interface VideoSizePreset {
  id: VideoPresetId;
  /** The platform whose page the number comes from (a brand name, never translated). */
  platform: string;
  /**
   * The chip's word when it is not the platform: "Email" is a word to translate
   * (`compressTarget.presetNames.email`), while Discord and WhatsApp are names shown as they are.
   */
  labelKey?: 'compressTarget.presetNames.email';
  /** The limit in decimal megabytes. */
  megabytes: number;
  /** The platform's own page the number was read from. */
  source: string;
  /** The day the source was read (YYYY-MM-DD). */
  readOn: string;
}

export interface ImageSizePreset {
  id: ImagePresetId;
  bytes: number;
}

export const VIDEO_SIZE_PRESETS: readonly VideoSizePreset[] = [
  {
    id: 'discord',
    platform: 'Discord',
    megabytes: 20,
    source: 'https://docs.discord.com/developers/reference#uploading-files',
    readOn: '2026-12-10',
  },
  {
    id: 'whatsapp',
    platform: 'WhatsApp',
    megabytes: 64,
    source: 'https://faq.whatsapp.com/453914586839706',
    readOn: '2026-12-10',
  },
  {
    id: 'email',
    platform: 'Gmail',
    labelKey: 'compressTarget.presetNames.email',
    megabytes: 25,
    source: 'https://support.google.com/mail/answer/6584',
    readOn: '2026-12-10',
  },
] as const;

export const IMAGE_SIZE_PRESETS: readonly ImageSizePreset[] = [
  { id: '50kb', bytes: 50 * KB },
  { id: '100kb', bytes: 100 * KB },
  { id: '200kb', bytes: 200 * KB },
  { id: '1mb', bytes: 1 * MB },
] as const;

/** The API's accepted range for targetSizeBytes (internal/services/target_size.go). */
export const VIDEO_TARGET_BOUNDS = { min: 100 * KB, max: 50_000 * MB } as const;
export const IMAGE_TARGET_BOUNDS = { min: 1 * KB, max: 100 * MB } as const;

/** Output formats a target size works with (the API refuses the rest). */
export const IMAGE_TARGET_FORMATS = ['jpg', 'webp'] as const;

export const videoPresetBytes = (p: VideoSizePreset): number => p.megabytes * MB;

/** A video preset's limit in megabytes, for page copy (`${presetMegabytes('discord')} MB`). */
export function presetMegabytes(id: VideoPresetId): number {
  return VIDEO_SIZE_PRESETS.find((p) => p.id === id)!.megabytes;
}

export function videoPresetById(id: string | null | undefined): VideoSizePreset | undefined {
  return VIDEO_SIZE_PRESETS.find((p) => p.id === id);
}

/** The video preset whose size equals `bytes`, if any (a typed 20 lights the Discord chip). */
export function videoPresetForBytes(bytes: number | null | undefined): VideoSizePreset | undefined {
  return VIDEO_SIZE_PRESETS.find((p) => videoPresetBytes(p) === bytes);
}

export function imagePresetForBytes(bytes: number | null | undefined): ImageSizePreset | undefined {
  return IMAGE_SIZE_PRESETS.find((p) => p.bytes === bytes);
}

/** The page anchor of a video preset section (`#discord`, `#whatsapp`, `#email`). */
export const presetAnchor = (id: VideoPresetId): string => id;

/** Reads a preset id from a location hash (`#discord`), or undefined. */
export function presetFromHash(hash: string | null | undefined): VideoPresetId | undefined {
  const id = (hash ?? '').replace(/^#/, '').trim().toLowerCase();
  return videoPresetById(id)?.id;
}

/**
 * Whether a file is already at or under the target: the browser stops the job with a plain
 * note instead of uploading it (MM185 decision 5).
 */
export const alreadyUnderTarget = (fileBytes: number, targetBytes: number): boolean =>
  Number.isFinite(fileBytes) && Number.isFinite(targetBytes) && targetBytes > 0 && fileBytes <= targetBytes;

/** Clamp a typed size (in the field's unit) into the API's bounds, as bytes; null when empty. */
export function targetBytesFrom(value: number | '', unit: number, bounds: { min: number; max: number }): number | null {
  if (value === '' || !Number.isFinite(value) || value <= 0) return null;
  return Math.min(bounds.max, Math.max(bounds.min, Math.round(value * unit)));
}

type NumberFormatter = (value: number, options?: Intl.NumberFormatOptions) => string;
type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * A size in DECIMAL units (1 MB = 1,000,000 bytes), the unit a target is asked in, so a target
 * of 10 MB and a result of 9.6 MB compare at a glance (the site's other size readouts use 1024).
 * Whole numbers lose their decimals; the unit name comes from the locale (`units.*`).
 */
export function formatDecimalSize(bytes: number, formatNumber: NumberFormatter, t: Translate): string {
  if (bytes >= MB) {
    return `${formatNumber(bytes / MB, { maximumFractionDigits: 1 })} ${t('units.megabytes', { defaultValue: 'MB' })}`;
  }
  return `${formatNumber(bytes / KB, { maximumFractionDigits: bytes < 10 * KB ? 1 : 0 })} ${t('units.kilobytes', { defaultValue: 'KB' })}`;
}

/**
 * The analytics tags of a compression (MM185): `quality` when no target is set, otherwise the
 * target in bytes and the chip that set it (`custom` when typed).
 */
export function compressTags(
  targetBytes: number | null | undefined,
  preset: VideoPresetId | ImagePresetId | null | undefined,
): { compress_mode: 'quality' | 'target_size'; target_size_bytes?: number; target_preset?: TargetPresetProp } {
  if (typeof targetBytes !== 'number' || !(targetBytes > 0)) return { compress_mode: 'quality' };
  return { compress_mode: 'target_size', target_size_bytes: Math.round(targetBytes), target_preset: preset ?? 'custom' };
}

/**
 * The API's smallest possible size, as the megabytes to offer back: rounded UP to 0.1 MB, so the
 * suggested target is never below what the server said it can reach.
 */
export const suggestedMegabytes = (minimumBytes: number): number => Math.ceil(minimumBytes / (MB / 10)) / 10;
