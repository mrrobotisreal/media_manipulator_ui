/**
 * The typed event catalog — the TypeScript mirror of the analytics service's
 * `internal/catalog/catalog.go` and of `docs/EVENT_CATALOG.md` in that repo.
 *
 * WHY THIS FILE EXISTS AT ALL. The old tracking code passed event names as inline
 * string literals at ~60 call sites, in at least four different naming styles
 * ('Conversion Completed', 'conversion_completed', 'file_upload', 'web_vitals').
 * Nothing caught a typo, nothing caught a rename, and the server had no idea which
 * names were intentional. Every name in the app now comes from `EVENTS` below, and
 * every property shape is checked at the call site.
 *
 * THE RULE: no inline event-name string literals anywhere in the app. If you are
 * writing a quoted event name outside this file, something has gone wrong.
 *
 * A future eslint rule can enforce it mechanically:
 *
 *   'no-restricted-syntax': [
 *     'error',
 *     {
 *       selector: "CallExpression[callee.property.name='track'] > Literal:first-child",
 *       message: 'Use EVENTS.* from lib/analytics/events.ts, never an inline name.',
 *     },
 *   ]
 *
 * Priorities MUST match the Go registry. They drive flush ordering and outbox
 * eviction here, and the server re-stamps them from its own registry — so a
 * mismatch is not a data bug, but it does mean the client flushes something with
 * the wrong urgency.
 */

import { stripLocalePrefix } from '@/i18n/locales';
import type { CutSecondsBucket, SilenceThresholdBucket, TranscriptWordsBucket } from './buckets';

/** 0 critical · 1 high · 2 normal · 3 low. Lower is more important. */
export type Priority = 0 | 1 | 2 | 3;

export const PRIORITY_CRITICAL: Priority = 0;
export const PRIORITY_HIGH: Priority = 1;
export const PRIORITY_NORMAL: Priority = 2;
export const PRIORITY_LOW: Priority = 3;

export const EVENTS = {
  // --- Lifecycle ------------------------------------------------------------
  PAGE_VIEW: 'page_view',
  PAGE_LEAVE: 'page_leave',
  SESSION_START: 'session_start',

  // --- Tool funnel — the heart of the product -------------------------------
  TOOL_VIEWED: 'tool_viewed',
  FILE_SELECTED: 'file_selected',
  FILE_REJECTED: 'file_rejected',
  UPLOAD_STARTED: 'upload_started',
  UPLOAD_COMPLETED: 'upload_completed',
  UPLOAD_FAILED: 'upload_failed',
  JOB_STARTED: 'job_started',
  JOB_COMPLETED: 'job_completed',
  JOB_FAILED: 'job_failed',
  RESULT_PREVIEWED: 'result_previewed',
  RESULT_VIEWED: 'result_viewed',
  METADATA_INSPECTED: 'metadata_inspected',
  METADATA_SECTION_TOGGLED: 'metadata_section_toggled',
  METADATA_SEARCH_USED: 'metadata_search_used',
  METADATA_PRIVACY_FILTER_USED: 'metadata_privacy_filter_used',
  METADATA_DIFF_OPENED: 'metadata_diff_opened',
  METADATA_DIFF_MODE_CHANGED: 'metadata_diff_mode_changed',
  METADATA_BINARY_DOWNLOADED: 'metadata_binary_downloaded',
  RESULT_COMPARE_USED: 'result_compare_used',
  RESULT_DOWNLOAD_CLICKED: 'result_download_clicked',
  RESULT_ARCHIVE_ENTRY_OPENED: 'result_archive_entry_opened',
  RESULT_STREAM_RUNG_SELECTED: 'result_stream_rung_selected',
  TRANSCRIPT_CUE_SEEKED: 'transcript_cue_seeked',
  DOWNLOAD_STARTED: 'download_started',
  DOWNLOAD_COMPLETED: 'download_completed',
  DOWNLOAD_FAILED: 'download_failed',
  TOOL_RESET: 'tool_reset',
  OPTIONS_CHANGED: 'options_changed',

  // --- Auth funnel ----------------------------------------------------------
  AUTH_PROMPT_SHOWN: 'auth_prompt_shown',
  AUTH_MODAL_OPENED: 'auth_modal_opened',
  AUTH_MODAL_CLOSED: 'auth_modal_closed',
  SIGNUP_STARTED: 'signup_started',
  SIGNUP_COMPLETED: 'signup_completed',
  SIGNIN_COMPLETED: 'signin_completed',
  SIGNOUT: 'signout',
  AUTH_FAILED: 'auth_failed',
  PASSWORD_RESET_REQUESTED: 'password_reset_requested',

  // --- Monetization ---------------------------------------------------------
  PRICING_VIEWED: 'pricing_viewed',
  UPGRADE_CTA_CLICKED: 'upgrade_cta_clicked',
  QUOTA_WARNING_SHOWN: 'quota_warning_shown',
  QUOTA_EXCEEDED_SHOWN: 'quota_exceeded_shown',
  CHECKOUT_STARTED: 'checkout_started',
  CHECKOUT_COMPLETED: 'checkout_completed',
  CHECKOUT_ABANDONED: 'checkout_abandoned',
  PORTAL_OPENED: 'portal_opened',
  SUBSCRIPTION_STATUS_VIEWED: 'subscription_status_viewed',
  RETENTION_OFFER_VIEWED: 'retention_offer_viewed',
  RETENTION_OFFER_ACCEPTED: 'retention_offer_accepted',
  /** MM40: a Premium <-> Pro change the server accepted (catalog side: MM41). */
  BILLING_PLAN_CHANGE_REQUESTED: 'billing_plan_change_requested',
  /** MM40: "Keep Pro" released a scheduled downgrade (catalog side: MM41). */
  BILLING_PLAN_CHANGE_CANCELLED: 'billing_plan_change_cancelled',
  /** MM69: the visitor switched the USD / EUR price toggle (or a subscription's currency replaced their pick). */
  BILLING_CURRENCY_CHANGED: 'billing_currency_changed',

  // --- Engagement / content -------------------------------------------------
  CONTENT_READ_PROGRESS: 'content_read_progress',
  CONTENT_READ_COMPLETED: 'content_read_completed',
  CTA_CLICKED: 'cta_clicked',
  FEATURE_USED: 'feature_used',
  SCROLL_DEPTH: 'scroll_depth',
  // MM170 (design FINE_GRAINED_ANALYTICS.md): fine-grained engagement, from the lazy
  // engagement chunk (lib/analytics/fine/*). The server validates these three strictly
  // (an off-contract event is rejected): see media-manipulator-analytics
  // internal/ingest/engagement.go.
  SECTION_DWELL: 'section_dwell',
  HEATMAP_CLICK: 'heatmap_click',
  UI_INTERACTION: 'ui_interaction',

  // --- Account retention and data control (MM26) ----------------------------
  RETENTION_SETTING_CHANGED: 'retention_setting_changed',
  DATA_DELETED: 'data_deleted',
  DATA_EXPORT_REQUESTED: 'data_export_requested',
  HISTORY_ITEM_REOPENED: 'history_item_reopened',

  // --- Activation and return (MM30) -----------------------------------------
  ACTIVATION_FIRST_JOB_COMPLETED: 'activation_first_job_completed',
  RETURN_VISIT: 'return_visit',
  /** MM32: the owner created and copied a share link (`source` = result_panel | history). */
  SHARE_LINK_COPIED: 'share_link_copied',

  // --- Account onboarding tour (MM35) ----------------------------------------
  ONBOARDING_STEP_VIEWED: 'onboarding_step_viewed',
  ONBOARDING_STEP_COMPLETED: 'onboarding_step_completed',

  // --- Content Studio (Darkroom) --------------------------------------------
  // First-class `studio_*` events per ADR ws/0003 — the editor no longer
  // overloads FEATURE_USED. Server-side render telemetry (`studio_render_*`)
  // is emitted by the API and lives only in the Go catalogs, like `server_*`.
  STUDIO_PROJECT_CREATED: 'studio_project_created',
  STUDIO_PROJECT_OPENED: 'studio_project_opened',
  STUDIO_PROJECT_CLOSED: 'studio_project_closed',
  STUDIO_MEDIA_IMPORTED: 'studio_media_imported',
  STUDIO_DERIVE_USED: 'studio_derive_used',
  STUDIO_CAPTIONS_GENERATED: 'studio_captions_generated',
  STUDIO_EXPORT_STARTED: 'studio_export_started',
  STUDIO_EXPORT_COMPLETED: 'studio_export_completed',
  STUDIO_EXPORT_FAILED: 'studio_export_failed',
  STUDIO_PUBLISH_REQUESTED: 'studio_publish_requested',
  /** MM118: a locked export option (container, codec or Advanced) was clicked. */
  STUDIO_EXPORT_FORMAT_LOCKED: 'studio_export_format_locked',
  STUDIO_CAPTION_STYLE_CHANGED: 'studio_caption_style_changed',
  STUDIO_CAPTION_LOOK_APPLIED: 'studio_caption_look_applied',
  STUDIO_CAPTION_RENDERER_FALLBACK: 'studio_caption_renderer_fallback',
  /** MM122: a word retimed / emphasised / reset on the caption lane (Premium+). */
  STUDIO_CAPTION_WORD_EDITED: 'studio_caption_word_edited',
  /** MM122: a caption look saved to the account. */
  STUDIO_CAPTION_LOOK_SAVED: 'studio_caption_look_saved',
  /** MM122: the saved caption look cap was hit (403 caption_looks_limit or Save at the cap). */
  STUDIO_CAPTION_LOOK_LIMIT_HIT: 'studio_caption_look_limit_hit',
  /** MM198: a cut made by text (transcript panel words or pauses, or Medi's ripple_delete_range). */
  STUDIO_TRANSCRIPT_CUT: 'studio_transcript_cut',
  /** MM198: "Remove silences" applied. */
  STUDIO_SILENCES_REMOVED: 'studio_silences_removed',
  STUDIO_RECOVERY_OFFERED: 'studio_recovery_offered',
  STUDIO_RECOVERY_ACCEPTED: 'studio_recovery_accepted',
  STUDIO_SAVE_CONFLICT: 'studio_save_conflict',
  STUDIO_VERSION_RESTORED: 'studio_version_restored',
  STUDIO_IMAGE_CLIP_EXTENDED: 'studio_image_clip_extended',
  STUDIO_EDIT_SUMMARY: 'studio_edit_summary',
  STUDIO_PERF_SAMPLE: 'studio_perf_sample',

  // --- Motion (code name vector, MM49) ----------------------------------------
  // The chromeless /motion editor. Sent only with the visitor's stored analytics
  // consent (lib/vector/analytics.ts); the server twin of the export counter,
  // `server_vector_export_counted`, lives in the Go catalogs like `server_*`.
  VECTOR_EDITOR_OPENED: 'vector_editor_opened',
  VECTOR_PROJECT_CREATED: 'vector_project_created',
  VECTOR_IMPORT_COMPLETED: 'vector_import_completed',
  VECTOR_IMPORT_FAILED: 'vector_import_failed',
  VECTOR_TOOL_USED: 'vector_tool_used',
  VECTOR_KEYFRAME_ADDED: 'vector_keyframe_added',
  VECTOR_ANIMATOR_USED: 'vector_animator_used',
  VECTOR_EXPORT_STARTED: 'vector_export_started',
  VECTOR_EXPORT_COMPLETED: 'vector_export_completed',
  VECTOR_EXPORT_FAILED: 'vector_export_failed',
  VECTOR_EXPORT_GATED: 'vector_export_gated',
  VECTOR_PROJECT_SAVED: 'vector_project_saved',

  // --- Aperture (code name photo, MM101) --------------------------------------
  // The chromeless /photo editor. Sent only with the visitor's stored analytics
  // consent (lib/photo/analytics.ts); the server twin of the export counter,
  // `server_photo_export_counted`, lives in the Go catalogs like `server_*`.
  PHOTO_EDITOR_OPENED: 'photo_editor_opened',
  PHOTO_PROJECT_CREATED: 'photo_project_created',
  PHOTO_ADJUSTMENT_CHANGED: 'photo_adjustment_changed',
  PHOTO_MASK_ADDED: 'photo_mask_added',
  PHOTO_AI_MASK_REQUESTED: 'photo_ai_mask_requested',
  PHOTO_AI_MASK_COMPLETED: 'photo_ai_mask_completed',
  PHOTO_AI_MASK_FAILED: 'photo_ai_mask_failed',
  PHOTO_HEAL_REQUESTED: 'photo_heal_requested',
  PHOTO_HEAL_COMPLETED: 'photo_heal_completed',
  PHOTO_HEAL_FAILED: 'photo_heal_failed',
  PHOTO_PRESET_APPLIED: 'photo_preset_applied',
  PHOTO_COMPARE_USED: 'photo_compare_used',
  PHOTO_PROJECT_SAVED: 'photo_project_saved',
  PHOTO_EXPORT_STARTED: 'photo_export_started',
  PHOTO_EXPORT_COMPLETED: 'photo_export_completed',
  PHOTO_EXPORT_FAILED: 'photo_export_failed',
  PHOTO_EXPORT_GATED: 'photo_export_gated',
  // MM103: user presets on the account.
  PHOTO_PRESET_SAVED: 'photo_preset_saved',
  PHOTO_PRESETS_MIGRATED: 'photo_presets_migrated',
  // MM220: a Photoshop file (PSD, PSB) opened as one flattened picture, or refused.
  PHOTO_PSD_OPENED: 'photo_psd_opened',
  // MM221: Compose mode and text layers (never the text itself).
  PHOTO_MODE_CHANGED: 'photo_mode_changed',
  PHOTO_CONTENT_LAYER_ADDED: 'photo_content_layer_added',
  PHOTO_TEXT_EDITED: 'photo_text_edited',
  PHOTO_CONTENT_GATED: 'photo_content_gated',

  // --- Medi (code name assistant, MM107) --------------------------------------
  // One vocabulary for the guide and the three copilots: every event carries
  // `surface` (guide | studio | vector | photo). MM107 wires the guide; the copilot
  // events are declared now and wired by MM108 (Aperture), MM109, MM110. Server twin:
  // server_assistant_turn_counted (Go catalogs only, like every server_* name).
  ASSISTANT_OPENED: 'assistant_opened',
  ASSISTANT_MESSAGE_SENT: 'assistant_message_sent',
  ASSISTANT_RESPONSE_COMPLETED: 'assistant_response_completed',
  ASSISTANT_RESPONSE_FAILED: 'assistant_response_failed',
  ASSISTANT_EDITS_APPLIED: 'assistant_edits_applied',
  ASSISTANT_EDITS_REJECTED: 'assistant_edits_rejected',
  ASSISTANT_EDITS_UNDONE: 'assistant_edits_undone',
  ASSISTANT_ACTION_CLICKED: 'assistant_action_clicked',
  ASSISTANT_LINK_CLICKED: 'assistant_link_clicked',
  ASSISTANT_FEEDBACK_GIVEN: 'assistant_feedback_given',
  // MM113: a Medi edit survived (not undone) to an export, a save or the end of the editor session.
  ASSISTANT_EDIT_KEPT: 'assistant_edit_kept',
  // MM114: staged diff card decision, "Show me" pressed, auto-apply switch.
  ASSISTANT_EDITS_STAGED_DECISION: 'assistant_edits_staged_decision',
  ASSISTANT_SHOW_ME_CLICKED: 'assistant_show_me_clicked',
  ASSISTANT_AUTO_APPLY_TOGGLED: 'assistant_auto_apply_toggled',
  // MM116b: Medi proposed a single-tool job (the confirmation card was shown) / the visitor pressed its button.
  ASSISTANT_JOB_PROPOSED: 'assistant_job_proposed',
  ASSISTANT_JOB_CONFIRMED: 'assistant_job_confirmed',
  // MM210: "Build it" carried a Darkroom plan through its steps (started / ended).
  ASSISTANT_BUILD_STARTED: 'assistant_build_started',
  ASSISTANT_BUILD_COMPLETED: 'assistant_build_completed',
  ASSISTANT_LIMIT_HIT: 'assistant_limit_hit',

  // --- Video / audio summary (MM75) -----------------------------------------
  // One per completed summary job, from the summarize panel. The server twin is the
  // ordinary server_job_* lifecycle with tool `video_summary` (MM74), not a new event.
  SUMMARY_GENERATED: 'summary_generated',

  // --- Voices (MM79) ----------------------------------------------------------
  // voice_created once a voice is saved (201); voice_generated once per completed voice
  // job. Server twins: server_voice_created and server_job_* with tool voice_tts |
  // voice_convert | voice_shift, which live only in the Go catalogs like `server_*`.
  VOICE_CREATED: 'voice_created',
  VOICE_GENERATED: 'voice_generated',

  // --- Trust (MM85) -----------------------------------------------------------
  // One per contact-form submission that reached the API (or failed to). No name,
  // email or message ever; the API keeps no row, the support mailbox is the record.
  CONTACT_SUBMITTED: 'contact_submitted',

  // --- App waitlist (MM180) ---------------------------------------------------
  // The "the app is coming" note under the home page's converter and its line in the
  // footer. The API's mm_app_waitlist row (double opt-in) is the record; these are the
  // funnel. Never the email address.
  APP_WAITLIST_OPENED: 'app_waitlist_opened',
  APP_WAITLIST_SENT: 'app_waitlist_sent',

  // --- Reviews: the public marquee (MM153, design REVIEWS.md §4.6, §7) ---------
  // Home, /sign-up and /pricing. Counts and the page only; never a review's text or name.
  REVIEWS_MARQUEE_VIEWED: 'reviews_marquee_viewed',
  REVIEWS_MARQUEE_PAUSED: 'reviews_marquee_paused',

  // --- Promo / merch QR (MM145) ---------------------------------------------
  // The /sign-up promo page. campaign/item come from the resolved landing touch
  // (utm_campaign / utm_content; `?m=<item>` maps to campaign 'merch').
  PROMO_PAGE_VIEWED: 'promo_page_viewed',
  PROMO_VIDEO_PLAYED: 'promo_video_played',
  PROMO_VIDEO_CLOSED: 'promo_video_closed',
  PROMO_PLAN_SELECTED: 'promo_plan_selected',

  // --- Reviews: the ask and the composer (MM151, design REVIEWS.md §7) ------
  // Client events only; the API's review row is the record of a review. Never the
  // review text or a display name, only buckets and the attribution choice.
  REVIEW_PROMPT_SHOWN: 'review_prompt_shown',
  REVIEW_PROMPT_DISMISSED: 'review_prompt_dismissed',
  REVIEW_STAR_SELECTED: 'review_star_selected',
  REVIEW_SUBMITTED: 'review_submitted',
  REVIEW_ABANDONED: 'review_abandoned',
  REVIEW_DELETED: 'review_deleted',
  REVIEW_HELP_CLICKED: 'review_help_clicked',

  // --- Tool feedback (MM166, design TOOL_FEEDBACK.md §6) ---------------------
  // The private 👍/👎 on a result, its reasons + note, the failed-job report and the
  // general "Send feedback" box. Never the text, a reason name or an email: counts and
  // buckets only. `result_feedback_given` carries the `tool_slug` context.
  RESULT_FEEDBACK_GIVEN: 'result_feedback_given',
  RESULT_FEEDBACK_DETAILED: 'result_feedback_detailed',
  GENERAL_FEEDBACK_OPENED: 'general_feedback_opened',
  GENERAL_FEEDBACK_SENT: 'general_feedback_sent',

  // --- Recorder (MM203) -------------------------------------------------------
  // /tools/recorder (screen, camera, microphone) and Darkroom's media bin Record. The
  // file is made in the browser and nothing is uploaded until the visitor sends it on,
  // so these two are its only record. Tool funnel: they carry `tool_slug`.
  RECORDER_STARTED: 'recorder_started',
  RECORDER_COMPLETED: 'recorder_completed',

  // --- AI app connector (MM208, design DARKROOM_AGENT_MCP.md) -----------------
  // The consent page's Allow, Account "Connected apps" Disconnect, and each tool call the linked
  // Darkroom tab answers. `app` is the closed vocabulary the API derives from the app's address,
  // never the name a client registered. Never a token, a project's content or a tool's arguments.
  CONNECTOR_CONNECTED: 'connector_connected',
  CONNECTOR_REVOKED: 'connector_revoked',
  CONNECTOR_CALL: 'connector_call',
  // MM209: Stop on Darkroom's "an AI app is editing" banner.
  CONNECTOR_STOPPED: 'connector_stopped',

  // --- Quality --------------------------------------------------------------
  CLIENT_ERROR: 'client_error',
  WEB_VITAL: 'web_vital',
} as const;

