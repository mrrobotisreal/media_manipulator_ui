/**
 * MM195: the AI image upscaler's sizes and the limit on the result.
 *
 * The API (media_manipulator_api `internal/services/upscale.go`) owns both: it accepts
 * `ai: { operation: 'ai_upscale', upscaleScale: 2 | 4 | 8 }`, takes 8 only while
 * AI_UPSCALE_8X_ENABLED is on, and refuses any result over AI_UPSCALE_MAX_OUTPUT_PIXELS (HTTP 422
 * `upscale_too_large`) before a GPU runs or an allowance is spent. GET /api/features reports both
 * (`upscale8x`, `upscaleMaxOutputPixels`), and the form uses them to offer only what will run.
 */

export type UpscaleScale = 2 | 4 | 8;

/** Every size, smallest first, the order the form shows them. */
export const UPSCALE_SCALES: readonly UpscaleScale[] = [2, 4, 8];

/** The size the form starts on (and the API's default when none is sent). */
export const DEFAULT_UPSCALE_SCALE: UpscaleScale = 4;

export const isUpscaleScale = (v: unknown): v is UpscaleScale => v === 2 || v === 4 || v === 8;

/** The sizes the server accepts: 8 only while it has 8x on. */
export function offeredUpscaleScales(eightOn: boolean): UpscaleScale[] {
  return eightOn ? [2, 4, 8] : [2, 4];
}

/** Pixel count of a width x height image enlarged `scale` times. */
export function upscaleResultPixels(width: number, height: number, scale: number): number {
  return width * scale * height * scale;
}

/**
 * Whether a size's result fits the limit. An unknown image size or an unknown limit (an API from
 * before MM195, or a format the browser cannot read) fits: the API's own check then decides.
 */
export function upscaleFits(size: { width: number; height: number } | null, scale: number, maxPixels: number | null): boolean {
  if (!size || !maxPixels || size.width <= 0 || size.height <= 0) return true;
  return upscaleResultPixels(size.width, size.height, scale) <= maxPixels;
}

/** The largest offered size whose result fits, or null when not even 2x does. */
export function largestFittingScale(
  size: { width: number; height: number } | null,
  maxPixels: number | null,
  eightOn: boolean,
): UpscaleScale | null {
  const fitting = offeredUpscaleScales(eightOn).filter((s) => upscaleFits(size, s, maxPixels));
  return fitting.length ? fitting[fitting.length - 1] : null;
}

/**
 * The size that will run for the visitor's choice: their choice when it is offered and fits;
 * else the largest offered size that fits it (a linked 8 while 8x is off becomes 4, a 4 on a
 * large photo becomes 2); null when nothing fits.
 */
export function effectiveUpscaleScale(
  chosen: unknown,
  size: { width: number; height: number } | null,
  maxPixels: number | null,
  eightOn: boolean,
): UpscaleScale | null {
  const wanted = isUpscaleScale(chosen) ? chosen : DEFAULT_UPSCALE_SCALE;
  const offered = offeredUpscaleScales(eightOn).filter((s) => s <= wanted && upscaleFits(size, s, maxPixels));
  return offered.length ? offered[offered.length - 1] : null;
}
