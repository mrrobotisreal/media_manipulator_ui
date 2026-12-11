/**
 * Dev-only zod validation of event properties.
 *
 * DEVELOPMENT ONLY — this module must contribute ZERO bytes to the production
 * bundle. It is only ever reached through the dynamic `import('./devTools')` in
 * AnalyticsProvider, which sits behind a literal `process.env.NODE_ENV !==
 * 'production'` check that bundlers dead-code-eliminate. Do not import it from
 * production code paths.
 *
 * WHY VALIDATE AT ALL when the props are already typed: TypeScript checks the
 * call site's *declared* shape, not the runtime value. A `size_bytes` fed from
 * an `any`-typed API response, a NaN from a broken duration calculation, or an
 * unexpected extra key smuggled through a spread all satisfy the compiler and
 * still land malformed in the warehouse. This harness catches them in dev, at
 * the moment of tracking, with the event name attached.
 *
 * THE DRIFT GUARD IS THE MAPPED TYPE. `eventSchemas` is typed
 * `{ [E in keyof EventPropsMap]: z.ZodType<EventPropsMap[E]> }`, so adding an
 * event to EventPropsMap without adding a schema here is a `typecheck` failure
 * — the sync between the TS catalog and this file is enforced by the compiler,
 * not by discipline.
 *
 * HOUSE RULE STILL APPLIES: never throw, never mutate the event, never block
 * capture. Findings are warnings only.
 */

import { STATIC_STUDIO_OUTPUTS } from '@/lib/studio/studioOutputs';
import { STUDIO_CAPTION_ANIMATIONS, STUDIO_CAPTION_LOOK_IDS } from '@/lib/studioTypes';
import { z } from 'zod';
import { CUT_SECONDS_BUCKETS, SILENCE_THRESHOLD_BUCKETS, TRANSCRIPT_WORDS_BUCKETS } from './buckets';

import type { AnalyticsClient } from './client';
import { EVENTS, type EventPropsMap, type PropertyValue } from './events';
import type { QueuedEvent, WireContext } from './queue';

/** Medi's surface prop (MM107). */
const assistantSurface = z.enum(['guide', 'studio', 'vector', 'photo']);

/** Recursive schema for the JSON-safe property value union. */
const propertyValue: z.ZodType<PropertyValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.undefined(),
    z.array(propertyValue),
    z.record(propertyValue),
  ]),
);

const mediaKind = z.enum(['image', 'video', 'audio', 'document', 'unknown']);
const tier = z.enum(['anonymous', 'free', 'premium', 'pro', 'operator']);
const authMethod = z.enum(['google', 'email', 'apple', 'other']);
const metadataTagBucket = z.enum(['0', '1-25', '26-100', '101-500', '500+']);
const resultSurface = z.enum(['home', 'tool_page', 'tutorial', 'history', 'shared']);
const transport = z.enum(['post', 'presigned_put']);

// Content Studio (part 10). Bucket values are checked as strings, not enums —
// the bucket vocabularies live in lib/analytics/buckets.ts and re-enumerating
// them here would create a second copy to drift.
const studioHostEnum = z.enum(['mm', 'creatv']);
const onboardingStepId = z.enum(['keep_results', 'darkroom_projects', 'retention']);
const retentionBucketEnum = z.enum(['24h', '7d', '30d', '90d', '6mo', '1y', '2y', 'custom']);
const studioHostProps = z.object({ host: studioHostEnum.optional() }).strict();
// MM121 caption vocabularies (the API's caption catalog, copied into the UI).
const captionAnimations = [...STUDIO_CAPTION_ANIMATIONS] as unknown as [string, ...string[]];
const captionLookIds = [...STUDIO_CAPTION_LOOK_IDS] as unknown as [string, ...string[]];
// MM118: the derived output label is the API output table's closed list (+ the pre-part-20 'mp4').
const studioOutputFormats = [...STATIC_STUDIO_OUTPUTS.formats, 'mp4'] as unknown as [string, ...string[]];
const studioExportProps = z
  .object({
    preset: z.enum(['low', 'medium', 'high']),
    format: z.enum(studioOutputFormats),
    container: z.enum(STATIC_STUDIO_OUTPUTS.containers.map((c) => c.key) as [string, ...string[]]).optional(),
    videoCodec: z.enum(['none', ...STATIC_STUDIO_OUTPUTS.codecs.filter((c) => c.kind === 'video').map((c) => c.key)] as [string, ...string[]]).optional(),
    audioCodec: z.enum(STATIC_STUDIO_OUTPUTS.codecs.filter((c) => c.kind === 'audio').map((c) => c.key) as [string, ...string[]]).optional(),
    audioBitrate: z.number().int().min(0).max(320).optional(),
    audioChannels: z.union([z.literal(1), z.literal(2)]).optional(),
    mode: z.enum(['preset', 'advanced']).optional(),
    resolution: z.string(),
    captionsMode: z.enum(['none', 'burn_in', 'sidecar', 'embedded']).optional(),
    captionAnimation: z.enum(captionAnimations).optional(),
    durationRatioBucket: z.string().optional(),
    host: studioHostEnum.optional(),
  })
  .strict();

/**
 * One schema per catalog event.
 *
 * `.strict()` on every closed interface: an unexpected key is exactly what this
 * harness exists to catch (warn, don't drop), and `.passthrough()` would wave
 * it through silently. The two open shapes are `signout` (declared as free-form
 * EventProperties) and `web_vital` (an explicit index signature for
 * metric-specific extras) — those use `record`/`catchall` to mirror their
 * declared openness rather than inventing a stricter contract than the type.
 */
// Motion (vector, MM49) shared shapes.
const vectorImport = z
  .object({ format: z.enum(['svg', 'lottie', 'motion_json']), layers: z.string(), unsupported_count: z.string() })
  .strict();
const vectorFormat = z.enum([
  'svg_static',
  'svg_animated',
  'lottie',
  'react_tsx',
  'js',
  'ts',
  'flutter',
  'gif',
  'png_sequence',
  'mp4',
  'webm',
]);
const vectorExport = z
  .object({
    format: vectorFormat,
    runtime: z.enum(['css', 'anime']).optional(),
    duration_ms: z.string(),
    height: z.string(),
    fps: z.string(),
    bytes: z.string().optional(),
    ms: z.string().optional(),
  })
  .strict();