export type EventName = (typeof EVENTS)[keyof typeof EVENTS];

/**
 * Priority per event. Must match `internal/catalog/catalog.go`.
 *
 * `Record<EventName, Priority>` rather than a partial map on purpose: adding an
 * event to EVENTS without giving it a priority is then a compile error, not a
 * silent default.
 */
export const EVENT_PRIORITY: Record<EventName, Priority> = {
  // Lifecycle
  page_view: PRIORITY_NORMAL,
  page_leave: PRIORITY_HIGH,
  session_start: PRIORITY_NORMAL,

  // Tool funnel
  tool_viewed: PRIORITY_HIGH,
  file_selected: PRIORITY_HIGH,
  file_rejected: PRIORITY_HIGH,
  upload_started: PRIORITY_HIGH,
  upload_completed: PRIORITY_HIGH,
  upload_failed: PRIORITY_CRITICAL,
  job_started: PRIORITY_CRITICAL,
  job_completed: PRIORITY_CRITICAL,
  job_failed: PRIORITY_CRITICAL,
  result_previewed: PRIORITY_NORMAL,
  result_viewed: PRIORITY_NORMAL,
  metadata_inspected: PRIORITY_NORMAL,
  metadata_section_toggled: PRIORITY_LOW,
  metadata_search_used: PRIORITY_LOW,
  metadata_privacy_filter_used: PRIORITY_LOW,
  metadata_diff_opened: PRIORITY_NORMAL,
  metadata_diff_mode_changed: PRIORITY_LOW,
  metadata_binary_downloaded: PRIORITY_LOW,
  result_compare_used: PRIORITY_NORMAL,
  result_download_clicked: PRIORITY_HIGH,
  result_archive_entry_opened: PRIORITY_NORMAL,
  result_stream_rung_selected: PRIORITY_NORMAL,
  transcript_cue_seeked: PRIORITY_NORMAL,
  download_started: PRIORITY_CRITICAL,
  download_completed: PRIORITY_CRITICAL,
  download_failed: PRIORITY_CRITICAL,
  tool_reset: PRIORITY_NORMAL,
  options_changed: PRIORITY_LOW,

  // Auth
  auth_prompt_shown: PRIORITY_HIGH,
  auth_modal_opened: PRIORITY_NORMAL,
  auth_modal_closed: PRIORITY_NORMAL,
  signup_started: PRIORITY_HIGH,
  signup_completed: PRIORITY_CRITICAL,
  signin_completed: PRIORITY_HIGH,
  signout: PRIORITY_NORMAL,
  auth_failed: PRIORITY_HIGH,
  password_reset_requested: PRIORITY_NORMAL,

  // Monetization
  pricing_viewed: PRIORITY_HIGH,
  upgrade_cta_clicked: PRIORITY_CRITICAL,
  quota_warning_shown: PRIORITY_HIGH,
  quota_exceeded_shown: PRIORITY_CRITICAL,
  checkout_started: PRIORITY_CRITICAL,
  checkout_completed: PRIORITY_CRITICAL,
  checkout_abandoned: PRIORITY_CRITICAL,
  portal_opened: PRIORITY_CRITICAL,
  subscription_status_viewed: PRIORITY_CRITICAL,
  retention_offer_viewed: PRIORITY_HIGH,
  retention_offer_accepted: PRIORITY_HIGH,
  billing_plan_change_requested: PRIORITY_CRITICAL,
  billing_plan_change_cancelled: PRIORITY_CRITICAL,
  billing_currency_changed: PRIORITY_HIGH,

  // Engagement
  content_read_progress: PRIORITY_LOW,
  content_read_completed: PRIORITY_NORMAL,
  cta_clicked: PRIORITY_HIGH,
  feature_used: PRIORITY_NORMAL,
  scroll_depth: PRIORITY_LOW,
  section_dwell: PRIORITY_NORMAL,
  heatmap_click: PRIORITY_LOW,
  ui_interaction: PRIORITY_NORMAL,

  // Account retention and data control (MM26)
  retention_setting_changed: PRIORITY_HIGH,
  data_deleted: PRIORITY_HIGH,
  data_export_requested: PRIORITY_NORMAL,
  history_item_reopened: PRIORITY_NORMAL,

  // Activation and return (MM30)
  activation_first_job_completed: PRIORITY_CRITICAL,
  return_visit: PRIORITY_HIGH,
  share_link_copied: PRIORITY_NORMAL,
  onboarding_step_viewed: PRIORITY_NORMAL,
  onboarding_step_completed: PRIORITY_NORMAL,

  // Content Studio (Darkroom)
  studio_project_created: PRIORITY_HIGH,
  studio_project_opened: PRIORITY_HIGH,
  studio_project_closed: PRIORITY_HIGH,
  studio_media_imported: PRIORITY_HIGH,
  studio_derive_used: PRIORITY_NORMAL,
  studio_captions_generated: PRIORITY_NORMAL,
  studio_export_started: PRIORITY_CRITICAL,
  studio_export_completed: PRIORITY_CRITICAL,
  studio_export_failed: PRIORITY_CRITICAL,
  studio_publish_requested: PRIORITY_CRITICAL,
  studio_export_format_locked: PRIORITY_HIGH,
  studio_caption_style_changed: PRIORITY_NORMAL,
  studio_caption_look_applied: PRIORITY_NORMAL,
  studio_caption_renderer_fallback: PRIORITY_HIGH,
  studio_caption_word_edited: PRIORITY_NORMAL,
  studio_caption_look_saved: PRIORITY_NORMAL,
  studio_caption_look_limit_hit: PRIORITY_CRITICAL,
  studio_transcript_cut: PRIORITY_NORMAL,
  studio_silences_removed: PRIORITY_NORMAL,
  studio_recovery_offered: PRIORITY_HIGH,
  studio_recovery_accepted: PRIORITY_HIGH,
  studio_save_conflict: PRIORITY_HIGH,
  studio_version_restored: PRIORITY_NORMAL,
  studio_image_clip_extended: PRIORITY_NORMAL,
  // High, not normal: a summary carries ~2 minutes of edit telemetry and is
  // frequently emitted at page teardown, where anything slower may never flush.
  studio_edit_summary: PRIORITY_HIGH,
  studio_perf_sample: PRIORITY_LOW,

  // Motion (vector, MM49)
  vector_editor_opened: PRIORITY_HIGH,
  vector_project_created: PRIORITY_HIGH,
  vector_import_completed: PRIORITY_HIGH,
  vector_import_failed: PRIORITY_HIGH,
  vector_tool_used: PRIORITY_LOW,
  vector_keyframe_added: PRIORITY_NORMAL,
  vector_animator_used: PRIORITY_NORMAL,
  vector_export_started: PRIORITY_CRITICAL,
  vector_export_completed: PRIORITY_CRITICAL,
  vector_export_failed: PRIORITY_CRITICAL,
  vector_export_gated: PRIORITY_CRITICAL,
  vector_project_saved: PRIORITY_NORMAL,

  // Aperture (photo, MM101)
  photo_editor_opened: PRIORITY_HIGH,
  photo_project_created: PRIORITY_HIGH,
  photo_adjustment_changed: PRIORITY_LOW,
  photo_mask_added: PRIORITY_NORMAL,
  photo_ai_mask_requested: PRIORITY_NORMAL,
  photo_ai_mask_completed: PRIORITY_NORMAL,
  photo_ai_mask_failed: PRIORITY_NORMAL,
  photo_heal_requested: PRIORITY_NORMAL,
  photo_heal_completed: PRIORITY_NORMAL,
  photo_heal_failed: PRIORITY_NORMAL,
  photo_preset_applied: PRIORITY_NORMAL,
  photo_preset_saved: PRIORITY_NORMAL,
  photo_presets_migrated: PRIORITY_NORMAL,
  photo_psd_opened: PRIORITY_NORMAL,
  photo_mode_changed: PRIORITY_NORMAL,
  photo_content_layer_added: PRIORITY_NORMAL,
  photo_text_edited: PRIORITY_LOW,
  photo_content_gated: PRIORITY_HIGH,
  photo_compare_used: PRIORITY_LOW,
  photo_project_saved: PRIORITY_NORMAL,
  photo_export_started: PRIORITY_HIGH,
  photo_export_completed: PRIORITY_HIGH,
  photo_export_failed: PRIORITY_HIGH,
  photo_export_gated: PRIORITY_HIGH,

  // Medi (MM107)
  assistant_opened: PRIORITY_HIGH,
  assistant_message_sent: PRIORITY_HIGH,
  assistant_response_completed: PRIORITY_NORMAL,
  assistant_response_failed: PRIORITY_HIGH,
  assistant_edits_applied: PRIORITY_HIGH,
  assistant_edits_rejected: PRIORITY_NORMAL,
  assistant_edits_undone: PRIORITY_HIGH,
  assistant_action_clicked: PRIORITY_NORMAL,
  assistant_link_clicked: PRIORITY_NORMAL,
  assistant_feedback_given: PRIORITY_NORMAL,
  assistant_edit_kept: PRIORITY_NORMAL,
  assistant_edits_staged_decision: PRIORITY_NORMAL,
  assistant_show_me_clicked: PRIORITY_NORMAL,
  assistant_auto_apply_toggled: PRIORITY_NORMAL,
  assistant_job_proposed: PRIORITY_NORMAL,
  assistant_job_confirmed: PRIORITY_HIGH,
  assistant_build_started: PRIORITY_NORMAL,
  assistant_build_completed: PRIORITY_HIGH,
  assistant_limit_hit: PRIORITY_CRITICAL,

  // Video / audio summary (MM75)
  summary_generated: PRIORITY_HIGH,

  // Voices (MM79)
  voice_created: PRIORITY_NORMAL,
  voice_generated: PRIORITY_NORMAL,

  // Trust (MM85)
  contact_submitted: PRIORITY_NORMAL,

  // App waitlist (MM180)
  app_waitlist_opened: PRIORITY_NORMAL,
  app_waitlist_sent: PRIORITY_HIGH,

  // Reviews: the public marquee (MM153)
  reviews_marquee_viewed: PRIORITY_NORMAL,
  reviews_marquee_paused: PRIORITY_NORMAL,

  // Promo (MM145)
  promo_page_viewed: PRIORITY_NORMAL,
  promo_video_played: PRIORITY_NORMAL,
  promo_video_closed: PRIORITY_NORMAL,
  promo_plan_selected: PRIORITY_NORMAL,

  // Reviews: the ask and the composer (MM151)
  review_prompt_shown: PRIORITY_NORMAL,
  review_prompt_dismissed: PRIORITY_NORMAL,
  review_star_selected: PRIORITY_NORMAL,
  review_submitted: PRIORITY_NORMAL,
  review_abandoned: PRIORITY_NORMAL,
  review_deleted: PRIORITY_NORMAL,
  review_help_clicked: PRIORITY_NORMAL,

  // Tool feedback (MM166)
  result_feedback_given: PRIORITY_NORMAL,
  result_feedback_detailed: PRIORITY_NORMAL,
  general_feedback_opened: PRIORITY_NORMAL,
  general_feedback_sent: PRIORITY_NORMAL,

  // Recorder (MM203)
  recorder_started: PRIORITY_HIGH,
  recorder_completed: PRIORITY_HIGH,

  // AI app connector (MM208)
  connector_connected: PRIORITY_HIGH,
  connector_revoked: PRIORITY_HIGH,
  connector_call: PRIORITY_NORMAL,
  connector_stopped: PRIORITY_HIGH,

  // Quality
  client_error: PRIORITY_HIGH,
  web_vital: PRIORITY_LOW,
};

