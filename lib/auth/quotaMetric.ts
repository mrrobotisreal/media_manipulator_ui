// Which daily allowance a tool task spends (MM33, MM90). Pure and server-safe: the quota chip
// (client), the upload-limits line (client) and the server-rendered tool shell all read it.

import type { UsageMetric } from './accountApi';

/**
 * Tasks that spend the AI allowance, matching the API's `ai_ops` routes (`cmd/api/main.go`
 * `quotaRoutes`) and, for /api/upload, `handlers.QuotaMetricForJob` (MM90 decision 2):
 * restoration, document scan, voices, summaries, caption translation, vocal separation,
 * frame interpolation and every transcription task.
 *
 * The AI allowance is its own counter, separate from the everyday one: these tasks never
 * spend an everyday job.
 */
const AI_TASKS = new Set([
  'ai_video_restoration',
  'image_restoration',
  'document_scan',
  'voice_clone',
  'voice_design',
  'summarize_video',
  'summarize_audio',
  // MM90
  'caption_translator',
  'isolate_vocals',
  'ai_frame_interpolation',
  'transcribe_video',
  'transcribe_audio',
  'audio_to_text',
  'video_to_text',
  'srt_generator',
  'generate_vtt_captions',
]);

/**
 * The `ai.operation` values that spend the AI allowance through /api/upload (MM90 decision
 * 2). AI background removal, Clean Voice and background-noise removal are deliberately NOT
 * here (decision 3): they spend an everyday job.
 */
const AI_UPLOAD_OPERATIONS = new Set([
  'ai_upscale',
  'face_privacy',
  'redact_text',
  'remove_object',
  'isolate_vocals',
  'remove_vocals',
  'frame_interpolation',
]);

export interface QuotaTaskContext {
  /** The AI operation a page locks or presets (e.g. the upscaler's `ai_upscale`). */
  aiOperation?: string;
  /** The page submits a transcription (Whisper). */
  transcribe?: boolean;
}

/** Which allowance a tool task spends. Everything else is an everyday job (`ops`). */
export function quotaMetricForTask(task?: string, context: QuotaTaskContext = {}): UsageMetric {
  if (context.transcribe) return 'ai_ops';
  if (context.aiOperation && AI_UPLOAD_OPERATIONS.has(context.aiOperation)) return 'ai_ops';
  if (!task) return 'ops';
  if (AI_TASKS.has(task)) return 'ai_ops';
  if (task === 'studio_export') return 'export';
  return 'ops';
}
