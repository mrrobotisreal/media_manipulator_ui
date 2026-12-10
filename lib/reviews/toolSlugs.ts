/**
 * The API tool id -> /tools page slug table (MM153), moved out of card-copy.ts by MM166 so
 * client code (tool feedback's reason families, lib/feedback/reasons.ts) can read it without
 * pulling in the server-only tool page registry and i18n. Pure data, no imports.
 */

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
  // MM201: the stem split is a mode of the vocal remover page.
  ai_split_stems: 'remove-vocals-from-song',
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