/** Media kinds the server accepts. `pdf` is normalized to `document` server-side. */
export type MediaKind = 'image' | 'video' | 'audio' | 'document' | 'unknown';

/** Route families. Derived from the pathname; see `pageTypeFromPathname`. */
export type PageType =
  | 'tool'
  | 'home'
  | 'pricing'
  | 'blog'
  | 'tutorial'
  | 'about'
  | 'how_it_works'
  | 'account'
  | 'legal'
  /** MM145: the /sign-up promo page (QR and campaign landings). */
  | 'promo'
  | 'other';

export type Tier = 'anonymous' | 'free' | 'premium' | 'pro' | 'operator';

/**
 * Values a property may hold. Deliberately narrow — no functions, no Dates, no
 * class instances — because everything here has to survive `JSON.stringify` into
 * localStorage and back out again on outbox recovery.
 */
export type PropertyValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | PropertyValue[]
  | { [key: string]: PropertyValue };

export type EventProperties = Record<string, PropertyValue>;

/* ---------------------------------------------------------------------------
 * Per-event property shapes.
 *
 * Required members are the ones an event is meaningless without: a job event with
 * no job_id cannot be correlated with the API, and a client_error with no message
 * cannot be triaged. Everything else is optional so a call site can send what it
 * actually knows instead of inventing filler.
 * ------------------------------------------------------------------------- */

export interface PageViewProps {
  page_title?: string;
  is_initial?: boolean;
}

export interface PageLeaveProps {
  /** Visible AND focused AND recently interacted-with. The engagement number. */
  active_ms: number;
  visible_ms: number;
  duration_ms: number;
  max_scroll_pct: number;
  /**
   * True on every leave this client sends: the numbers cover only the slice since the previous
   * leave, not the whole page view. Lets the service tell slice leaves from legacy cumulative ones.
   */
  slice?: boolean;
}

export interface SessionStartProps {
  entry_pathname?: string;
  /** The client's guess; the server decides authoritatively on session close. */
  is_first_session_guess?: boolean;
}

export interface ToolViewedProps {
  entry_point?: 'tool_page' | 'homepage' | 'embedded' | 'other';
}

export interface FileSelectedProps {
  /** Safe extension ONLY. Never a filename — see `safeFileExtension`. */
  file_extension: string;
  size_bytes: number;
  file_size_mb?: number;
  media_kind?: MediaKind;
  /** `recorder` (MM203): a recording handed on from the recorder to this tool. */
  source?: 'picker' | 'drop' | 'paste' | 'recorder';
}

export interface FileRejectedProps {
  reason: string;
  file_extension?: string;
  size_bytes?: number;
  limit_bytes?: number;
}

export interface UploadStartedProps {
  size_bytes?: number;
  transport?: 'post' | 'presigned_put';
}

export interface UploadCompletedProps extends UploadStartedProps {
  duration_ms?: number;
}

export interface UploadFailedProps {
  reason: string;
  status?: number;
  size_bytes?: number;
  duration_ms?: number;
  transport?: 'post' | 'presigned_put';
}

/**
 * MM185: how a compression was asked for, on job_started and repeated on its terminal event.
 * Only compress video / compress image send these.
 */
export interface CompressTargetProps {
  /** `quality` (level or quality number) or `target_size` (a size in bytes). */
  compress_mode?: 'quality' | 'target_size';
  /** The size the visitor asked for, in bytes (target_size only). */
  target_size_bytes?: number;
  /** The chip that set the size (video discord|whatsapp|email, image 50kb|100kb|200kb|1mb), or `custom`. */
  target_preset?: string;
}

export interface JobStartedProps extends CompressTargetProps {
  job_id: string;
  /** A stable hash of the option set, so popular configurations are countable. */
  options_hash?: string;
  target_format?: string;
  source_format?: string;
  /** MM201: a vocal remover stem split's count (2, 4 or 6). */
  stems?: 2 | 4 | 6;
  /** MM200: transcription only, whether speaker labels were asked for. */
  speakers?: 'on' | 'off';
  /** MM195: an AI image upscale's size (2, 4 or 8). */
  scale?: 2 | 4 | 8;
}

export interface JobCompletedProps extends CompressTargetProps {
  job_id: string;
  /** From lib/analytics/jobTimings, never from component state. */
  duration_ms?: number;
  output_bytes?: number;
  output_format?: string;
  /** Accepted → processing wait on the shared GPU queue, when the API reports it. */
  queue_wait_ms?: number;
  /** MM201: a stem split repeats the count it started with. */
  stems?: 2 | 4 | 6;
  /** MM200: transcription only, repeated from job_started. */
  speakers?: 'on' | 'off';
  /** MM195: an AI image upscale repeats the size it started with. */
  scale?: 2 | 4 | 8;
}

export interface JobFailedProps extends CompressTargetProps {
  job_id: string;
  duration_ms?: number;
  reason?: string;
  stage?: string;
  /** MM201: a stem split repeats the count it started with. */
  stems?: 2 | 4 | 6;
  /** MM200: transcription only, repeated from job_started. */
  speakers?: 'on' | 'off';
  /** MM195: an AI image upscale repeats the size it started with. */
  scale?: 2 | 4 | 8;
}

export interface ResultPreviewedProps {
  job_id?: string;
  preview_kind?: 'image' | 'video' | 'audio' | 'text' | 'transcript' | 'archive' | 'document' | 'stream' | 'other';
}

export type ResultSurface = 'home' | 'tool_page' | 'tutorial' | 'history' | 'shared';
export type ResultCompareMode = 'wipe' | 'side_by_side' | 'toggle' | 'synced' | 'ab';
export type ResultEntryKind = 'image' | 'video' | 'audio' | 'text' | 'other';
export type ResultRung = 'auto' | '240p' | '360p' | '480p' | '720p' | '1080p' | '1440p' | '2160p' | 'other';