// Aperture (photo, MM101) shared shapes.
const photoFormat = z.enum(['jpg', 'png', 'webp', 'avif', 'tiff']);
const photoFailReason = z.enum(['locked', 'limit', 'quota', 'unavailable', 'too_large', 'unsupported', 'render', 'timeout', 'cancelled', 'error']);
const photoAiCompleted = z.object({ ms: z.string() }).strict();
const photoAiFailed = z.object({ ms: z.string(), reason: photoFailReason }).strict();

// Reviews (MM151) shared shapes.
const reviewSurface = z.enum(['result', 'studio_export', 'photo_export', 'vector_export', 'account', 'link']);
const reviewRating = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]);
// MM166: tool feedback vocabularies (the analytics catalog's, design TOOL_FEEDBACK.md §6).
const feedbackSurface = z.enum(['result', 'studio_export', 'photo_export', 'vector_export', 'failed']);
const feedbackVerdict = z.enum(['up', 'down', 'failed']);
const feedbackChars = z.enum(['0', '1-99', '100-249', '250+']);
const feedbackEntry = z.enum(['footer', 'account']);
// MM208: the connector's closed app vocabulary (the analytics catalog's).
const connectorApp = z.enum(['claude', 'chatgpt', 'other']);

const eventSchemas: { [E in keyof EventPropsMap]: z.ZodType<EventPropsMap[E]> } = {
  page_view: z
    .object({ page_title: z.string().optional(), is_initial: z.boolean().optional() })
    .strict(),
  page_leave: z
    .object({
      active_ms: z.number(),
      visible_ms: z.number(),
      duration_ms: z.number(),
      max_scroll_pct: z.number(),
      slice: z.boolean().optional(),
    })
    .strict(),
  session_start: z
    .object({
      entry_pathname: z.string().optional(),
      is_first_session_guess: z.boolean().optional(),
    })
    .strict(),

  tool_viewed: z
    .object({ entry_point: z.enum(['tool_page', 'homepage', 'embedded', 'other']).optional() })
    .strict(),
  file_selected: z
    .object({
      file_extension: z.string(),
      size_bytes: z.number(),
      file_size_mb: z.number().optional(),
      media_kind: mediaKind.optional(),
      source: z.enum(['picker', 'drop', 'paste', 'recorder']).optional(),
    })
    .strict(),
  file_rejected: z
    .object({
      reason: z.string(),
      file_extension: z.string().optional(),
      size_bytes: z.number().optional(),
      limit_bytes: z.number().optional(),
    })
    .strict(),
  upload_started: z
    .object({ size_bytes: z.number().optional(), transport: transport.optional() })
    .strict(),
  upload_completed: z
    .object({
      size_bytes: z.number().optional(),
      transport: transport.optional(),
      duration_ms: z.number().optional(),
    })
    .strict(),
  upload_failed: z
    .object({
      reason: z.string(),
      status: z.number().optional(),
      size_bytes: z.number().optional(),
      duration_ms: z.number().optional(),
      transport: transport.optional(),
    })
    .strict(),
  job_started: z
    .object({
      job_id: z.string(),
      speakers: z.enum(['on', 'off']).optional(),
      options_hash: z.string().optional(),
      target_format: z.string().optional(),
      source_format: z.string().optional(),
      compress_mode: z.enum(['quality', 'target_size']).optional(),
      target_size_bytes: z.number().optional(),
      target_preset: z.string().optional(),
      stems: z.union([z.literal(2), z.literal(4), z.literal(6)]).optional(),
      scale: z.union([z.literal(2), z.literal(4), z.literal(8)]).optional(),
    })
    .strict(),
  job_completed: z
    .object({
      job_id: z.string(),
      speakers: z.enum(['on', 'off']).optional(),
      duration_ms: z.number().optional(),
      output_bytes: z.number().optional(),
      output_format: z.string().optional(),
      queue_wait_ms: z.number().optional(),
      compress_mode: z.enum(['quality', 'target_size']).optional(),
      target_size_bytes: z.number().optional(),
      target_preset: z.string().optional(),
      stems: z.union([z.literal(2), z.literal(4), z.literal(6)]).optional(),
      scale: z.union([z.literal(2), z.literal(4), z.literal(8)]).optional(),
    })
    .strict(),
  job_failed: z
    .object({
      job_id: z.string(),
      speakers: z.enum(['on', 'off']).optional(),
      duration_ms: z.number().optional(),
      reason: z.string().optional(),
      stage: z.string().optional(),
      compress_mode: z.enum(['quality', 'target_size']).optional(),
      target_size_bytes: z.number().optional(),
      target_preset: z.string().optional(),
      stems: z.union([z.literal(2), z.literal(4), z.literal(6)]).optional(),
      scale: z.union([z.literal(2), z.literal(4), z.literal(8)]).optional(),
    })
    .strict(),
  result_previewed: z
    .object({
      job_id: z.string().optional(),
      preview_kind: z
        .enum(['image', 'video', 'audio', 'text', 'transcript', 'archive', 'document', 'stream', 'other'])
        .optional(),
    })
    .strict(),
  result_viewed: z
    .object({ job_id: z.string(), kind: z.string(), surface: resultSurface, has_original: z.boolean() })
    .strict(),
  metadata_inspected: z
    .object({
      surface: z.enum(['home', 'tool_page', 'result', 'history']),
      kind: z.string(),
      tag_bucket: metadataTagBucket,
      has_gps: z.boolean(),
      has_c2pa: z.boolean(),
    })
    .strict(),
  metadata_section_toggled: z.object({ category: z.string(), open: z.boolean() }).strict(),
  metadata_search_used: z.object({}).strict(),
  metadata_privacy_filter_used: z.object({ flag: z.enum(['location', 'identity', 'device', 'history']) }).strict(),
  metadata_diff_opened: z
    .object({ tool: z.string(), removed_bucket: metadataTagBucket, added_bucket: metadataTagBucket, changed_bucket: metadataTagBucket })
    .strict(),
  metadata_diff_mode_changed: z.object({ mode: z.enum(['unified', 'split']) }).strict(),
  metadata_binary_downloaded: z.object({ category: z.string() }).strict(),
  result_compare_used: z
    .object({
      job_id: z.string(),
      kind: z.string(),
      mode: z.enum(['wipe', 'side_by_side', 'toggle', 'synced', 'ab']),
    })
    .strict(),
  result_download_clicked: z
    .object({ job_id: z.string(), kind: z.string(), surface: resultSurface, viewed_first: z.boolean() })
    .strict(),
  result_archive_entry_opened: z
    .object({ job_id: z.string(), entry_kind: z.enum(['image', 'video', 'audio', 'text', 'other']) })
    .strict(),
  result_stream_rung_selected: z
    .object({
      job_id: z.string(),
      rung: z.enum(['auto', '240p', '360p', '480p', '720p', '1080p', '1440p', '2160p', 'other']),
    })
    .strict(),
  transcript_cue_seeked: z.object({ job_id: z.string() }).strict(),
  download_started: z
    .object({
      job_id: z.string().optional(),
      output_format: z.string().optional(),
      size_bytes: z.number().optional(),
    })
    .strict(),
  download_completed: z
    .object({
      job_id: z.string().optional(),
      output_format: z.string().optional(),
      size_bytes: z.number().optional(),
      duration_ms: z.number().optional(),
      via: z.enum(['memory', 'link']).optional(),
    })
    .strict(),
  download_failed: z
    .object({
      job_id: z.string().optional(),
      reason: z.string(),
      status: z.number().optional(),
    })
    .strict(),
  tool_reset: z.object({ after: z.enum(['success', 'failure', 'idle']).optional() }).strict(),
  options_changed: z.object({ option: z.string(), value: propertyValue.optional() }).strict(),

  auth_prompt_shown: z.object({ source: z.string() }).strict(),
  auth_modal_opened: z
    .object({ source: z.string().optional(), mode: z.enum(['signin', 'signup']).optional() })
    .strict(),
  auth_modal_closed: z
    .object({ completed: z.boolean(), mode: z.enum(['signin', 'signup']).optional() })
    .strict(),
  signup_started: z.object({ method: authMethod }).strict(),
  signup_completed: z.object({ method: authMethod }).strict(),
  signin_completed: z.object({ method: authMethod }).strict(),
  signout: z.record(propertyValue),
  auth_failed: z
    .object({
      method: authMethod,
      stage: z.string().optional(),
      reason: z.string().optional(),
    })
    .strict(),
  password_reset_requested: z.object({ surface: z.enum(['web', 'app']) }).strict(),

  pricing_viewed: z.object({ placement: z.string().optional() }).strict(),
  upgrade_cta_clicked: z
    .object({
      placement: z.string(),
      cta_id: z.string().optional(),
      from_tier: tier.optional(),
    })
    .strict(),
  quota_warning_shown: z
    .object({
      limit: z.number().optional(),
      remaining: z.number().optional(),
      scope: z.string().optional(),
    })
    .strict(),
  quota_exceeded_shown: z
    .object({ limit: z.number().optional(), scope: z.string().optional() })
    .strict(),

  checkout_started: z
    .object({
      interval: z.enum(['monthly', 'yearly']),
      placement: z.string(),
      plan: z.enum(['premium', 'pro']).optional(),
      currency: z.enum(['usd', 'eur']),
    })
    .strict(),
  checkout_completed: z
    .object({
      interval: z.enum(['monthly', 'yearly']),
      plan: z.enum(['premium', 'pro']).optional(),
      currency: z.enum(['usd', 'eur']),
    })
    .strict(),
  checkout_abandoned: z.object({}).strict(),
  portal_opened: z.object({ placement: z.string() }).strict(),
  subscription_status_viewed: z.object({ status: z.string(), interval: z.string() }).strict(),
  retention_offer_viewed: z.object({ offer: z.enum(['retain7', 'retain6', 'resume']) }).strict(),
  retention_offer_accepted: z.object({ offer: z.enum(['retain7', 'retain6', 'resume']) }).strict(),
  billing_plan_change_requested: z
    .object({
      from: z.enum(['premium', 'pro']),
      to: z.enum(['premium', 'pro']),
      timing: z.enum(['immediate', 'period_end']),
      currency: z.enum(['usd', 'eur']),
    })
    .strict(),
  billing_plan_change_cancelled: z.object({ from: z.enum(['premium', 'pro']), to: z.enum(['premium', 'pro']) }).strict(),
  billing_currency_changed: z
    .object({
      from: z.enum(['usd', 'eur']),
      to: z.enum(['usd', 'eur']),
      source: z.enum(['toggle', 'lock']),
      placement: z.string(),
    })
    .strict(),

  content_read_progress: z
    .object({
      pct: z.union([z.literal(25), z.literal(50), z.literal(75)]),
      slug: z.string().optional(),
      content_type: z.enum(['blog', 'tutorial']).optional(),
    })
    .strict(),
  content_read_completed: z
    .object({
      slug: z.string().optional(),
      content_type: z.enum(['blog', 'tutorial']).optional(),
      active_ms: z.number().optional(),
    })
    .strict(),
  cta_clicked: z
    .object({
      cta_id: z.string(),
      placement: z.string().optional(),
      href: z.string().optional(),
    })
    .strict(),
  feature_used: z
    .object({
      feature: z.string(),
      action: z.string(),
      value: propertyValue.optional(),
    })
    .strict(),
  scroll_depth: z
    .object({ pct: z.union([z.literal(25), z.literal(50), z.literal(75), z.literal(100)]) })
    .strict(),
  // MM170: the server rejects these three when off-contract; mirror its patterns.
  section_dwell: z
    .object({
      sections: z
        .record(z.string().regex(/^[a-z0-9-]{1,48}$/), z.number().int().min(0).max(3_600_000))
        .refine((m) => Object.keys(m).length >= 1 && Object.keys(m).length <= 40, '1-40 sections'),
      order: z.array(z.string().regex(/^[a-z0-9-]{1,48}$/)).max(40).optional(),
      deepest: z.string().regex(/^[a-z0-9-]{1,48}$/),
      page_height_px: z.number().int().min(0).max(1_000_000),
      viewport_bucket: z.enum(['sm', 'md', 'lg']),
    })
    .strict(),
  heatmap_click: z
    .object({
      section: z.string().regex(/^[a-z0-9-]{1,48}$/),
      x: z.number().min(0).max(1),
      y: z.number().min(0).max(1),
      viewport_bucket: z.enum(['sm', 'md', 'lg']),
      label: z.string().regex(/^[a-z0-9_.:-]{1,64}$/),
      rage: z.boolean().optional(),
    })
    .strict(),
  ui_interaction: z
    .object({
      name: z.string().regex(/^[a-z0-9_.:-]{1,64}$/),
      action: z.enum(['click', 'play', 'pause', 'toggle', 'switch', 'open', 'close', 'submit', 'hover']),
      value: z.string().regex(/^[a-z0-9_.:-]{1,32}$/).optional(),
    })
    .strict(),

  retention_setting_changed: z.object({ from_bucket: retentionBucketEnum, to_bucket: retentionBucketEnum }).strict(),
  data_deleted: z
    .object({
      scope: z.enum(['item', 'all', 'account']),
      kind: z.enum(['result', 'project', 'all_files', 'account']),
    })
    .strict(),
  data_export_requested: z.object({}).strict(),
  history_item_reopened: z
    .object({
      kind: z.string(),
      age_bucket: z.enum(['<1d', '1-7d', '7-30d', '30-90d', '90d+']),
      source: z.enum(['account', 'local']).optional(),
    })
    .strict(),
  activation_first_job_completed: z
    .object({
      tool_slug: z.string().nullable(),
      media_kind: mediaKind,
      hours_since_signup: z.enum(['<1h', '1-24h', '1-7d', '7d+']).nullable(),
      guest: z.boolean(),
    })
    .strict(),
  return_visit: z.object({ days_since_last: z.enum(['0', '1', '2_3', '4_7', '8_30', '31_plus']) }).strict(),
  share_link_copied: z.object({ job_kind: mediaKind, source: z.string() }).strict(),
  onboarding_step_viewed: z
    .object({ step: z.union([z.literal(1), z.literal(2), z.literal(3)]), step_id: onboardingStepId })
    .strict(),
  onboarding_step_completed: z
    .object({
      step: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      action: z.enum(['next', 'cta', 'skip', 'dismiss']),
    })
    .strict(),

  studio_project_created: studioHostProps,
  studio_project_opened: studioHostProps,
  studio_project_closed: z
    .object({
      durationBucket: z.string(),
      clipCountBucket: z.string(),
      trackCountBucket: z.string(),
      host: studioHostEnum.optional(),
    })
    .strict(),
  studio_media_imported: z
    .object({
      kind: z.enum(['video', 'audio', 'image', 'other']),
      sizeBucket: z.string(),
      batchBucket: z.string(),
      host: studioHostEnum.optional(),
    })
    .strict(),
  studio_derive_used: z.object({ op: z.string(), host: studioHostEnum.optional() }).strict(),
  studio_captions_generated: z
    .object({ cueCountBucket: z.string(), hasWords: z.boolean().optional(), host: studioHostEnum.optional() })
    .strict(),
  studio_caption_style_changed: z
    .object({
      field: z.enum([
        'fontFamily', 'fontSizePct', 'color', 'highlightColor', 'outlineColor', 'outlineWidth', 'shadow',
        'backgroundMode', 'backgroundColor', 'backgroundOpacity', 'position', 'maxWidthPct', 'bold',
        'uppercase', 'wordsPerGroup', 'animation', 'animationStrength',
      ]),
      animation: z.enum(captionAnimations),
      lookId: z.enum(['none', 'saved', ...captionLookIds] as [string, ...string[]]),
      hasWords: z.boolean(),
      host: studioHostEnum.optional(),
    })
    .strict(),
  studio_caption_look_applied: z
    .object({ lookId: z.enum(['saved', ...captionLookIds] as [string, ...string[]]), source: z.enum(['ui', 'medi']), host: studioHostEnum.optional() })
    .strict(),
  studio_caption_renderer_fallback: z
    .object({ reason: z.enum(['unsupported', 'load_failed', 'render_failed']), host: studioHostEnum.optional() })
    .strict(),
  studio_caption_word_edited: z
    .object({ kind: z.enum(['retime', 'emphasis', 'reset']), source: z.enum(['ui', 'medi']), host: studioHostEnum.optional() })
    .strict(),
  studio_caption_look_saved: z
    .object({ tier: z.string(), count: z.enum(['1', '2-5', '6-10', '11-50', '51+']), host: studioHostEnum.optional() })
    .strict(),
  studio_caption_look_limit_hit: z
    .object({ tier: z.string(), limit: z.number().int().min(0), host: studioHostEnum.optional() })
    .strict(),
  // MM198 edit by text: buckets only, never the words.
  studio_transcript_cut: z
    .object({
      source: z.enum(['ui', 'medi']),
      kind: z.enum(['words', 'pause', 'mixed', 'range']),
      wordsBucket: z.enum(TRANSCRIPT_WORDS_BUCKETS),
      secondsBucket: z.enum(CUT_SECONDS_BUCKETS),
      host: studioHostEnum.optional(),
    })
    .strict(),
  studio_silences_removed: z
    .object({
      foundBucket: z.enum(['0', '1-10', '11-50', '51-200', '200+']),
      removedBucket: z.enum(['0', '1-10', '11-50', '51-200', '200+']),
      savedSecondsBucket: z.enum(CUT_SECONDS_BUCKETS),
      thresholdBucket: z.enum(SILENCE_THRESHOLD_BUCKETS),
      host: studioHostEnum.optional(),
    })
    .strict(),
  studio_export_started: studioExportProps,
  studio_export_completed: studioExportProps,
  studio_export_failed: studioExportProps,
  studio_export_format_locked: z
    .object({
      option: z.enum([...STATIC_STUDIO_OUTPUTS.tokens, 'advanced'] as unknown as [string, ...string[]]),
      required: z.enum(['free', 'premium', 'pro']),
      tier,
      host: studioHostEnum.optional(),
    })
    .strict(),
  studio_publish_requested: z
    .object({ embed: z.boolean(), host: studioHostEnum.optional() })
    .strict(),
  studio_recovery_offered: studioHostProps,
  studio_recovery_accepted: studioHostProps,
  studio_save_conflict: studioHostProps,
  studio_version_restored: studioHostProps,
  studio_image_clip_extended: z
    .object({
      durationBucket: z.enum(['<=5s', '<=30s', '<=5m', '<=1h', '>1h']),
      host: studioHostEnum.optional(),
    })
    .strict(),
  studio_edit_summary: z
    .object({
      splits: z.string().optional(),
      trimsRoll: z.string().optional(),
      trimsSlip: z.string().optional(),
      trimsSlide: z.string().optional(),
      trimsRipple: z.string().optional(),
      transitionsAdded: z.string().optional(),
      transitionsByType: z.record(z.string()).optional(),
      keyframesAdded: z.string().optional(),
      keyframesByProperty: z.record(z.string()).optional(),
      effectsAdded: z.string().optional(),
      effectsByType: z.record(z.string()).optional(),
      titlesAdded: z.string().optional(),
      speedChanges: z.string().optional(),
      markersAdded: z.string().optional(),
      mixerAdjustments: z.string().optional(),
      toolSwitches: z.string().optional(),
      shortcutInvocations: z.string().optional(),
      uiInvocations: z.string().optional(),
      undoCount: z.string().optional(),
      redoCount: z.string().optional(),
      binOrganizations: z.string().optional(),
      assetsDeleted: z.string().optional(),
      uploadRetries: z.string().optional(),
      voiceoversRecorded: z.string().optional(),
      canvasChanges: z.string().optional(),
      framesExported: z.string().optional(),
      exportsRerendered: z.string().optional(),
      clipsGrouped: z.string().optional(),
      audioDetached: z.string().optional(),
      trackControlChanges: z.string().optional(),
      markersEdited: z.string().optional(),
      sessionSecondsBucket: z.string(),
      host: studioHostEnum.optional(),
    })
    .strict(),
  studio_perf_sample: z
    .object({
      fpsBucket: z.string().optional(),
      droppedFrameRatioBucket: z.string().optional(),
      seekLatencyP95Bucket: z.string().optional(),
      saveRttBucket: z.string().optional(),
      webglFallback: z.boolean().optional(),
      ttiMsBucket: z.string().optional(),
      qualityLevel: z.string().optional(),
      degradeActivations: z.string().optional(),
      resyncSeeks: z.string().optional(),
      stuckRecoveries: z.string().optional(),
      host: studioHostEnum.optional(),
    })
    .strict(),

  // Motion (vector, MM49): every value an enum or a bucket string.
  vector_editor_opened: z.object({ source: z.enum(['new', 'draft', 'account']) }).strict(),
  vector_project_created: z.object({ source: z.enum(['blank', 'svg_import', 'lottie_import', 'template', 'vectorize']) }).strict(),
  vector_import_completed: vectorImport,
  vector_import_failed: vectorImport,
  vector_tool_used: z.object({ tool: z.enum(['rect', 'ellipse', 'line', 'pen', 'text']) }).strict(),
  vector_keyframe_added: z.object({ property: z.string() }).strict(),
  vector_animator_used: z
    .object({ animator: z.enum(['drawOn', 'motionPath', 'morph', 'gradient', 'maskClip', 'blur']) })
    .strict(),
  vector_export_started: vectorExport,
  vector_export_completed: vectorExport,
  vector_export_failed: vectorExport
    .extend({
      reason: z.enum(['locked', 'cap', 'limit', 'unavailable', 'unsupported', 'unsafe', 'codec', 'too_large', 'cancelled', 'error']),
    })
    .strict(),
  vector_export_gated: z
    .object({
      format: z.union([vectorFormat, z.literal('import_lottie')]),
      tier,
      upgrade_path: z.enum(['signup', 'premium', 'pro', 'none']),
    })
    .strict(),
  vector_project_saved: z.object({ revision: z.string(), bytes: z.string() }).strict(),

  // Aperture (photo, MM101): every value an enum, a bucket string or a flag.
  photo_editor_opened: z
    .object({ source: z.enum(['upload', 'tool_page', 'result', 'history', 'projects', 'app_intake', 'app_share']), local_decode: z.boolean() })
    .strict(),
  photo_project_created: z.object({ source_format: z.string(), megapixels_bucket: z.string(), has_alpha: z.boolean() }).strict(),
  photo_adjustment_changed: z.object({ adjustment: z.string(), param: z.string() }).strict(),
  photo_mask_added: z.object({ mask_kind: z.enum(['gradient', 'radial', 'brush', 'luminosity', 'colorRange', 'subject']) }).strict(),
  photo_ai_mask_requested: z.object({}).strict(),
  photo_ai_mask_completed: photoAiCompleted,
  photo_ai_mask_failed: photoAiFailed,
  photo_heal_requested: z.object({}).strict(),
  photo_heal_completed: photoAiCompleted,
  photo_heal_failed: photoAiFailed,
  photo_preset_applied: z.object({ preset_id: z.string(), builtin: z.boolean(), scope: z.enum(['builtin', 'server', 'local']) }).strict(),
  photo_preset_saved: z.object({ builtin: z.literal(false), scope: z.enum(['server', 'local']), layers: z.string() }).strict(),
  photo_presets_migrated: z.object({ count: z.string(), declined: z.boolean() }).strict(),
  photo_psd_opened: z
    .object({
      mode: z.literal('flattened'),
      outcome: z.enum(['ok', 'no_composite', 'too_large', 'decode_failed']),
      bits: z.enum(['1', '8', '16', '32']).optional(),
      color_mode: z.enum(['bitmap', 'gray', 'indexed', 'rgb', 'cmyk', 'multichannel', 'duotone', 'lab', 'other']).optional(),
    })
    .strict(),
  photo_compare_used: z.object({ mode: z.enum(['hold', 'split', 'wipe']) }).strict(),
  photo_project_saved: z.object({ layers: z.string(), masks: z.string(), heals: z.string(), doc_bytes_bucket: z.string() }).strict(),
  photo_export_started: z
    .object({ format: photoFormat, megapixels_bucket: z.string(), layers: z.string(), masks: z.string(), batch_size: z.string() })
    .strict(),
  photo_export_completed: z
    .object({ format: photoFormat, megapixels_bucket: z.string(), ms: z.string(), bytes_bucket: z.string().optional(), content_layers: z.string().optional() })
    .strict(),
  photo_mode_changed: z.object({ mode: z.enum(['develop', 'compose']) }).strict(),
  photo_content_layer_added: z.union([z.object({ kind: z.literal('text') }).strict(), z.object({ kind: z.literal('shape'), shape: z.enum(['rect', 'ellipse', 'line', 'polygon']) }).strict()]),
  photo_text_edited: z
    .object({
      family: z.string().max(80),
      scripts: z.string().regex(/^(latin|cyrillic|greek|hebrew|arabic|devanagari|cjk|hangul|other)(,(latin|cyrillic|greek|hebrew|arabic|devanagari|cjk|hangul|other))*$/),
      lines: z.enum(['1', '2-3', '4-10', '11+']),
      has_outline: z.boolean(),
      has_shadow: z.boolean(),
      has_background: z.boolean(),
    })
    .strict(),
  photo_content_gated: z.object({ kind: z.enum(['text', 'shape']), limit: z.number().int(), tier }).strict(),
  photo_export_failed: z.object({ format: photoFormat, megapixels_bucket: z.string(), ms: z.string(), reason: photoFailReason }).strict(),
  photo_export_gated: z
    .object({ reason: z.enum(['megapixels', 'batch', 'projects']), tier, upgrade_path: z.enum(['signup', 'premium', 'pro', 'none']) })
    .strict(),

  summary_generated: z
    .object({
      durationBucket: z.enum(['0', '<30s', '30s-2m', '2m-10m', '10m-30m', '30m+']),
      frames: z.number().int().min(0).max(1000),
      hasSpeech: z.boolean(),
      depth: z.enum(['standard', 'deep']),
      outputLanguage: z.string().regex(/^(auto|[a-z]{2}-[A-Z]{2})$/),
    })
    .strict(),

  voice_created: z
    .object({
      kind: z.enum(['cloned', 'designed']),
      languageHint: z.string().regex(/^[a-z]{2}$/),
    })
    .strict(),
  voice_generated: z
    .object({
      kind: z.enum(['tts', 'convert', 'shift']),
      secondsBucket: z.enum(['0-10', '10-30', '30-60', '60-300', '300+']),
      language: z.string().regex(/^([a-z]{2}|none)$/),
      source: z.enum(['tool_page', 'darkroom', 'account']),
    })
    .strict(),
  assistant_opened: z
    .object({ surface: assistantSurface, entry: z.enum(['button', 'shortcut', 'chip', 'limit_sheet']) })
    .strict(),
  assistant_message_sent: z
    .object({
      surface: assistantSurface,
      has_frame: z.boolean(),
      turn_index_bucket: z.enum(['1', '2-3', '4-10', '11+']),
      plan: z.boolean(),
    })
    .strict(),
  assistant_response_completed: z
    .object({
      surface: assistantSurface,
      model_tier: z.enum(['guide', 'copilot', 'plan']),
      latency_bucket: z.enum(['<1s', '1-3s', '3-10s', '10-30s', '30s+']),
      tool_rounds: z.number().int().min(0).max(8),
      outcome: z.enum(['text', 'edits', 'action', 'ask', 'static', 'out_of_scope']),
    })
    .strict(),
  assistant_response_failed: z
    .object({
      surface: assistantSurface,
      reason: z.enum(['upstream', 'timeout', 'paused', 'limit', 'invalid_ops', 'rate_limited', 'sign_in', 'aborted', 'error']),
    })
    .strict(),
  assistant_edits_applied: z
    .object({
      surface: assistantSurface,
      op_count: z.number().int().min(0),
      op_kinds: z.string().regex(/^[a-z_]+(,[a-z_]+){0,7}$/),
      round: z.union([z.literal(1), z.literal(2)]),
    })
    .strict(),
  assistant_edits_rejected: z
    .object({ surface: assistantSurface, reason: z.enum(['validation', 'unknown_id', 'locked']) })
    .strict(),
  assistant_edits_undone: z
    .object({ surface: assistantSurface, within_seconds_bucket: z.enum(['<10s', '10-60s', '60-300s', '300s+']) })
    .strict(),
  assistant_action_clicked: z
    .object({
      surface: assistantSurface,
      kind: z.enum(['navigate', 'open_tool', 'generate_captions', 'subject_mask', 'heal', 'voiceover', 'derive_audio', 'export', 'attach_file']),
    })
    .strict(),
  assistant_link_clicked: z
    .object({ surface: assistantSurface, target_kind: z.enum(['tool', 'page', 'editor', 'pricing']) })
    .strict(),
  assistant_feedback_given: z.object({ surface: assistantSurface, rating: z.enum(['up', 'down']) }).strict(),
  assistant_edit_kept: z.object({ surface: assistantSurface, outcome: z.enum(['exported', 'saved', 'session_end']) }).strict(),
  assistant_edits_staged_decision: z.object({ surface: assistantSurface, decision: z.enum(['applied', 'discarded']), op_count: z.number().int().min(0).max(99) }).strict(),
  assistant_show_me_clicked: z.object({ surface: assistantSurface, op: z.string().regex(/^[a-z_]{1,40}$/) }).strict(),
  assistant_auto_apply_toggled: z.object({ surface: assistantSurface, enabled: z.boolean() }).strict(),
  assistant_job_proposed: z
    .object({
      surface: assistantSurface,
      tool: z.string().regex(/^[a-z0-9-]{1,120}$/),
      quota_metric: z.enum(['ops', 'ai_ops']),
      queue_bucket: z.enum(['none', 'short', 'long', 'unknown']),
      has_file: z.boolean(),
    })
    .strict(),
  assistant_job_confirmed: z
    .object({ surface: assistantSurface, tool: z.string().regex(/^[a-z0-9-]{1,120}$/), mode: z.enum(['run', 'open']), quota_metric: z.enum(['ops', 'ai_ops']) })
    .strict(),
  assistant_build_started: z
    .object({ surface: assistantSurface, steps_bucket: z.enum(['1', '2-3', '4-6', '7-10', '11+']), capped: z.boolean(), auto_apply: z.boolean() })
    .strict(),
  assistant_build_completed: z
    .object({
      surface: assistantSurface,
      steps_bucket: z.enum(['1', '2-3', '4-6', '7-10', '11+']),
      done_bucket: z.enum(['0', '1', '2-3', '4-6', '7-10', '11+']),
      outcome: z.enum(['completed', 'step_failed', 'stopped', 'discarded', 'limit', 'error']),
    })
    .strict(),
  assistant_limit_hit: z
    .object({ surface: assistantSurface, tier: z.enum(['anonymous', 'free', 'premium', 'pro', 'operator']) })
    .strict(),
  contact_submitted: z
    .object({
      subject: z.enum(['bug', 'billing', 'privacy', 'press', 'other']),
      ok: z.boolean(),
    })
    .strict(),

  // MM180: the app waitlist note. Never the email address.
  app_waitlist_opened: z.object({ placement: z.enum(['home', 'footer']) }).strict(),
  app_waitlist_sent: z
    .object({
      placement: z.enum(['home', 'footer']),
      platforms: z.enum(['android', 'ios', 'android_ios']),
    })
    .strict(),

  // MM153: the public reviews marquee.
  reviews_marquee_viewed: z
    .object({
      page: z.enum(['home', 'sign_up', 'pricing']),
      card_count: z.number().int().min(8),
      rows: z.union([z.literal(1), z.literal(2)]),
    })
    .strict(),
  reviews_marquee_paused: z.object({ page: z.enum(['home', 'sign_up', 'pricing']) }).strict(),

  // MM145: the /sign-up promo page.
  promo_page_viewed: z
    .object({
      campaign: z.string().max(256).optional(),
      item: z.string().max(256).optional(),
      has_attribution: z.boolean(),
    })
    .strict(),
  promo_video_played: z
    .object({
      campaign: z.string().max(256).optional(),
      item: z.string().max(256).optional(),
      placement: z.literal('hero'),
    })
    .strict(),
  promo_video_closed: z
    .object({ watched_ms: z.number().int().nonnegative(), completed: z.boolean() })
    .strict(),
  promo_plan_selected: z
    .object({
      plan: z.enum(['free', 'premium', 'pro']),
      interval: z.enum(['monthly', 'yearly']).optional(),
      campaign: z.string().max(256).optional(),
      item: z.string().max(256).optional(),
    })
    .strict(),

  // MM151: the review ask and composer. Buckets and choices only; never text or a name.
  review_prompt_shown: z
    .object({ surface: reviewSurface, prompt_number: z.number().int().min(1).max(3), tier: z.enum(['free', 'premium', 'pro']) })
    .strict(),
  review_prompt_dismissed: z
    .object({ surface: reviewSurface, action: z.enum(['not_now', 'never']), prompt_number: z.number().int().min(1).max(3) })
    .strict(),
  review_star_selected: z.object({ surface: reviewSurface, rating: reviewRating }).strict(),
  review_submitted: z
    .object({
      surface: reviewSurface,
      rating: reviewRating,
      has_text: z.boolean(),
      consent_public: z.boolean(),
      display_mode: z.enum(['name_initial', 'first_name', 'anonymous']),
      chars_bucket: z.enum(['0', '1-99', '100-249', '250+']),
      has_tool: z.boolean(),
      is_edit: z.boolean(),
    })
    .strict(),
  review_abandoned: z.object({ surface: reviewSurface, rating: reviewRating }).strict(),
  review_deleted: z.object({}).strict(),
  review_help_clicked: z.object({ rating: reviewRating }).strict(),

  // MM166: tool feedback. Counts and buckets only; never the text, a reason name or an email.
  result_feedback_given: z
    .object({
      surface: feedbackSurface,
      verdict: feedbackVerdict,
      tool_family: z.enum(['standard', 'ai_image', 'audio_ai', 'transcription', 'editor_export']),
      changed: z.boolean(),
    })
    .strict(),
  result_feedback_detailed: z
    .object({
      surface: feedbackSurface,
      verdict: feedbackVerdict,
      reasons_count: z.number().int().min(0).max(9),
      has_text: z.boolean(),
      chars_bucket: feedbackChars,
    })
    .strict(),
  general_feedback_opened: z.object({ entry: feedbackEntry }).strict(),
  general_feedback_sent: z
    .object({ entry: feedbackEntry, general_kind: z.enum(['idea', 'problem', 'other']), chars_bucket: feedbackChars })
    .strict(),

  recorder_started: z
    .object({
      mode: z.enum(['screen', 'camera', 'audio']),
      surface: z.enum(['tool_page', 'darkroom']),
      audio: z.enum(['none', 'mic', 'system', 'mic_system']),
    })
    .strict(),
  recorder_completed: z
    .object({
      mode: z.enum(['screen', 'camera', 'audio']),
      surface: z.enum(['tool_page', 'darkroom']),
      length_bucket: z.enum(['0-10', '10-30', '30-60', '60-300', '300-1800', '1800+']),
      size_bucket: z.enum(['<10mb', '10-100mb', '100mb-1gb', '1gb+']),
      container: z.enum(['webm', 'mp4']),
      stopped_by: z.enum(['user', 'limit', 'source_ended', 'error', 'recovered']),
      finalize: z.enum(['remuxed', 'native', 'failed']),
    })
    .strict(),

  connector_connected: z.object({ app: connectorApp, permissions_count: z.number().int().min(1).max(3) }).strict(),
  connector_revoked: z.object({ app: connectorApp, entry: z.literal('account') }).strict(),
  connector_call: z
    .object({
      tool: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
      group: z.enum(['read', 'cut', 'look', 'frame', 'text', 'time', 'sound', 'marker', 'plan', 'build']),
      outcome: z.enum(['ok', 'refused', 'error']),
    })
    .strict(),
  connector_stopped: z.object({ app: connectorApp, calls_bucket: z.enum(['0', '1', '2-5', '6-20', '21+']) }).strict(),

  client_error: z
    .object({
      message: z.string(),
      stack_hash: z.string().optional(),
      source: z.enum(['window', 'promise', 'react', 'manual']).optional(),
      stage: z.string().optional(),
      error_type: z.string().optional(),
    })
    .strict(),
  web_vital: z
    .object({
      metric: z.enum(['LCP', 'INP', 'CLS', 'FCP', 'TTFB']),
      value: z.number(),
      rating: z.string().optional(),
      navigation_type: z.string().optional(),
    })
    .catchall(propertyValue),
};

