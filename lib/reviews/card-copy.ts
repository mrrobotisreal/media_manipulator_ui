// MM153: everything a ReviewCard reads from i18n and the tool registry, resolved on the
// server so the card itself stays a plain presentational component (MM151 renders the same
// card inside the client account tab and passes its own labels).
//
// SERVER ONLY in practice: it reads getServerT (every locale's shards) and the tool page
// registry. Import it from server components only.

import type { ReviewCardLabels } from '@/components/reviews/review-card';
import { TOOL_PAGE_MAP } from '@/content/toolPages';
import { getLocalizedToolBySlug } from '@/i18n/toolPageContent';
import { getServerT } from '@/lib/i18n/server';
import { SITE_NAME } from '@/lib/seo';

/**
 * API tool id (`JobFacts.Tool`, the `tool` a review carries: `ai_remove_background`,
 * `caption_translator`, `studio_export` ...) -> the /tools page that IS that tool. The display
 * name always comes from that page's registry entry (`content/toolPages.ts`, localized
 * through `i18n/toolPageContent.ts`), never from this file.
 *
 * Ids come from the API: conversionToolFor() in internal/handlers/job_record.go
 * (`transcribe`, the specialized modes, `ai_<operation>`), plus the fixed tools in the
 * handlers (caption_translator, document_scan, image/video restore, video_summary,
 * stitch_audio_to_video, studio_*, photo_*, vector_*, voice_*). Ids with no single page
 * (`convert`, `video_transcode` = HLS or DASH, `voice_tts` = any voice) are left out on
 * purpose: their card says "Used Media Manipulator", which is true, rather than naming a
 * tool the reviewer may not have used. `reviewToolSlugs.test.ts` keeps every slug real.
 */
export const REVIEW_TOOL_SLUGS: Readonly<Record<string, string>> = {
  transcribe: 'transcribe-video',
  audio_waveform: 'audio-waveform-generator',
  extract_audio: 'extract-audio-from-video',
  extract_video_only: 'extract-video-only-from-video',
  extract_frames: 'extract-frames-from-video',
  trim_video: 'video-trimmer',
  caption_translator: 'caption-translator',
  stitch_audio_to_video: 'stitch-audio-to-video',
  document_scan: 'ai-document-scan',
  image_restore: 'ai-image-restoration',
  video_restore: 'ai-video-restoration',
  video_summary: 'summarize-video',
  // AI operations: "ai_" + the form's operation value.
  ai_remove_background: 'remove-background-from-image',
  ai_face_privacy: 'blur-faces-in-photo',
  ai_upscale: 'ai-image-upscaler',
  // The image form's upscale value is itself `ai_upscale`, so the job id doubles the prefix.
  ai_ai_upscale: 'ai-image-upscaler',
  ai_redact_text: 'redact-text-in-image',
  ai_remove_object: 'remove-object-from-photo',
  ai_clean_voice: 'clean-voice-audio',
  ai_remove_background_noise: 'remove-background-noise',
  ai_isolate_vocals: 'isolate-vocals-from-song',
  ai_remove_vocals: 'remove-vocals-from-song',
  ai_frame_interpolation: 'ai-frame-interpolation',
  // The editors: one page each.
  studio_export: 'content-studio',
  studio_derive: 'content-studio',
  studio_captions: 'content-studio',
  photo_export: 'aperture',
  photo_heal: 'aperture',
  vector_export: 'motion',
  vector_vectorize: 'motion',
  // Voices.
  voice_convert: 'voice-changer',
  voice_shift: 'voice-changer',
};

/** The /tools slug for a review's `tool`: a mapped API id, or a value that already is a slug. */
export function reviewToolSlug(tool: string | null | undefined): string | null {
  if (!tool) return null;
  const id = tool.trim().toLowerCase();
  const mapped = REVIEW_TOOL_SLUGS[id];
  if (mapped) return mapped;
  // A client may attach the page slug (`compress-image`) or its underscored form.
  const slug = id.replace(/_/g, '-');
  return TOOL_PAGE_MAP[slug] ? slug : null;
}

/** "Used {name}": the tool page's localized name, or the site name for a site-wide review. */
export function reviewToolName(tool: string | null | undefined, locale: string): string {
  const slug = reviewToolSlug(tool);
  const page = slug ? getLocalizedToolBySlug(slug, locale) : undefined;
  return page?.name || SITE_NAME;
}

/** The card's strings for one page locale. */
export function reviewCardLabels(locale: string): ReviewCardLabels {
  const t = getServerT('interface', locale);
  return {
    stars: t('interface:reviews.card.stars'),
    anonymous: t('interface:reviews.card.anonymous'),
    used: t('interface:reviews.card.used'),
    language: t('interface:reviews.card.language'),
    plan: {
      premium: t('interface:pricing.tier.premium'),
      pro: t('interface:pricing.tier.pro'),
    },
  };
}