export interface ResultViewedProps {
  job_id: string;
  kind: string;
  surface: ResultSurface;
  has_original: boolean;
}

export type MetadataSurface = 'home' | 'tool_page' | 'result' | 'history';
export type MetadataTagBucket = '0' | '1-25' | '26-100' | '101-500' | '500+';
export type MetadataPrivacyFlag = 'location' | 'identity' | 'device' | 'history';

// Metadata inspector (MM11). Enums and buckets only: never tag names, values, file names or coordinates.
export interface MetadataInspectedProps {
  surface: MetadataSurface;
  kind: string;
  tag_bucket: MetadataTagBucket;
  has_gps: boolean;
  has_c2pa: boolean;
}
export interface MetadataSectionToggledProps {
  category: string;
  open: boolean;
}
export type MetadataSearchUsedProps = Record<string, never>;
export interface MetadataPrivacyFilterUsedProps {
  flag: MetadataPrivacyFlag;
}
export interface MetadataDiffOpenedProps {
  tool: string;
  removed_bucket: MetadataTagBucket;
  added_bucket: MetadataTagBucket;
  changed_bucket: MetadataTagBucket;
}
export interface MetadataDiffModeChangedProps {
  mode: 'unified' | 'split';
}
export interface MetadataBinaryDownloadedProps {
  category: string;
}

export interface ResultCompareUsedProps {
  job_id: string;
  kind: string;
  mode: ResultCompareMode;
}

export interface ResultDownloadClickedProps {
  job_id: string;
  kind: string;
  surface: ResultSurface;
  viewed_first: boolean;
}

export interface ResultArchiveEntryOpenedProps {
  job_id: string;
  entry_kind: ResultEntryKind;
}

export interface ResultStreamRungSelectedProps {
  job_id: string;
  rung: ResultRung;
}

export interface TranscriptCueSeekedProps {
  job_id: string;
}

export interface DownloadStartedProps {
  job_id?: string;
  output_format?: string;
  size_bytes?: number;
}

export interface DownloadCompletedProps extends DownloadStartedProps {
  duration_ms?: number;
  /** How the file reached the device: saved from page memory, or a signed link opened. */
  via?: 'memory' | 'link';
}

export interface DownloadFailedProps {
  job_id?: string;
  reason: string;
  status?: number;
}

export interface ToolResetProps {
  /** What preceded the reset. A retry after failure means something very different from a fresh start after a download. */
  after?: 'success' | 'failure' | 'idle';
}

export interface OptionsChangedProps {
  option: string;
  value?: PropertyValue;
}

export type AuthMethod = 'google' | 'email' | 'apple' | 'other';

export interface AuthPromptShownProps {
  source: string;
}

export interface AuthModalOpenedProps {
  source?: string;
  mode?: 'signin' | 'signup';
}

export interface AuthModalClosedProps {
  /** Whether it closed because auth succeeded, or because it was abandoned. */
  completed: boolean;
  mode?: 'signin' | 'signup';
}

export interface AuthMethodProps {
  method: AuthMethod;
}

export interface AuthFailedProps {
  method: AuthMethod;
  stage?: string;
  reason?: string;
}

export interface PasswordResetRequestedProps {
  surface: 'web' | 'app';
}

export interface PricingViewedProps {
  placement?: string;
}

/**
 * MM33 upgrade moments. `UpgradeCTAClickedProps.placement` stays a string (older surfaces
 * pass their own), but the four moment surfaces pick from this union so a typo cannot
 * silently fork the funnel. The limit that triggered an interstitial rides on `cta_id`.
 */
export type UpgradeMomentPlacement =
  | 'quota_chip'
  | 'limit_interstitial'
  | 'queue_line'
  | 'yearly_nudge';

export interface UpgradeCTAClickedProps {
  placement: string;
  cta_id?: string;
  from_tier?: Tier;
}

/** Billing interval, mirroring the API's billing.Interval* constants. */
export type BillingIntervalProp = 'monthly' | 'yearly';

/** The plan bought or changed to (MM39/MM40), mirroring the API's config.Plan* constants. */
export type BillingPlanProp = 'premium' | 'pro';

/** The billing currency (MM69), lowercase ISO 4217 as Stripe spells it. Same numerals in both. */
export type BillingCurrencyProp = 'usd' | 'eur';

export interface CheckoutStartedProps {
  interval: BillingIntervalProp;
  placement: string;
  /** MM40. Optional so a catalog without it (before MM41) still accepts the event shape. */
  plan?: BillingPlanProp;
  /** MM69: the currency the Checkout Session was opened in. */
  currency: BillingCurrencyProp;
}

export interface CheckoutCompletedProps {
  interval: BillingIntervalProp;
  plan?: BillingPlanProp;
  /** MM69: the subscription's currency when the API reports it, else the visitor's resolved choice. */
  currency: BillingCurrencyProp;
}

export interface BillingPlanChangeRequestedProps {
  from: BillingPlanProp;
  to: BillingPlanProp;
  timing: 'immediate' | 'period_end';
  /** MM69: the subscription's (locked) currency. */
  currency: BillingCurrencyProp;
}

/**
 * MM69. source: `toggle` = the visitor flipped the USD / EUR toggle; `lock` = their stored pick
 * was replaced by the currency their subscription is billed in. placement: pricing |
 * billing_panel | interstitial | auth_modal.
 */
export interface BillingCurrencyChangedProps {
  from: BillingCurrencyProp;
  to: BillingCurrencyProp;
  source: 'toggle' | 'lock';
  placement: string;
}

export interface BillingPlanChangeCancelledProps {
  /** The plan kept (pro). */
  from: BillingPlanProp;
  /** The scheduled plan that was released (premium). */
  to: BillingPlanProp;
}

// checkout_abandoned carries no properties.
export type CheckoutAbandonedProps = Record<string, never>;

export interface PortalOpenedProps {
  placement: string;
}

export interface SubscriptionStatusViewedProps {
  status: string;
  interval: string;
}

export interface RetentionOfferProps {
  offer: 'retain7' | 'retain6' | 'resume';
}

export interface QuotaWarningShownProps {
  limit?: number;
  remaining?: number;
  scope?: string;
}

export interface QuotaExceededShownProps {
  limit?: number;
  scope?: string;
}

export interface ContentReadProgressProps {
  pct: 25 | 50 | 75;
  slug?: string;
  content_type?: 'blog' | 'tutorial';
}

export interface ContentReadCompletedProps {
  slug?: string;
  content_type?: 'blog' | 'tutorial';
  active_ms?: number;
}

export interface CTAClickedProps {
  cta_id: string;
  placement?: string;
  href?: string;
}

export interface FeatureUsedProps {
  feature: string;
  action: string;
  value?: PropertyValue;
}

/** Preset buckets for the account retention window; `custom` is any non-preset hour count. */
export type RetentionSettingBucket = '24h' | '7d' | '30d' | '90d' | '6mo' | '1y' | '2y' | 'custom';
export type ReopenedAgeBucket = '<1d' | '1-7d' | '7-30d' | '30-90d' | '90d+';
export type DataDeletedScope = 'item' | 'all' | 'account';
/** What was deleted. `all_files` is the delete-all action; `account` the whole account. */
export type DataDeletedKind = 'result' | 'project' | 'all_files' | 'account';

export interface RetentionSettingChangedProps {
  from_bucket: RetentionSettingBucket;
  to_bucket: RetentionSettingBucket;
}
export type OnboardingStepId = 'keep_results' | 'darkroom_projects' | 'retention';
export type OnboardingAction = 'next' | 'cta' | 'skip' | 'dismiss';
export interface OnboardingStepViewedProps {
  step: 1 | 2 | 3;
  step_id: OnboardingStepId;
}
export interface OnboardingStepCompletedProps {
  step: 1 | 2 | 3;
  action: OnboardingAction;
}
export interface DataDeletedProps {
  scope: DataDeletedScope;
  kind: DataDeletedKind;
}
export type DataExportRequestedProps = Record<string, never>;
export interface HistoryItemReopenedProps {
  /** Media kind of a result (`video`, `image`, ...) or `project` for a Darkroom project. */
  kind: string;
  age_bucket: ReopenedAgeBucket;
  /** MM30: `account` (Account page, the default when absent) or `local` (the guest Recent strip). */
  source?: HistorySource;
}

export type HistorySource = 'account' | 'local';
export type DaysSinceLastBucket = '0' | '1' | '2_3' | '4_7' | '8_30' | '31_plus';
export type HoursSinceSignupBucket = '<1h' | '1-24h' | '1-7d' | '7d+';

export interface ActivationFirstJobCompletedProps {
  tool_slug: string | null;
  media_kind: MediaKind;
  /** Bucket since account creation; null for guests. */
  hours_since_signup: HoursSinceSignupBucket | null;
  /** True when the person was signed out. */
  guest: boolean;
}
export interface ReturnVisitProps {
  days_since_last: DaysSinceLastBucket;
}
export interface ShareLinkCopiedProps {
  job_kind: MediaKind;
  source: string;
}

export interface ScrollDepthProps {
  pct: 25 | 50 | 75 | 100;
}

/** MM170: the viewport width bucket (sm < 640 px, md < 1024 px, lg otherwise). */
export type ViewportBucket = 'sm' | 'md' | 'lg';

/**
 * MM170: active, visible dwell per `[data-section]`, once per page leave. Keys are
 * section ids (`^[a-z0-9-]{1,48}$`), values whole ms rounded to 100 (≤ 3,600,000),
 * at most 40 sections; `order` is first-seen (page) order.
 */
export interface SectionDwellProps {
  sections: Record<string, number>;
  order?: string[];
  deepest: string;
  page_height_px: number;
  viewport_bucket: ViewportBucket;
}

/**
 * MM170: one primary-button click. `x`/`y` are fractions 0–1 of the section's box;
 * `label` is the nearest `data-track`, else `tag:role`, else `other` — never text.
 */
export interface HeatmapClickProps {
  section: string;
  x: number;
  y: number;
  viewport_bucket: ViewportBucket;
  label: string;
  rage?: boolean;
}

/** MM170: the closed `ui_interaction` verb vocabulary (server-enforced). */
export type InteractionAction =
  | 'click'
  | 'play'
  | 'pause'
  | 'toggle'
  | 'switch'
  | 'open'
  | 'close'
  | 'submit'
  | 'hover';

/** MM170: an interaction with a `[data-track]` element. `value` is a closed vocabulary. */
export interface UiInteractionProps {
  name: string;
  action: InteractionAction;
  value?: string;
}

/* ---------------------------------------------------------------------------
 * Content Studio (Darkroom) — ADR ws/0003.
 *
 * Studio props are camelCase (matching the editor's EDL vocabulary rather than
 * the wire funnel's snake_case) and are WITHOUT EXCEPTION enums or buckets from
 * `lib/analytics/buckets.ts`. Raw counts, filenames, project names, and caption
 * text are forbidden. `host` says which surface the editor ran on — the MM site
 * or CreaTV's embedded Darkroom.
 * ------------------------------------------------------------------------- */

export type StudioHost = 'mm' | 'creatv';

/** Media kind vocabulary for the media bin (narrower than MediaKind — no documents). */
export type StudioImportKind = 'video' | 'audio' | 'image' | 'other';

export interface StudioHostProp {
  host?: StudioHost;
}

export type StudioProjectCreatedProps = StudioHostProp;

export type StudioProjectOpenedProps = StudioHostProp;

export interface StudioProjectClosedProps extends StudioHostProp {
  /** Timeline duration bucket, NOT wall-clock (that is sessionSecondsBucket on the edit summary). */
  durationBucket: string;
  clipCountBucket: string;
  trackCountBucket: string;
}

export interface StudioMediaImportedProps extends StudioHostProp {
  kind: StudioImportKind;
  sizeBucket: string;
  /** Size of the import gesture this file arrived in (multi-file drop → one bucket on each). */
  batchBucket: string;
}

export interface StudioDeriveUsedProps extends StudioHostProp {
  /** Server derive operation — a closed vocabulary ('voice_clean', 'split_vocals', …). */
  op: string;
}

export interface StudioCaptionsGeneratedProps extends StudioHostProp {
  cueCountBucket: string;
  /** MM121: the cues carry Whisper word timings. */
  hasWords?: boolean;
}

/** MM121: the caption style fields the editor reports (closed vocabulary; never caption text). */
export type StudioCaptionStyleField =
  | 'fontFamily' | 'fontSizePct' | 'color' | 'highlightColor' | 'outlineColor' | 'outlineWidth' | 'shadow'
  | 'backgroundMode' | 'backgroundColor' | 'backgroundOpacity' | 'position' | 'maxWidthPct' | 'bold'
  | 'uppercase' | 'wordsPerGroup' | 'animation' | 'animationStrength';