/**
 * Tool-funnel events must carry `tool_slug` — in the event's own context or the
 * batch context. This is the exact instrumentation gap Phase 6C existed to
 * close (the four `panel={}` pages emitted funnel events with no slug at all),
 * so the harness watches for its return.
 */
const TOOL_FUNNEL_EVENTS: ReadonlySet<string> = new Set<string>([
  EVENTS.TOOL_VIEWED,
  EVENTS.FILE_SELECTED,
  EVENTS.FILE_REJECTED,
  EVENTS.UPLOAD_STARTED,
  EVENTS.UPLOAD_COMPLETED,
  EVENTS.UPLOAD_FAILED,
  EVENTS.JOB_STARTED,
  EVENTS.JOB_COMPLETED,
  EVENTS.JOB_FAILED,
  EVENTS.RESULT_PREVIEWED,
  EVENTS.RESULT_VIEWED,
  EVENTS.RESULT_COMPARE_USED,
  EVENTS.RESULT_DOWNLOAD_CLICKED,
  EVENTS.RESULT_ARCHIVE_ENTRY_OPENED,
  EVENTS.RESULT_STREAM_RUNG_SELECTED,
  EVENTS.TRANSCRIPT_CUE_SEEKED,
  EVENTS.DOWNLOAD_STARTED,
  EVENTS.DOWNLOAD_COMPLETED,
  EVENTS.DOWNLOAD_FAILED,
  EVENTS.TOOL_RESET,
  EVENTS.OPTIONS_CHANGED,
  EVENTS.RECORDER_STARTED,
  EVENTS.RECORDER_COMPLETED,
]);

