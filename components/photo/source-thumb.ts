import type { FloatImage } from '@/lib/photo/colorMath';

/** Longest side of the source thumbnail (mask and preset thumbnails, luminosity backdrop). */
export const SOURCE_THUMB_SIDE = 96;

type ThumbCanvas = Pick<HTMLCanvasElement, 'width' | 'height' | 'getContext'>;

/**
 * A <= 96 px float thumbnail of the source, or null when the browser cannot draw it.
 * Derived from the source alone, so the editor memoises it on `source` (MM230).
 */
export function sourceThumb(
  source: { bitmap: CanvasImageSource; width: number; height: number } | null,
  createCanvas: () => ThumbCanvas = () => document.createElement('canvas'),
): FloatImage | null {
  if (!source) return null;
  try {
    const k = Math.min(1, SOURCE_THUMB_SIDE / Math.max(source.width, source.height));
    const w = Math.max(1, Math.round(source.width * k));
    const h = Math.max(1, Math.round(source.height * k));
    const c = createCanvas();
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | null;
    if (!ctx) return null;
    ctx.drawImage(source.bitmap, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data;
    const data = new Float32Array(w * h * 4);
    for (let i = 0; i < data.length; i += 1) data[i] = px[i] / 255;
    return { width: w, height: h, data };
  } catch {
    return null;
  }
}