/** MM121: one caption style field changed in the caption editor (debounced per field and gesture). */
export interface StudioCaptionStyleChangedProps extends StudioHostProp {
  field: StudioCaptionStyleField;
  /** The style's animation after the change: none | karaoke_fill | highlight | pop (MM122 + bounce | word_by_word | box_highlight | fade | typewriter | glow). */
  animation: string;
  /** The look the style started from (a catalog id), 'saved' (an account look) or 'none'. */
  lookId: string;
  hasWords: boolean;
}

/** MM121: a named caption look was applied. */
export interface StudioCaptionLookAppliedProps extends StudioHostProp {
  lookId: string;
  source: 'ui' | 'medi';
}

/** MM122: one per-word edit on the caption lane (never caption text). */
export interface StudioCaptionWordEditedProps extends StudioHostProp {
  kind: 'retime' | 'emphasis' | 'reset';
  source: 'ui' | 'medi';
}

/** MM122: a caption look saved to the account; count = saved looks after the save, bucketed. */
export interface StudioCaptionLookSavedProps extends StudioHostProp {
  tier: string;
  count: '1' | '2-5' | '6-10' | '11-50' | '51+';
}

/** MM122: the saved caption look cap was hit; limit = the plan's cap. */
export interface StudioCaptionLookLimitHitProps extends StudioHostProp {
  tier: string;
  limit: number;
}

/**
 * MM198: one cut made by text. Buckets only, never the words: what was cut is a transcript of
 * someone's media. `kind`: words, a pause chip, both, or a time range (Medi).
 */
export interface StudioTranscriptCutProps extends StudioHostProp {
  source: 'ui' | 'medi';
  kind: 'words' | 'pause' | 'mixed' | 'range';
  wordsBucket: TranscriptWordsBucket;
  secondsBucket: CutSecondsBucket;
}

/** MM198: "Remove silences" applied (pauses found at the threshold, how many were cut, time saved). */
export interface StudioSilencesRemovedProps extends StudioHostProp {
  foundBucket: string;
  removedBucket: string;
  savedSecondsBucket: CutSecondsBucket;
  thresholdBucket: SilenceThresholdBucket;
}

/** MM121: the JASSUB caption preview could not start; plain-text captions are shown instead. */
export interface StudioCaptionRendererFallbackProps extends StudioHostProp {
  reason: 'unsupported' | 'load_failed' | 'render_failed';
}

export interface StudioExportStartedProps extends StudioHostProp {
  preset: 'low' | 'medium' | 'high';
  /**
   * The derived output label (MM118): 'h264' | 'hevc' | 'mp3' | 'wav' for the combinations
   * those always meant, else '<container>_<video>_<audio>' from the API's output table
   * (closed list: lib/studio/studioOutputs.json `formats`). Pre-part-20 builds sent 'mp4'.
   */
  format: string;
  /** MM118: mp4 | mov | mkv | mp3 | wav (MM119: + webm | opus; MM120: + flac). Absent from the legacy CreaTV body. */
  container?: string;
  /** MM118: h264 | hevc | none (MM119: + vp9; MM120: + av1 | prores). */
  videoCodec?: string;
  /** MM118: aac | pcm_s16le | mp3 (MM119: + opus | vorbis; MM120: + flac | pcm_s24le). */
  audioCodec?: string;
  /** MM118: kbps from the codec's closed list; 0 = the codec has none (PCM). */
  audioBitrate?: number;
  /** MM118: 1 | 2. */
  audioChannels?: number;
  /** MM118: preset list or the Premium/Pro Advanced picker. */
  mode?: 'preset' | 'advanced';
  /**
   * Output height rung ('720p' | '1080p' | '1440p' | '2160p'), or 'canvas' for the
   * project's own size, or 'audio' for audio-only. A closed vocabulary; never a
   * free-form size.
   */
  resolution: string;
  /** Part 20: the one explicit captions choice (MM119: + embedded, a subtitle track). */
  captionsMode?: 'none' | 'burn_in' | 'sidecar' | 'embedded';
  /** MM121: the burned-in caption animation (none | karaoke_fill | highlight | pop); 'none' when nothing is burned in. */
  captionAnimation?: string;
}

export interface StudioExportCompletedProps extends StudioExportStartedProps {
  /** Client-observed render seconds / timeline seconds. */
  durationRatioBucket?: string;
}

export interface StudioExportFailedProps extends StudioExportStartedProps {
  durationRatioBucket?: string;
}

export interface StudioExportFormatLockedProps extends StudioHostProp {
  /** An output token (mp4|mov|mkv|webm|mp3|wav|opus|flac|h264|hevc|vp9|av1|prores|aac|pcm_s16le|vorbis|pcm_s24le|subs_embedded) or 'advanced'. MM120's Pro-only tokens carry required 'pro'. */
  option: string;
  /** The lowest plan that unlocks it. */
  required: 'free' | 'premium' | 'pro';
  /** The caller's tier. */
  tier: Tier;
}

export interface StudioPublishRequestedProps extends StudioHostProp {
  /** Always true today — publish only exists inside the CreaTV embed. */
  embed: boolean;
}

export type StudioRecoveryOfferedProps = StudioHostProp;
export type StudioRecoveryAcceptedProps = StudioHostProp;
export type StudioSaveConflictProps = StudioHostProp;
export type StudioVersionRestoredProps = StudioHostProp;

/** How long a still-image clip was held after a right-trim gesture (imageHoldBucket). */
export type StudioImageHoldBucket = '<=5s' | '<=30s' | '<=5m' | '<=1h' | '>1h';

export interface StudioImageClipExtendedProps extends StudioHostProp {
  durationBucket: StudioImageHoldBucket;
}

/**
 * The session-aggregated edit summary (ADR ws/0003 class 2).
 *
 * Every value is a countBucket STRING, not a number, and counters sit at zero
 * until their feature ships (parts 14–21) — the taxonomy is complete now so
 * later parts only add increment calls. Built exclusively by
 * `lib/studio/telemetry.ts`; nothing else should construct one.
 */
export interface StudioEditSummaryProps extends StudioHostProp {
  splits?: string;
  trimsRoll?: string;
  trimsSlip?: string;
  trimsSlide?: string;
  trimsRipple?: string;
  transitionsAdded?: string;
  /** Per-type breakdown, bucketed values keyed by transition type. */
  transitionsByType?: Record<string, string>;
  keyframesAdded?: string;
  keyframesByProperty?: Record<string, string>;
  effectsAdded?: string;
  effectsByType?: Record<string, string>;
  titlesAdded?: string;
  speedChanges?: string;
  markersAdded?: string;
  mixerAdjustments?: string;
  toolSwitches?: string;
  shortcutInvocations?: string;
  uiInvocations?: string;
  undoCount?: string;
  redoCount?: string;
  /** Part 21: folder/label/rename/move actions in the media bin. */
  binOrganizations?: string;
  assetsDeleted?: string;
  uploadRetries?: string;
  voiceoversRecorded?: string;
  /** Part 18: group / ungroup actions (ungroup is not separately keyed — one counter). */
  clipsGrouped?: string;
  /** Part 18: Detach audio actions. */
  audioDetached?: string;
  /** Part 18: track rename / lock / hide / solo / height changes. */
  trackControlChanges?: string;
  /** Part 18: marker edits (move / rename / recolor / delete). `markersAdded` counts adds. */
  markersEdited?: string;
  /** Part 20: project canvas changes (Change canvas dialog). */
  canvasChanges?: string;
  /** Part 20: playhead frame-as-PNG exports. */
  framesExported?: string;
  /** Part 20: "Render again" from the Exports panel. */
  exportsRerendered?: string;
  sessionSecondsBucket: string;
}

/** Periodic editor performance sample (ADR ws/0003 class 3). Buckets only. */
export interface StudioPerfSampleProps extends StudioHostProp {
  fpsBucket?: string;
  droppedFrameRatioBucket?: string;
  seekLatencyP95Bucket?: string;
  saveRttBucket?: string;
  webglFallback?: boolean;
  /** Present on at most one sample per editor session. */
  ttiMsBucket?: string;
  /** Preview render quality in effect at flush ('full' | 'half' | 'quarter'), part 11. */
  qualityLevel?: string;
  /** Bucketed count of auto-degrade step-downs in the window, part 11. */
  degradeActivations?: string;
  /** Bucketed count of playing-mode drift re-seeks in the window (MM70). */
  resyncSeeks?: string;
  /** Bucketed count of stuck seek/buffer recoveries in the window (MM70). */
  stuckRecoveries?: string;
}

/* ---------------------------------------------------------------------------
 * Motion (code name vector) — MM49, design MOTION_SVG_ANIMATOR.md §3.8.
 *
 * snake_case like the funnel (the design's names). WITHOUT EXCEPTION enums or
 * buckets from `lib/analytics/buckets.ts` (`vector*Bucket`): no layer counts,
 * byte sizes, durations or timings in the raw. Never a filename or project
 * name. Built only by `lib/vector/analytics.ts`.
 * ------------------------------------------------------------------------- */

/** How the editor opened: /motion/new, a browser-only draft, or an account project. */
export type VectorEditorSource = 'new' | 'draft' | 'account';
/**
 * What a new project's first content was. `template`: opened from an example on /tools/motion
 * (`/motion/new?template=<kind>`, MM196). `vectorize` is reserved (no editor UI yet).
 */
export type VectorCreateSource = 'blank' | 'svg_import' | 'lottie_import' | 'template' | 'vectorize';
export type VectorImportFormat = 'svg' | 'lottie' | 'motion_json';
export type VectorDrawTool = 'rect' | 'ellipse' | 'line' | 'pen' | 'text';
export type VectorAnimatorName = 'drawOn' | 'motionPath' | 'morph' | 'gradient' | 'maskClip' | 'blur';
/** The export dialog's format ids (js and ts are both counted as the server's js_ts). */
export type VectorExportFormatProp =
  | 'svg_static'
  | 'svg_animated'
  | 'lottie'
  | 'react_tsx'
  | 'js'
  | 'ts'
  | 'flutter'
  | 'gif'
  | 'png_sequence'
  | 'mp4'
  | 'webm';
export type VectorRuntimeProp = 'css' | 'anime';
export type VectorUpgradePathProp = 'signup' | 'premium' | 'pro' | 'none';
export type VectorExportFailReason =
  | 'locked'
  | 'cap'
  | 'limit'
  | 'unavailable'
  | 'unsupported'
  | 'unsafe'
  | 'codec'
  | 'too_large'
  | 'cancelled'
  | 'error';

export interface VectorEditorOpenedProps {
  source: VectorEditorSource;
}

export interface VectorProjectCreatedProps {
  source: VectorCreateSource;
}

export interface VectorImportProps {
  format: VectorImportFormat;
  /** countBucket of the imported layers. */
  layers: string;
  /** countBucket of import warnings (unsupported features). */
  unsupported_count: string;
}

export type VectorImportCompletedProps = VectorImportProps;
export type VectorImportFailedProps = VectorImportProps;

export interface VectorToolUsedProps {
  tool: VectorDrawTool;
}

export interface VectorKeyframeAddedProps {
  /** Track property, gradient stop indices folded (`gradientStop.color`). */
  property: string;
}

export interface VectorAnimatorUsedProps {
  animator: VectorAnimatorName;
}

export interface VectorExportProps {
  format: VectorExportFormatProp;
  runtime?: VectorRuntimeProp;
  /** vectorDurationBucket of the exported span. */
  duration_ms: string;
  /** vectorHeightBucket of the output height ('0' = not applicable). */
  height: string;
  /** vectorFpsBucket of the output rate ('0' = not applicable). */
  fps: string;
  /** vectorBytesBucket of the produced file (completed only). */
  bytes?: string;
  /** vectorMsBucket of the wall-clock export time (completed / failed). */
  ms?: string;
}

export type VectorExportStartedProps = VectorExportProps;
export type VectorExportCompletedProps = VectorExportProps;

export interface VectorExportFailedProps extends VectorExportProps {
  reason: VectorExportFailReason;
}

export interface VectorExportGatedProps {
  /** The dialog format, or `import_lottie` for a refused Lottie import. */
  format: VectorExportFormatProp | 'import_lottie';
  tier: Tier;
  upgrade_path: VectorUpgradePathProp;
}

export interface VectorProjectSavedProps {
  /** vectorRevisionBucket. */
  revision: string;
  /** vectorBytesBucket of the saved document. */
  bytes: string;
}

/* ---------------------------------------------------------------------------
 * Aperture (code name photo) — MM101, design PHOTO_EDITOR.md §10.
 *
 * snake_case like the funnel. WITHOUT EXCEPTION enums or buckets from
 * `lib/analytics/buckets.ts`: never a slider value, a filename, a project name
 * or a raw size. Built only by `lib/photo/analytics.ts`.
 * ------------------------------------------------------------------------- */