/**
 * The sanitizer denylist, mirrored from the SDK/server scrub rules. Catching
 * PII in DEV — with a warning naming the event — beats the server silently
 * scrubbing it in prod, because the server scrub hides the bug that put it
 * there.
 */
const DENYLIST_KEYS = ['filename', 'file_name', 'email', 'name'] as const;

/**
 * Validate one tracked event. Pure and throw-free: returns human-readable
 * issue strings (empty array = clean). Used by the console warner below AND by
 * the dev inspector, which attaches the same issues to its buffer rows — the
 * validator and the inspector are one harness.
 */
export function validateDevEvent(
  name: string,
  event: QueuedEvent,
  batchContext: WireContext,
): string[] {
  const issues: string[] = [];
  try {
    const schema = (eventSchemas as Record<string, z.ZodType<unknown>>)[name];
    if (schema) {
      const parsed = schema.safeParse(event.properties ?? {});
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const path = issue.path.length > 0 ? issue.path.join('.') : '(props)';
          issues.push(`${path}: ${issue.message}`);
        }
      }
    }
    // Names outside the catalog are NOT flagged here: the server accepts and
    // stores unknown names by design (forward compatibility), and the lint
    // rule already blocks inline literals at the call site.

    // Cross-cutting invariant 1: tool-funnel events need a tool_slug — except on
    // the home page. The homepage converter deliberately provides `slug={null}`
    // (see views/file-converter-app.tsx: a made-up slug would merge its numbers
    // with /tools/image-converter in every per-tool report), so its slug-less
    // funnel is correct-by-design, attributed via page_type and pathname instead.
    if (TOOL_FUNNEL_EVENTS.has(name)) {
      const slug = event.context?.tool_slug ?? batchContext.tool_slug;
      const pageType = event.context?.page_type ?? batchContext.page_type;
      if (!slug && pageType !== 'home') {
        issues.push(
          'tool_slug missing: tool-funnel events must carry tool_slug in event or batch context (thread it via ToolAnalyticsProvider)',
        );
      }
    }

    // Cross-cutting invariant 2: the sanitizer denylist. The server would
    // scrub these in prod; in dev we want the call site fixed instead.
    const props = event.properties ?? {};
    for (const key of Object.keys(props)) {
      const lower = key.toLowerCase();
      // MM170: `ui_interaction.name` is a validated data-track slug; the server restores
      // it after its scrub (internal/ingest/engagement.go restoreEngagementKeys).
      if (name === 'ui_interaction' && lower === 'name') continue;
      if ((DENYLIST_KEYS as readonly string[]).includes(lower)) {
        issues.push(`property key "${key}" is on the PII denylist and will be scrubbed server-side`);
      }
      if (lower === 'path' && typeof props[key] === 'string') {
        issues.push('string-valued "path" property is on the PII denylist (paths contain filenames)');
      }
    }
  } catch {
    // House rule: the harness itself must never throw into the SDK.
  }
  return issues;
}

/**
 * Subscribe to the client and warn (once per event-name + issue-signature per
 * page load) about anything malformed. Deduped so a loop emitting the same
 * broken event cannot flood the console; per page load rather than
 * per-storage-session because a dev iterating on a fix wants the warning back
 * after a reload.
 */
export function initDevValidation(client: AnalyticsClient): () => void {
  const warned = new Set<string>();
  return client.subscribe((name, event) => {
    try {
      const issues = validateDevEvent(name, event, client.debugContext());
      if (issues.length === 0) return;
      const signature = `${name}|${issues.join('|')}`;
      if (warned.has(signature)) return;
      warned.add(signature);
      // One structured warning, never a throw, never a mutation.
      console.warn('[mm-analytics]', name, issues);
    } catch {
      // Never let the harness affect capture.
    }
  });
}
