/**
 * MM220: Aperture opens Photoshop files (PSD, PSB) as one flattened picture.
 *
 * The browser cannot decode a PSD, so it follows the HEIC path: signed-in
 * visitors upload it and the server's ImageMagick reads the composite
 * Photoshop stored in the file (frame [0]); guests are asked to sign in. The
 * server says at start-up whether it has a PSD reader (`capabilities.psd`);
 * without one the pickers do not offer Photoshop files and the open screen
 * hides its Photoshop line.
 */
import type { PhotoPsdColorMode, PhotoPsdOpenedProps, PhotoPsdOutcome } from '@/lib/analytics/events';
import { PhotoApiError } from '@/lib/photo/projectsApi';

/** What the server read from the Photoshop header (`psd` on create and on refusals). */
export interface PhotoPsdInfo {
  bits?: number;
  colorMode?: string;
  large?: boolean;
}

/** The pickers' accept list before MM220. */
export const PHOTO_ACCEPT_BASE = 'image/*,.heic,.heif,.tif,.tiff';
export const PSD_ACCEPT = '.psd,.psb';

/** The pickers' accept list: Photoshop files only when the server can read them. */
export const photoAccept = (psd: boolean): string => (psd ? `${PHOTO_ACCEPT_BASE},${PSD_ACCEPT}` : PHOTO_ACCEPT_BASE);

/** A Photoshop document, by extension or MIME type. */
export const isPhotoshopFile = (file: { type: string; name: string }): boolean =>
  /\.(psd|psb)$/i.test(file.name) || /^image\/(vnd\.adobe\.photoshop|x-photoshop|psd)$/i.test(file.type);

/**
 * What to do with a file the browser could not decode. Guests are asked to
 * sign in for a format only the server reads; a Photoshop file on a server
 * without a PSD reader is simply unreadable (signing in would not help).
 */
export function undecodedOpen(file: { type: string; name: string }, opts: { signedIn: boolean; serverOnly: boolean; psdReadable: boolean | null }): 'sign_in' | 'unreadable' | 'upload' {
  const psd = isPhotoshopFile(file);
  if (psd && opts.psdReadable === false) return 'unreadable';
  if (opts.signedIn) return 'upload';
  return opts.serverOnly ? 'sign_in' : 'unreadable';
}

/** The outcome of a Photoshop upload that failed, for `photo_psd_opened`. */
export function psdOutcomeOf(err: unknown): Exclude<PhotoPsdOutcome, 'ok'> {
  if (err instanceof PhotoApiError) {
    if (err.code === 'photo_psd_no_composite') return 'no_composite';
    if (err.status === 413 || err.code === 'photo_file_too_large' || err.code === 'photo_too_many_pixels') return 'too_large';
  }
  return 'decode_failed';
}

const BITS = new Set([1, 8, 16, 32]);
const COLOR_MODES: readonly PhotoPsdColorMode[] = ['bitmap', 'gray', 'indexed', 'rgb', 'cmyk', 'multichannel', 'duotone', 'lab', 'other'];

/** Reads the server's `psd` object (any shape) into what the client keeps. */
export function parsePsdInfo(raw: unknown): PhotoPsdInfo | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  return {
    bits: typeof o.bits === 'number' ? o.bits : undefined,
    colorMode: typeof o.colorMode === 'string' ? o.colorMode : undefined,
    large: o.large === true,
  };
}

/** `photo_psd_opened` props: bits and color_mode only when the server answered them. */
export function psdOpenedProps(outcome: PhotoPsdOutcome, info?: PhotoPsdInfo): PhotoPsdOpenedProps {
  const props: PhotoPsdOpenedProps = { mode: 'flattened', outcome };
  if (info?.bits !== undefined && BITS.has(info.bits)) props.bits = String(info.bits) as PhotoPsdOpenedProps['bits'];
  if (info?.colorMode && (COLOR_MODES as readonly string[]).includes(info.colorMode)) props.color_mode = info.colorMode as PhotoPsdColorMode;
  return props;
}

/** The `psd` object of a refused request, when the server sent one. */
export const psdInfoOfError = (err: unknown): PhotoPsdInfo | undefined => (err instanceof PhotoApiError ? parsePsdInfo(err.body?.psd) : undefined);