/** How the editor opened. `app_intake` / `app_share` are reserved for the mobile hand-off (MA50-MA52). */
export type PhotoEditorSource = 'upload' | 'tool_page' | 'result' | 'history' | 'projects' | 'app_intake' | 'app_share';
export type PhotoFormatProp = 'jpg' | 'png' | 'webp' | 'avif' | 'tiff';
export type PhotoMaskKindProp = 'gradient' | 'radial' | 'brush' | 'luminosity' | 'colorRange' | 'subject';
export type PhotoCompareMode = 'hold' | 'split' | 'wipe';
export type PhotoGateReasonProp = 'megapixels' | 'batch' | 'projects';
export type PhotoUpgradePathProp = 'signup' | 'premium' | 'pro' | 'none';
export type PhotoFailReason =
  | 'locked'
  | 'limit'
  | 'quota'
  | 'unavailable'
  | 'too_large'
  | 'unsupported'
  | 'render'
  | 'timeout'
  | 'cancelled'
  | 'error';

export interface PhotoEditorOpenedProps {
  source: PhotoEditorSource;
  /** The browser decoded the photo itself (false: the server's proxy was used). */
  local_decode: boolean;
}

export interface PhotoProjectCreatedProps {
  source_format: string;
  /** photoMegapixelBucket. */
  megapixels_bucket: string;
  has_alpha: boolean;
}

export interface PhotoAdjustmentChangedProps {
  /** The layer type (an enum of the 27 adjustment types). */
  adjustment: string;
  /** The parameter KEY only, never its value. */
  param: string;
}

export interface PhotoMaskAddedProps {
  mask_kind: PhotoMaskKindProp;
}

export type PhotoAiRequestedProps = Record<string, never>;
export interface PhotoAiCompletedProps {
  /** vectorMsBucket of the wall-clock request time. */
  ms: string;
}
export interface PhotoAiFailedProps extends PhotoAiCompletedProps {
  reason: PhotoFailReason;
}

export interface PhotoPresetAppliedProps {
  /** The built-in id (or `auto`); `custom` for the visitor's own presets. */
  preset_id: string;
  builtin: boolean;
  /** MM103: where the preset came from. */
  scope: PhotoPresetScope;
}

/** `builtin` ships with the app, `server` is on the visitor's account, `local` is this browser's IndexedDB. */
export type PhotoPresetScope = 'builtin' | 'server' | 'local';

export interface PhotoPresetSavedProps {
  /** Always false: a saved preset is the visitor's own. */
  builtin: false;
  scope: 'server' | 'local';
  /** countBucket of the layers in the preset. */
  layers: string;
}

export interface PhotoPresetsMigratedProps {
  /** countBucket of the browser presets offered. */
  count: string;
  /** True when the visitor kept them in the browser. */
  declined: boolean;
}

/**
 * MM220: one Photoshop open attempt (signed in; the server reads the stored composite).
 * `bits` and `color_mode` come from the API's reading of the file header, and are left
 * out when it did not answer them. Never a filename or a layer name.
 */
export type PhotoPsdOutcome = 'ok' | 'no_composite' | 'too_large' | 'decode_failed';
export type PhotoPsdColorMode = 'bitmap' | 'gray' | 'indexed' | 'rgb' | 'cmyk' | 'multichannel' | 'duotone' | 'lab' | 'other';
export interface PhotoPsdOpenedProps {
  /** `layered` is reserved for MM224. */
  mode: 'flattened';
  outcome: PhotoPsdOutcome;
  bits?: '1' | '8' | '16' | '32';
  color_mode?: PhotoPsdColorMode;
}

export interface PhotoCompareUsedProps {
  mode: PhotoCompareMode;
}

export interface PhotoProjectSavedProps {
  /** countBucket of the adjustment layers. */
  layers: string;
  /** countBucket of the masks. */
  masks: string;
  /** countBucket of the heals. */
  heals: string;
  /** vectorBytesBucket of the saved document. */
  doc_bytes_bucket: string;
}

export interface PhotoExportStartedProps {
  format: PhotoFormatProp;
  megapixels_bucket: string;
  layers: string;
  masks: string;
  /** batchBucket: `1` for a single export. */
  batch_size: string;
}

export interface PhotoExportCompletedProps {
  format: PhotoFormatProp;
  megapixels_bucket: string;
  /** vectorMsBucket. */
  ms: string;
  /** vectorBytesBucket of the result (absent for a batch). */
  bytes_bucket?: string;
  /** MM221: countBucket of the content (text) layers in the exported doc. */
  content_layers?: string;
}

/** MM221: the Develop / Compose switch (or a ?mode=compose deep link); the mode switched to. */
export interface PhotoModeChangedProps {
  mode: 'develop' | 'compose';
}
/** MM221: a content layer was added (the Text tool or a Medi add_text applied). MM222: a shape (a shape tool or a Medi add_shape) carries its `shape`. */
export type PhotoContentLayerAddedProps = { kind: 'text' } | { kind: 'shape'; shape: 'rect' | 'ellipse' | 'line' | 'polygon' };
/**
 * MM221: a text layer's text or style changed, at most once per layer per 10 s. `scripts` is
 * `textScriptsProp` (closed list, comma-joined); `lines` a bucket 1|2-3|4-10|11+. Never the text.
 */
export interface PhotoTextEditedProps {
  family: string;
  scripts: string;
  lines: '1' | '2-3' | '4-10' | '11+';
  has_outline: boolean;
  has_shadow: boolean;
  has_background: boolean;
}
/** MM221: the plan's content-layer cap (`photoContentLayers`, text and shapes together) stopped an add, or the server refused with photo_content_limit. */
export interface PhotoContentGatedProps {
  kind: 'text' | 'shape';
  limit: number;
  tier: Tier;
}

export interface PhotoExportFailedProps {
  format: PhotoFormatProp;
  megapixels_bucket: string;
  ms: string;
  reason: PhotoFailReason;
}

export interface PhotoExportGatedProps {
  reason: PhotoGateReasonProp;
  tier: Tier;
  upgrade_path: PhotoUpgradePathProp;
}

/* ---------------------------------------------------------------------------
 * Video / audio summary (MM75, design VIDEO_SUMMARY.md §5). camelCase like the
 * design names them. Enums and small bounded counts only; never a title, a
 * file name or any summary text.
 * ------------------------------------------------------------------------- */

export type SummaryDepthProp = 'standard' | 'deep';

export interface SummaryGeneratedProps {
  /** timelineDurationBucket of the source's probed duration ('0' when unknown). */
  durationBucket: string;
  /** Frames the pipeline sampled (0 for audio, bounded by the tier budget, max 96). */
  frames: number;
  /** Whisper found speech. */
  hasSpeech: boolean;
  /** The EFFECTIVE depth the server recorded (a downgraded deep request reads standard). */
  depth: SummaryDepthProp;
  /** `auto` or one of the registered locale codes (closed list). */
  outputLanguage: string;
}

/* ---------------------------------------------------------------------------
 * Voices (MM79, design VOICES.md §4.5). Closed vocabularies and a length bucket;
 * never a voice name, a description, the spoken text or audio.
 * ------------------------------------------------------------------------- */

export type VoiceCreatedKindProp = 'cloned' | 'designed';
export type VoiceGeneratedKindProp = 'tts' | 'convert' | 'shift';
export type VoiceSourceProp = 'tool_page' | 'darkroom' | 'account';
/** voiceSecondsBucket (lib/analytics/buckets.ts): lower bound inclusive. */
export type VoiceSecondsBucket = '0-10' | '10-30' | '30-60' | '60-300' | '300+';

export interface VoiceCreatedProps {
  kind: VoiceCreatedKindProp;
  /** One of the 23 Chatterbox language codes (the voice's language hint). */
  languageHint: string;
}

export interface VoiceGeneratedProps {
  kind: VoiceGeneratedKindProp;
  /** Length of the generated audio (the job's resultSeconds), bucketed. */
  secondsBucket: VoiceSecondsBucket;
  /** The requested language code, or `none` (shift; convert to a saved voice). */
  language: string;
  source: VoiceSourceProp;
}

// --- Medi (MM107) ------------------------------------------------------------
// Enums, counts and buckets only: never message text, an answer, a digest, a
// frame, a doc id or a URL (design MEDI_ASSISTANT.md §14).

/** Where Medi runs: the site guide or an editor's copilot (code names). */
export type AssistantSurfaceProp = 'guide' | 'studio' | 'vector' | 'photo';
export type AssistantEntryProp = 'button' | 'shortcut' | 'chip' | 'limit_sheet';
export type AssistantTurnIndexBucket = '1' | '2-3' | '4-10' | '11+';
export type AssistantModelTierProp = 'guide' | 'copilot' | 'plan';
export type AssistantLatencyBucket = '<1s' | '1-3s' | '3-10s' | '10-30s' | '30s+';
export type AssistantOutcomeProp = 'text' | 'edits' | 'action' | 'ask' | 'static' | 'out_of_scope';
export type AssistantFailReasonProp =
  | 'upstream'
  | 'timeout'
  | 'paused'
  | 'limit'
  | 'invalid_ops'
  | 'rate_limited'
  | 'sign_in'
  | 'aborted'
  | 'error';
export type AssistantRejectReasonProp = 'validation' | 'unknown_id' | 'locked';
export type AssistantUndoBucket = '<10s' | '10-60s' | '60-300s' | '300s+';
export type AssistantActionKindProp =
  | 'navigate'
  | 'open_tool'
  | 'generate_captions'
  | 'subject_mask'
  | 'heal'
  | 'voiceover'
  | 'derive_audio'
  | 'export'
  | 'attach_file';
export type AssistantLinkTargetProp = 'tool' | 'page' | 'editor' | 'pricing';

export interface AssistantOpenedProps {
  surface: AssistantSurfaceProp;
  entry: AssistantEntryProp;
}
export interface AssistantMessageSentProps {
  surface: AssistantSurfaceProp;
  has_frame: boolean;
  turn_index_bucket: AssistantTurnIndexBucket;
  plan: boolean;
}
export interface AssistantResponseCompletedProps {
  surface: AssistantSurfaceProp;
  model_tier: AssistantModelTierProp;
  latency_bucket: AssistantLatencyBucket;
  /** Server tool rounds seen on the stream (0-4). */
  tool_rounds: number;
  outcome: AssistantOutcomeProp;
}
export interface AssistantResponseFailedProps {
  surface: AssistantSurfaceProp;
  reason: AssistantFailReasonProp;
}
export interface AssistantEditsAppliedProps {
  surface: AssistantSurfaceProp;
  op_count: number;
  /** Distinct op names, comma-joined, at most 8 (closed per-editor vocabulary). */
  op_kinds: string;
  round: 1 | 2;
}
export interface AssistantEditsRejectedProps {
  surface: AssistantSurfaceProp;
  reason: AssistantRejectReasonProp;
}
export interface AssistantEditsUndoneProps {
  surface: AssistantSurfaceProp;
  within_seconds_bucket: AssistantUndoBucket;
}
export interface AssistantActionClickedProps {
  surface: AssistantSurfaceProp;
  kind: AssistantActionKindProp;
}
export interface AssistantLinkClickedProps {
  surface: AssistantSurfaceProp;
  target_kind: AssistantLinkTargetProp;
}
export interface AssistantFeedbackGivenProps {
  surface: AssistantSurfaceProp;
  rating: 'up' | 'down';
}
export type AssistantKeptOutcome = 'exported' | 'saved' | 'session_end';
export interface AssistantEditKeptProps {
  surface: AssistantSurfaceProp;
  outcome: AssistantKeptOutcome;
}
export interface AssistantEditsStagedDecisionProps {
  surface: AssistantSurfaceProp;
  decision: 'applied' | 'discarded';
  op_count: number;
}
export interface AssistantShowMeClickedProps {
  surface: AssistantSurfaceProp;
  op: string;
}
export interface AssistantAutoApplyToggledProps {
  surface: AssistantSurfaceProp;
  enabled: boolean;
}
export type AssistantJobQuotaMetricProp = 'ops' | 'ai_ops';
export type AssistantJobQueueBucketProp = 'none' | 'short' | 'long' | 'unknown';
export interface AssistantJobProposedProps {
  surface: AssistantSurfaceProp;
  /** Tool slug. */
  tool: string;
  quota_metric: AssistantJobQuotaMetricProp;
  queue_bucket: AssistantJobQueueBucketProp;
  /** A dropped file is attached, so the card can run the job in place. */
  has_file: boolean;
}
export interface AssistantJobConfirmedProps {
  surface: AssistantSurfaceProp;
  tool: string;
  /** run = submitted from the guide with the dropped file; open = tool page opened with the settings. */
  mode: 'run' | 'open';
  quota_metric: AssistantJobQuotaMetricProp;
}
/** MM210: steps of a Medi build, bucketed (never step text). */
export type AssistantBuildStepsBucket = '0' | '1' | '2-3' | '4-6' | '7-10' | '11+';
export type AssistantBuildOutcome = 'completed' | 'step_failed' | 'stopped' | 'discarded' | 'limit' | 'error';
export interface AssistantBuildStartedProps {
  surface: AssistantSurfaceProp;
  /** Steps the build will run. */
  steps_bucket: Exclude<AssistantBuildStepsBucket, '0'>;
  /** The plan was longer than today's edits left; the build runs up to that point. */
  capped: boolean;
  /** Off: each step waits for Apply. */
  auto_apply: boolean;
}
export interface AssistantBuildCompletedProps {
  surface: AssistantSurfaceProp;
  steps_bucket: Exclude<AssistantBuildStepsBucket, '0'>;
  /** Steps that landed. */
  done_bucket: AssistantBuildStepsBucket;
  outcome: AssistantBuildOutcome;
}
export interface AssistantLimitHitProps {
  surface: AssistantSurfaceProp;
  tier: Tier;
}

