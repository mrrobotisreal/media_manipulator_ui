/**
 * Tool feedback's reason sets (design TOOL_FEEDBACK.md §3.4). The API validates reasons per
 * verdict (every family extra is allowed on any 👎); the UI picks the chips a result shows
 * from its tool family. The family comes from the tool's /tools slug, resolved through the
 * same API id -> slug table MM153's review cards use (lib/reviews/toolSlugs.ts). Pure; no
 * React, no network.
 */

import { REVIEW_TOOL_SLUGS } from '@/lib/reviews/toolSlugs';

import type { FeedbackResultSurface } from './api';

/** The catalog's `tool_family` vocabulary (MM165). */
export type ToolFamily = 'standard' | 'ai_image' | 'audio_ai' | 'transcription' | 'editor_export';

export const COMMON_DOWN_REASONS = ['quality', 'not_expected', 'too_slow', 'wrong_settings'] as const;
export const FAMILY_EXTRA: Readonly<Record<ToolFamily, string | null>> = {
  standard: null,
  ai_image: 'artifacts',
  audio_ai: 'audio_artifacts',
  transcription: 'inaccurate_text',
  editor_export: 'export_mismatch',
};
export const FAILED_REASONS = ['failed_on_file', 'too_long', 'unhelpful_error', 'other'] as const;

/**
 * /tools slug -> family. Anything not listed is `standard` (conversions, compression,
 * trimming, extraction…). AI image covers the image ops plus restoration, upscaling and frame
 * interpolation: their failure mode is the same visible artifact.
 */
const FAMILY_BY_SLUG: Readonly<Record<string, ToolFamily>> = {
  'remove-background-from-image': 'ai_image',
  'blur-faces-in-photo': 'ai_image',
  'ai-image-upscaler': 'ai_image',
  'redact-text-in-image': 'ai_image',
  'remove-object-from-photo': 'ai_image',
  'ai-image-restoration': 'ai_image',
  'ai-video-restoration': 'ai_image',
  'ai-frame-interpolation': 'ai_image',
  'ai-document-scan': 'ai_image',
  'clean-voice-audio': 'audio_ai',
  'remove-background-noise': 'audio_ai',
  'isolate-vocals-from-song': 'audio_ai',
  'remove-vocals-from-song': 'audio_ai',
  'voice-changer': 'audio_ai',
  'transcribe-video': 'transcription',
  'srt-generator': 'transcription',
  'caption-translator': 'transcription',
  'summarize-video': 'transcription',
  'content-studio': 'editor_export',
  aperture: 'editor_export',
  motion: 'editor_export',
};

/** A /tools slug for a page slug or an API tool id (`ai_remove_background`), else null. */
export function feedbackToolSlug(tool: string | null | undefined): string | null {
  if (!tool) return null;
  const id = tool.trim().toLowerCase();
  if (!id) return null;
  return REVIEW_TOOL_SLUGS[id] ?? id.replace(/_/g, '-');
}

/** The reason family of a result. Editor export surfaces are always `editor_export`. */
export function toolFamily(tool: string | null | undefined, surface?: FeedbackResultSurface): ToolFamily {
  if (surface === 'studio_export' || surface === 'photo_export' || surface === 'vector_export') return 'editor_export';
  const slug = feedbackToolSlug(tool);
  return (slug && FAMILY_BY_SLUG[slug]) || 'standard';
}

/** The 👎 chips for a family: the common set, the family's extra, then Other last. */
export function downReasons(family: ToolFamily): string[] {
  const extra = FAMILY_EXTRA[family];
  return [...COMMON_DOWN_REASONS, ...(extra ? [extra] : []), 'other'];
}

/** The reason set for a verdict and family (`up` takes none). */
export function reasonsFor(verdict: 'up' | 'down' | 'failed', family: ToolFamily): string[] {
  if (verdict === 'failed') return [...FAILED_REASONS];
  if (verdict === 'down') return downReasons(family);
  return [];
}