/** The contact form's subject select (the API's closed vocabulary). */
export type ContactSubjectProp = 'bug' | 'billing' | 'privacy' | 'press' | 'other';

export interface ContactSubmittedProps {
  subject: ContactSubjectProp;
  /** True when the API accepted the message (202); false for every refusal or error. */
  ok: boolean;
}

// --- App waitlist (MM180) -------------------------------------------------------

/** Where the waitlist form was opened: the note under the home converter, or the footer line. */
export type AppWaitlistPlacementProp = 'home' | 'footer';
/** The boxes ticked when the form was sent. */
export type AppWaitlistPlatformsProp = 'android' | 'ios' | 'android_ios';

/** MM180: the visitor opened the waitlist form (pressed "Notify me"). Once per opening. */
export interface AppWaitlistOpenedProps {
  placement: AppWaitlistPlacementProp;
}

/** MM180: the API accepted the form (202). Never the address. */
export interface AppWaitlistSentProps {
  placement: AppWaitlistPlacementProp;
  platforms: AppWaitlistPlatformsProp;
}

// --- Reviews: the public marquee (MM153) ----------------------------------------

/** The page a reviews marquee is on. */
export type ReviewsMarqueePageProp = 'home' | 'sign_up' | 'pricing';

/** MM153: the reviews marquee was at least 50% in view (once per page view). */
export interface ReviewsMarqueeViewedProps {
  page: ReviewsMarqueePageProp;
  /** Cards rendered (the real list, not the loop's copies). */
  card_count: number;
  /** Marquee rows: 1 for 8-15 cards, 2 from 16. */
  rows: 1 | 2;
}

/** MM153: the marquee's pause button was pressed (to pause, not to play). */
export interface ReviewsMarqueePausedProps {
  page: ReviewsMarqueePageProp;
}

/** MM145: the /sign-up promo page was viewed (once per mount). */
export interface PromoPageViewedProps {
  campaign?: string;
  item?: string;
  /** Whether a landing touch (URL or stored, within 30 days) attributes this view. */
  has_attribution: boolean;
}

/** MM145: the launch film's dialog opened. */
export interface PromoVideoPlayedProps {
  campaign?: string;
  item?: string;
  placement: 'hero';
}

/** MM145: the launch film's dialog closed. */
export interface PromoVideoClosedProps {
  /** Milliseconds of the film actually played (not wall time with the dialog open). */
  watched_ms: number;
  completed: boolean;
}

/** MM145: a plan CTA on /sign-up was clicked. */
export interface PromoPlanSelectedProps {
  plan: 'free' | 'premium' | 'pro';
  interval?: BillingIntervalProp;
  campaign?: string;
  item?: string;
}

// --- Reviews: the ask and the composer (MM151) --------------------------------

/** Where a review ask or composer lives (the API's `source` / prompt-event `surface`). */
export type ReviewSurfaceProp = 'result' | 'studio_export' | 'photo_export' | 'vector_export' | 'account' | 'link';
/** A star rating. */
export type ReviewRatingProp = 1 | 2 | 3 | 4 | 5;

/** MM151: the post-result review strip opened. */
export interface ReviewPromptShownProps {
  surface: ReviewSurfaceProp;
  /** The lifetime ask count this show makes (1..3), from the server's state. */
  prompt_number: number;
  tier: 'free' | 'premium' | 'pro';
}

/** MM151: "Not now" or "Don't ask again". */
export interface ReviewPromptDismissedProps {
  surface: ReviewSurfaceProp;
  action: 'not_now' | 'never';
  prompt_number: number;
}

/** MM151: the first star chosen in a composer (once per composer open). */
export interface ReviewStarSelectedProps {
  surface: ReviewSurfaceProp;
  rating: ReviewRatingProp;
}

/** MM151: PUT /api/reviews/me succeeded. Never the text or a name. */
export interface ReviewSubmittedProps {
  surface: ReviewSurfaceProp;
  rating: ReviewRatingProp;
  has_text: boolean;
  consent_public: boolean;
  display_mode: 'name_initial' | 'first_name' | 'anonymous';
  chars_bucket: '0' | '1-99' | '100-249' | '250+';
  has_tool: boolean;
  is_edit: boolean;
}

/** MM151: a composer closed after a star, without posting. */
export interface ReviewAbandonedProps {
  surface: ReviewSurfaceProp;
  rating: ReviewRatingProp;
}

/** MM151: the author deleted their review. */
export type ReviewDeletedProps = Record<string, never>;

/** MM151: the low-rating "Contact support" link. */
export interface ReviewHelpClickedProps {
  rating: ReviewRatingProp;
}

// --- Tool feedback (MM166) ------------------------------------------------------

/** Where a result answer was given (the API's surfaces for a result record). */
export type FeedbackSurfaceProp = 'result' | 'studio_export' | 'photo_export' | 'vector_export' | 'failed';
export type FeedbackVerdictProp = 'up' | 'down' | 'failed';
/** The reason-set family of design §3.4. */
export type FeedbackToolFamilyProp = 'standard' | 'ai_image' | 'audio_ai' | 'transcription' | 'editor_export';
export type FeedbackCharsBucketProp = '0' | '1-99' | '100-249' | '250+';
export type FeedbackEntryProp = 'footer' | 'account';

/** MM166: a 👍 / 👎 was saved, or a failed job was reported (the PUT succeeded). Carries `tool_slug`. */
export interface ResultFeedbackGivenProps {
  surface: FeedbackSurfaceProp;
  verdict: FeedbackVerdictProp;
  tool_family: FeedbackToolFamilyProp;
  /** The viewer switched an earlier vote on the same result. */
  changed: boolean;
}

/** MM166: reasons and/or a note were sent for a result. Never which reasons, never the note. */
export interface ResultFeedbackDetailedProps {
  surface: FeedbackSurfaceProp;
  verdict: FeedbackVerdictProp;
  reasons_count: number;
  has_text: boolean;
  chars_bucket: FeedbackCharsBucketProp;
}

/** MM166: the general "Send feedback" sheet opened. */
export interface GeneralFeedbackOpenedProps {
  entry: FeedbackEntryProp;
}

/** MM166: general feedback was sent (the POST succeeded). Never the text, path or email. */
export interface GeneralFeedbackSentProps {
  entry: FeedbackEntryProp;
  general_kind: 'idea' | 'problem' | 'other';
  chars_bucket: FeedbackCharsBucketProp;
}

/* ---------------------------------------------------------------------------
 * Recorder (MM203). Closed vocabularies and buckets only: never a file name, a
 * window or tab title, a device label or the media.
 * ------------------------------------------------------------------------- */

export type RecorderModeProp = 'screen' | 'camera' | 'audio';
export type RecorderSurfaceProp = 'tool_page' | 'darkroom';
/** The sound actually captured: none, the microphone, the shared tab's or system's sound, or both mixed. */
export type RecorderAudioProp = 'none' | 'mic' | 'system' | 'mic_system';
/** recorderLengthBucket (lib/analytics/buckets.ts): lower bound inclusive. */
export type RecorderLengthBucket = '0-10' | '10-30' | '30-60' | '60-300' | '300-1800' | '1800+';
export type RecorderStoppedByProp = 'user' | 'limit' | 'source_ended' | 'error' | 'recovered';
export type RecorderFinalizeProp = 'remuxed' | 'native' | 'failed';

export interface RecorderStartedProps {
  mode: RecorderModeProp;
  surface: RecorderSurfaceProp;
  audio: RecorderAudioProp;
}

export interface RecorderCompletedProps {
  mode: RecorderModeProp;
  surface: RecorderSurfaceProp;
  length_bucket: RecorderLengthBucket;
  /** fileSizeBucket: <10mb | 10-100mb | 100mb-1gb | 1gb+. */
  size_bucket: string;
  container: 'webm' | 'mp4';
  stopped_by: RecorderStoppedByProp;
  finalize: RecorderFinalizeProp;
}

/** MM208: the app a connector grant belongs to (from its address, never its registered name). */
export type ConnectorAppProp = 'claude' | 'chatgpt' | 'other';

export interface ConnectorConnectedProps {
  app: ConnectorAppProp;
  /** How many of the three permissions were granted (1-3). */
  permissions_count: number;
}

export interface ConnectorRevokedProps {
  app: ConnectorAppProp;
  entry: 'account';
}

/** MM209: the connector's tool groups (the API's toolspec.go). */
export type ConnectorToolGroupProp = 'read' | 'cut' | 'look' | 'frame' | 'text' | 'time' | 'sound' | 'marker' | 'plan' | 'build';

export interface ConnectorCallProps {
  /** The tool's fixed name (`get_project`, `split`, `grade`, `propose_plan`, ...). */
  tool: string;
  /** MM209: the tool's group. */
  group: ConnectorToolGroupProp;
  outcome: 'ok' | 'refused' | 'error';
}

/** MM209: the user pressed Stop on Darkroom's AI app banner. */
export interface ConnectorStoppedProps {
  /** The app that last acted on the tab. */
  app: ConnectorAppProp;
  /** AI app calls the tab answered this session. */
  calls_bucket: '0' | '1' | '2-5' | '6-20' | '21+';
}

export interface ClientErrorProps {
  message: string;
  /** Hash of message+stack, used to dedupe an error loop down to one event. */
  stack_hash?: string;
  source?: 'window' | 'promise' | 'react' | 'manual';
  stage?: string;
  error_type?: string;
}

export interface WebVitalProps {
  metric: 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB';
  value: number;
  rating?: string;
  navigation_type?: string;
  /**
   * MM170: the locale-neutral page the metric was MEASURED on. CLS/INP often report at
   * teardown, when the event context is already the next route; the per-page vitals
   * rollup prefers this prop over the context pathname.
   */
  pathname?: string;
  /** The web-vitals attribution selector (LCP target, INP interactionTarget, CLS largestShiftTarget). */
  debug_target?: string;
  [key: string]: PropertyValue;
}

/** The name → props mapping. */
export interface EventPropsMap {
  page_view: PageViewProps;
  page_leave: PageLeaveProps;
  session_start: SessionStartProps;

  tool_viewed: ToolViewedProps;
  file_selected: FileSelectedProps;
  file_rejected: FileRejectedProps;
  upload_started: UploadStartedProps;
  upload_completed: UploadCompletedProps;
  upload_failed: UploadFailedProps;
  job_started: JobStartedProps;
  job_completed: JobCompletedProps;
  job_failed: JobFailedProps;
  result_previewed: ResultPreviewedProps;
  result_viewed: ResultViewedProps;
  metadata_inspected: MetadataInspectedProps;
  metadata_section_toggled: MetadataSectionToggledProps;
  metadata_search_used: MetadataSearchUsedProps;
  metadata_privacy_filter_used: MetadataPrivacyFilterUsedProps;
  metadata_diff_opened: MetadataDiffOpenedProps;
  metadata_diff_mode_changed: MetadataDiffModeChangedProps;
  metadata_binary_downloaded: MetadataBinaryDownloadedProps;
  result_compare_used: ResultCompareUsedProps;
  result_download_clicked: ResultDownloadClickedProps;
  result_archive_entry_opened: ResultArchiveEntryOpenedProps;
  result_stream_rung_selected: ResultStreamRungSelectedProps;
  transcript_cue_seeked: TranscriptCueSeekedProps;
  download_started: DownloadStartedProps;
  download_completed: DownloadCompletedProps;
  download_failed: DownloadFailedProps;
  tool_reset: ToolResetProps;
  options_changed: OptionsChangedProps;

  auth_prompt_shown: AuthPromptShownProps;
  auth_modal_opened: AuthModalOpenedProps;
  auth_modal_closed: AuthModalClosedProps;
  signup_started: AuthMethodProps;
  signup_completed: AuthMethodProps;
  signin_completed: AuthMethodProps;
  signout: EventProperties;
  auth_failed: AuthFailedProps;
  password_reset_requested: PasswordResetRequestedProps;

  pricing_viewed: PricingViewedProps;
  upgrade_cta_clicked: UpgradeCTAClickedProps;
  quota_warning_shown: QuotaWarningShownProps;
  quota_exceeded_shown: QuotaExceededShownProps;
  checkout_started: CheckoutStartedProps;
  checkout_completed: CheckoutCompletedProps;
  checkout_abandoned: CheckoutAbandonedProps;
  portal_opened: PortalOpenedProps;
  subscription_status_viewed: SubscriptionStatusViewedProps;
  retention_offer_viewed: RetentionOfferProps;
  retention_offer_accepted: RetentionOfferProps;
  billing_plan_change_requested: BillingPlanChangeRequestedProps;
  billing_plan_change_cancelled: BillingPlanChangeCancelledProps;
  billing_currency_changed: BillingCurrencyChangedProps;

  content_read_progress: ContentReadProgressProps;
  content_read_completed: ContentReadCompletedProps;
  cta_clicked: CTAClickedProps;
  feature_used: FeatureUsedProps;
  scroll_depth: ScrollDepthProps;
  section_dwell: SectionDwellProps;
  heatmap_click: HeatmapClickProps;
  ui_interaction: UiInteractionProps;
  retention_setting_changed: RetentionSettingChangedProps;
  data_deleted: DataDeletedProps;
  data_export_requested: DataExportRequestedProps;
  history_item_reopened: HistoryItemReopenedProps;
  activation_first_job_completed: ActivationFirstJobCompletedProps;
  return_visit: ReturnVisitProps;
  share_link_copied: ShareLinkCopiedProps;
  onboarding_step_viewed: OnboardingStepViewedProps;
  onboarding_step_completed: OnboardingStepCompletedProps;

  studio_project_created: StudioProjectCreatedProps;
  studio_project_opened: StudioProjectOpenedProps;
  studio_project_closed: StudioProjectClosedProps;
  studio_media_imported: StudioMediaImportedProps;
  studio_derive_used: StudioDeriveUsedProps;
  studio_captions_generated: StudioCaptionsGeneratedProps;
  studio_export_started: StudioExportStartedProps;
  studio_export_completed: StudioExportCompletedProps;
  studio_export_failed: StudioExportFailedProps;
  studio_publish_requested: StudioPublishRequestedProps;
  studio_export_format_locked: StudioExportFormatLockedProps;
  studio_caption_style_changed: StudioCaptionStyleChangedProps;
  studio_caption_look_applied: StudioCaptionLookAppliedProps;
  studio_caption_renderer_fallback: StudioCaptionRendererFallbackProps;
  studio_caption_word_edited: StudioCaptionWordEditedProps;
  studio_caption_look_saved: StudioCaptionLookSavedProps;
  studio_caption_look_limit_hit: StudioCaptionLookLimitHitProps;
  studio_transcript_cut: StudioTranscriptCutProps;
  studio_silences_removed: StudioSilencesRemovedProps;
  studio_recovery_offered: StudioRecoveryOfferedProps;
  studio_recovery_accepted: StudioRecoveryAcceptedProps;
  studio_save_conflict: StudioSaveConflictProps;
  studio_version_restored: StudioVersionRestoredProps;
  studio_image_clip_extended: StudioImageClipExtendedProps;
  studio_edit_summary: StudioEditSummaryProps;
  studio_perf_sample: StudioPerfSampleProps;

  vector_editor_opened: VectorEditorOpenedProps;
  vector_project_created: VectorProjectCreatedProps;
  vector_import_completed: VectorImportCompletedProps;
  vector_import_failed: VectorImportFailedProps;
  vector_tool_used: VectorToolUsedProps;
  vector_keyframe_added: VectorKeyframeAddedProps;
  vector_animator_used: VectorAnimatorUsedProps;
  vector_export_started: VectorExportStartedProps;
  vector_export_completed: VectorExportCompletedProps;
  vector_export_failed: VectorExportFailedProps;
  vector_export_gated: VectorExportGatedProps;
  vector_project_saved: VectorProjectSavedProps;

  photo_editor_opened: PhotoEditorOpenedProps;
  photo_project_created: PhotoProjectCreatedProps;
  photo_adjustment_changed: PhotoAdjustmentChangedProps;
  photo_mask_added: PhotoMaskAddedProps;
  photo_ai_mask_requested: PhotoAiRequestedProps;
  photo_ai_mask_completed: PhotoAiCompletedProps;
  photo_ai_mask_failed: PhotoAiFailedProps;
  photo_heal_requested: PhotoAiRequestedProps;
  photo_heal_completed: PhotoAiCompletedProps;
  photo_heal_failed: PhotoAiFailedProps;
  photo_preset_applied: PhotoPresetAppliedProps;
  photo_preset_saved: PhotoPresetSavedProps;
  photo_presets_migrated: PhotoPresetsMigratedProps;
  photo_psd_opened: PhotoPsdOpenedProps;
  photo_mode_changed: PhotoModeChangedProps;
  photo_content_layer_added: PhotoContentLayerAddedProps;
  photo_text_edited: PhotoTextEditedProps;
  photo_content_gated: PhotoContentGatedProps;
  photo_compare_used: PhotoCompareUsedProps;
  photo_project_saved: PhotoProjectSavedProps;
  photo_export_started: PhotoExportStartedProps;
  photo_export_completed: PhotoExportCompletedProps;
  photo_export_failed: PhotoExportFailedProps;
  photo_export_gated: PhotoExportGatedProps;

  assistant_opened: AssistantOpenedProps;
  assistant_message_sent: AssistantMessageSentProps;
  assistant_response_completed: AssistantResponseCompletedProps;
  assistant_response_failed: AssistantResponseFailedProps;
  assistant_edits_applied: AssistantEditsAppliedProps;
  assistant_edits_rejected: AssistantEditsRejectedProps;
  assistant_edits_undone: AssistantEditsUndoneProps;
  assistant_action_clicked: AssistantActionClickedProps;
  assistant_link_clicked: AssistantLinkClickedProps;
  assistant_feedback_given: AssistantFeedbackGivenProps;
  assistant_edit_kept: AssistantEditKeptProps;
  assistant_edits_staged_decision: AssistantEditsStagedDecisionProps;
  assistant_show_me_clicked: AssistantShowMeClickedProps;
  assistant_auto_apply_toggled: AssistantAutoApplyToggledProps;
  assistant_job_proposed: AssistantJobProposedProps;
  assistant_job_confirmed: AssistantJobConfirmedProps;
  assistant_build_started: AssistantBuildStartedProps;
  assistant_build_completed: AssistantBuildCompletedProps;
  assistant_limit_hit: AssistantLimitHitProps;

  summary_generated: SummaryGeneratedProps;

  voice_created: VoiceCreatedProps;
  voice_generated: VoiceGeneratedProps;

  contact_submitted: ContactSubmittedProps;

  app_waitlist_opened: AppWaitlistOpenedProps;
  app_waitlist_sent: AppWaitlistSentProps;

  reviews_marquee_viewed: ReviewsMarqueeViewedProps;
  reviews_marquee_paused: ReviewsMarqueePausedProps;

  promo_page_viewed: PromoPageViewedProps;
  promo_video_played: PromoVideoPlayedProps;
  promo_video_closed: PromoVideoClosedProps;
  promo_plan_selected: PromoPlanSelectedProps;

  review_prompt_shown: ReviewPromptShownProps;
  review_prompt_dismissed: ReviewPromptDismissedProps;
  review_star_selected: ReviewStarSelectedProps;
  review_submitted: ReviewSubmittedProps;
  review_abandoned: ReviewAbandonedProps;
  review_deleted: ReviewDeletedProps;
  review_help_clicked: ReviewHelpClickedProps;

  result_feedback_given: ResultFeedbackGivenProps;
  result_feedback_detailed: ResultFeedbackDetailedProps;
  general_feedback_opened: GeneralFeedbackOpenedProps;
  general_feedback_sent: GeneralFeedbackSentProps;

  recorder_started: RecorderStartedProps;
  recorder_completed: RecorderCompletedProps;

  connector_connected: ConnectorConnectedProps;
  connector_revoked: ConnectorRevokedProps;
  connector_call: ConnectorCallProps;
  connector_stopped: ConnectorStoppedProps;

  client_error: ClientErrorProps;
  web_vital: WebVitalProps;
}

/** Props type for a given event name. */
export type PropsFor<E extends EventName> = E extends keyof EventPropsMap
  ? EventPropsMap[E]
  : EventProperties;

/**
 * Per-event context overrides. Anything here belongs to the CONTEXT block on the
 * wire, not to properties — the server has typed columns for these, and putting
 * them in properties would bury them in jsonb where no index reaches them.
 */
export interface TrackOptions {
  tool_slug?: string | null;
  media_kind?: MediaKind;
  job_id?: string;
  feature?: string;
  /** Overrides the derived page_type. Rarely needed. */
  page_type?: PageType;
  /**
   * The page the event belongs to, when it is not the current location (MM145):
   * `page_leave` is tracked after the router has already moved to the next page.
   */
  pathname?: string;
}

/**
 * Return a lowercase file extension that is safe to send.
 *
 * NEVER returns the full file name. Filenames are personal data on a media site —
 * "Q3 layoffs draft.docx", "passport scan.jpg" — and there is no analytical
 * question that the extension does not answer just as well.
 *
 * Ported unchanged from the old `lib/analytics.ts` because the logic was correct:
 * strip to alphanumerics, cap the length to keep cardinality bounded, and fall
 * back to 'unknown' rather than to something guessable.
 */
export function safeFileExtension(fileName: string): string {
  if (!fileName) return 'unknown';
  const lastDot = fileName.lastIndexOf('.');
  if (lastDot === -1 || lastDot === fileName.length - 1) return 'unknown';
  const ext = fileName
    .slice(lastDot + 1)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (!ext) return 'unknown';
  return ext.slice(0, 12);
}

/** Bytes → MB, two decimals. Kept because several dashboards want the MB figure. */
export function sizeInMb(bytes: number): number {
  return Math.round((bytes / 1024 / 1024) * 100) / 100;
}

/**
 * Normalize whatever a tool calls its media kind onto the server vocabulary.
 *
 * `pdf → document` is the important one. The analytics schema's CHECK constraint
 * accepts `document`, not `pdf`, and a mismatch used to poison the ingest queue.
 * The server normalizes too — this is belt and braces at the source.
 */
export function normalizeMediaKind(kind: string | null | undefined): MediaKind | undefined {
  if (!kind) return undefined;
  switch (kind.toLowerCase().trim()) {
    case 'image':
    case 'img':
    case 'photo':
      return 'image';
    case 'video':
      return 'video';
    case 'audio':
    case 'sound':
      return 'audio';
    case 'pdf':
    case 'doc':
    case 'docx':
    case 'document':
      return 'document';
    default:
      return 'unknown';
  }
}

/**
 * Derive the route family from a pathname.
 *
 * Order matters: the most specific prefixes first, and `/` last because it would
 * otherwise match everything. `/embed` and `/dr` are absent deliberately — those
 * surfaces never load the SDK at all (see app/providers.tsx), so a page_type for
 * them would be dead code that implies otherwise.
 */
export function pageTypeFromPathname(pathname: string): PageType {
  if (!pathname) return 'other';
  // Locale-prefixed URLs (/es/tools/…, /ru/pricing) classify identically to
  // their unprefixed twins: page_type answers "which surface", and the locale
  // already rides on `pathname`/`url` in the same context block.
  const path = stripLocalePrefix(pathname.toLowerCase());
  if (path.startsWith('/tools')) return 'tool';
  if (path.startsWith('/pricing')) return 'pricing';
  if (path.startsWith('/blog')) return 'blog';
  if (path.startsWith('/tutorials') || path.startsWith('/tutorial')) return 'tutorial';
  if (path.startsWith('/how-it-works')) return 'how_it_works';
  if (path.startsWith('/about')) return 'about';
  if (path.startsWith('/account')) return 'account';
  if (path === '/sign-up' || path.startsWith('/sign-up/')) return 'promo';
  if (
    path.startsWith('/privacy-policy') ||
    path.startsWith('/terms') ||
    path.startsWith('/cookie') ||
    path.startsWith('/dmca') ||
    path.startsWith('/legal')
  ) {
    return 'legal';
  }
  if (path === '/' || path === '') return 'home';
  return 'other';
}
