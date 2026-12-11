# Web UI (media-manipulator-ui)

**Saved caption look** (MM122): a caption style the user saved on their account (Premium 10, Pro unlimited), listed under the catalog looks in the caption editor ("My looks", `caption-saved-looks.tsx`, `lib/studio/captions/captionLooksApi.ts` over `/api/studio/caption-looks`). Applying one replaces the whole style and sets no `lookId`; analytics names it `saved`, never its id or name. Hidden in the CreaTV embed (`capabilities.captionLooks`).

**Per-word caption editor** (MM122): the selected cue's words on the caption lane (`CaptionWordStrip`): drag a boundary to retime (clamped to the neighbours, snapped to one frame, one undo per drag), click a word to toggle `emphasis`; "Re-time from audio" restores `origStartSeconds`/`origEndSeconds`. Premium+ (`limits.captionWordEdit`); otherwise read-only and a drag opens the upgrade interstitial (`caption_word_edit`).

The customer-facing Next.js app for media-manipulator.com: media tool pages, the Darkroom editor, marketing/SEO pages. This glossary is the ubiquitous language for this context — use these terms in code comments, docs, tickets, and UI copy.

## Language

### Allowances

**Everyday allowance / AI allowance** (MM90):
Two separate daily counters the API keeps per subject: `ops` (everyday jobs: conversions and the other standard tools, plus AI background removal, Clean Voice and background-noise removal) and `ai_ops` (AI jobs: every tool that runs a model, including transcription, caption translation, upscale, face blur, text redaction, object removal, vocal isolation/removal, frame interpolation, restoration, document scan, summaries, voices). They add up and never draw on each other: Premium's 300 everyday + 100 AI jobs are 400 a day. The nav shows both meters (`components/account/quota-meter.tsx`, `metric="ops" | "ai_ops"`); quota headers are kept per allowance by `X-MM-Quota-Metric` (`lib/auth/observedQuota.ts`); the tool chip picks its allowance from the task plus the page's preset AI operation (`quotaMetricForTask`).
_Avoid_: copy that calls AI jobs part of, or a subset of, the everyday total ("5 operations, 1 of them AI"); "ordinary operation" for an AI job.

### Naming: the editor

**Darkroom**:
The user-facing product name for the browser-based multi-track video editor — the platform's flagship tool. All *publicly visible* references (UI copy, page titles, SEO, tutorials, admin UI labels) say "Darkroom". This matches CreaTV, which embeds the same editor under the same name.
_Avoid_: "Content Studio" in anything a user can see.

**Content Studio**:
The internal/engineering name for the same editor. All code identifiers keep it: route segments (`/tools/content-studio`, `/embed/content-studio`), directories (`components/content-studio`, `lib/studio`), backend API paths (`/api/studio/*`), DB tables (`studio_*`), and analytics identifiers (`feature: 'studio'`). The Darkroom rename is **cosmetic-only by decision** — renaming identifiers would churn the codebase and break the deployed CreaTV embed contract.
_Avoid_: renaming code identifiers, API paths, or analytics event vocabulary to "darkroom".

**Output table** (MM118, ADR-0019):
The API's one table of Darkroom exports (`internal/services/studio_outputs.go`): containers (`mp4`, `mov`, `mkv`, audio-only `mp3`, `wav`), the video and audio codecs each carries, extension, warnings, audio bitrates, the output presets (`mp4_h264`, `mp4_hevc`, `mov_h264`, `mov_hevc`, `mkv_hevc_aac`, `audio_mp3`, `audio_wav`) and the default plan per token. The UI reads it from `GET /api/studio/export-options` (`lib/studio/useExportOptions.ts`) and keeps a byte-identical committed copy, `lib/studio/studioOutputs.json` (identity test in `studioOutputs.test.ts`); `lib/studio/studioOutputs.ts` derives presets, locks, Advanced pickers, warnings and the **derived label** (`h264`/`hevc`/`mp3`/`wav`, else `<container>_<video>_<audio>`) from it. The request field `outputPreset` is the output preset; `preset` stays the quality preset. The CreaTV body (`exportDepth` off) never carries the output fields.
_Avoid_: hard-coding a container/codec combination in the dialog, Medi copy or analytics.
MM119 added WebM (VP9 + Opus/Vorbis), `.opus` audio-only, the presets `webm_vp9_opus`, `mkv_hevc_opus`, `audio_opus`, and `subtitleCodec` per container (which containers can carry an embedded captions track).
MM120 added the **Pro formats** (AV1, ProRes 422 MOV, FLAC, 24-bit PCM; presets `mp4_av1`, `webm_av1_opus`, `mov_prores`, `audio_flac`, `audio_wav24`), listed for Premium with a **Pro** badge (a click opens the interstitial routed to Pro). A video codec's `audioCodecs` narrows the audio picker (ProRes = PCM; `audioCodecsFor`). **Size estimate**: `outputEstimateBytes` from the table's `estimateKbps` (ProRes ~147 Mb/s at 1080p30, scaled by pixels x fps), shown under the picker with a warning above 4 GB; the API refuses one over the plan's per-file cap with 413 `too_large`.

**Embedded captions** (MM119):
The export dialog's fourth captions mode (`captionsMode: "embedded"`, Premium+, token `subs_embedded`): the cues ride inside the file as a plain-text track viewers turn on and off. Offered only when the chosen container has a `subtitleCodec`, and shown locked with a plan badge when the plan lacks `subs_embedded`; the dialog says embedded tracks are plain text and that styling and animation only survive **burn-in**. A stale `embedded` choice falls back to `sidecar` (`fitCaptionsMode`).

**Word timings** (MM121):
A cue's optional `words` array (`{text, startSeconds, endSeconds, emphasis?}`), one entry per **caption unit** of its text (`lib/studio/captions/units.ts`: whitespace-separated words; Han and kana per character). Generated captions carry them (Whisper word timestamps). Editing a cue re-spreads them (`lib/studio/captions/respread.ts`: unchanged words keep their times by position, inserted ones share the gap by character count); a cue without them animates on an even spread.

**Caption look** (MM121):
A named, complete caption style (`lib/studio/captions/captionLooks.ts`, from the API's `captionsCatalog.json`): `bold_pop`, `karaoke_classic`, `clean_highlight`, `minimal`, `neon`, `podcast`. Picking one sets every field and `lookId`; a later tweak keeps `lookId` and the editor shows "modified". Guests get bold_pop, clean_highlight and minimal (others show a sign-up lock); every signed-in plan gets all looks and animations (`none`, `karaoke_fill`, `highlight`, `pop`).
The **caption preview** is JASSUB (libass in WASM, staged in `public/jassub/<v>/`, imported by URL only when captions show) drawing the `.ass` from `lib/studio/captions/ass.ts`, the TS twin of the API's `BuildASS`; both reproduce `lib/studio/captions/goldens/` byte for byte. Fonts: `public/fonts/studio/captions/` (woff2 of the API's TTFs).
_Avoid_: styling captions with CSS in the preview (the export would differ); importing `jassub` from app code.

**Queued** (MM119):
An export the API accepted and charged that waits for a server CPU encode slot (VP9). The MM backend's `parseJob` reads the job's `currentStage: "queued"` into `queued: true`; the dialog and the Exports panel show Queued (no progress bar) until rendering starts. The CreaTV `cs:export-history` keeps its closed status list, so a queued row is reported as `running`.

**format_not_in_plan** (MM118):
The API's 403 for an export or render-again whose output the caller's plan lacks: `{error, message, limitKey: "studio_format", required: free|premium|pro, option, upgradePath}`. `authedFetch` publishes it like the other plan-limit refusals and the UpgradeInterstitial routes it through `studioFormatOffer` (`lib/billing/plans.ts`): sign-up for a guest, Premium for a Premium format, Pro only when `required === "pro"`. Locked options in the dialog stay visible with a plan badge; clicking one records `studio_export_format_locked` and opens the same dialog every time (`fromClick`).

**Darkroom Instrument**:
The site-wide visual design system (`components/darkroom/*` — panels, segmented controls, stat tiles). Named for its darkroom-style theme; it is **not** the Darkroom editor product. When ambiguity is possible, say "Darkroom Instrument (design system)" vs "Darkroom (editor)".

### Naming: the Motion editor

**Motion**:
The user-facing name for the SVG + SVG-animation editor (`/motion/[projectId]`, chromeless like `/dr`; public landing page `/tools/motion`, MM48). All *publicly visible* references say "Motion", and the one copy constant is `MOTION_BRAND` in `lib/vector/brand.ts` (no other "Motion" string literal in editor code; `lib/vector/brand.test.ts` enforces it). Shown as "Motion (beta)" until the first full release.
_Avoid_: "vector" in anything a user can see; the `motion` npm package (we do not depend on it).

**vector**:
The code identifier for the same editor, everywhere: directories `components/vector/`, `lib/vector/`, API `/api/vector/*`, tables `vector_*`, analytics `vector_*` and `feature: 'vector'`, env `VECTOR_*`. Cosmetic-only brand, exactly like Darkroom/`studio` (design `docs/design/MOTION_SVG_ANIMATOR.md` §1, ADR-0012).

### Naming: the Aperture photo editor

**Aperture**:
The user-facing name for the photo editor (`/photo/[projectId]`, chromeless like `/dr` and `/motion`; public landing page `/tools/aperture` arrives with MM100). Code identifier `photo` everywhere (`lib/photo`, `components/photo`, `/api/photo/*`, `photo_*`); the one copy constant is `PHOTO_BRAND` in `lib/photo/brand.ts`, interpolated into i18n as `{{brand}}` (`lib/photo/brand.test.ts` enforces it). Shown with a "Beta" chip. _Avoid_: "Photoshop", "image editor" (Darkroom edits video; the old image tools are one-shot forms).

**PhotoDoc**:
The Aperture document, v1 (Zod in `lib/photo/photoTypes.ts`, Go mirror `internal/photo` in the API): source size, heals, geometry, an ordered stack of adjustment layers (each with blend, opacity and an optional mask) and output hints. **Additive-only**: unknown `version` refused, unknown keys kept. `canonicalPhotoDoc` is the canonical JSON (compact, code-point-sorted keys, defaults filled, nullable fields `null`, optional fields absent); the shared fixtures in `lib/photo/fixtures/docs/` are byte-identical with the API's `internal/photo/testdata/docs/`. The editor schema clamps out-of-range numbers exactly like the Go sanitizer. From MM97 on the UI is the source of the fixtures, images and goldens; the API copies them.

**Reference math**:
`lib/photo/colorMath.ts`, the normative statement of every Aperture adjustment (Darkroom's `eqAdjust`, `colorBalanceMidtones`, `vibranceAdjust` are imported, never copied). The GLSL, the server NumPy render and the phone SkSL mirror it stage for stage with the same constant names.

**Preview renderer**:
`lib/photo/gl/photoRenderer.ts`: the WebGL2 live preview (one pass per layer, one program per layer type from `shaders/adjustSource.ts`, float working texture when `EXT_color_buffer_float` exists). Without WebGL2 the editor renders `renderDocCPU` on a 1 MP downscale and shows a "Reduced preview" chip. Pure packing (`gl/uniforms.ts`) is unit-tested; the GPU is checked by the workstation-only `e2e/photo-parity.spec.ts`.

**Golden**:
A reference output PNG `lib/photo/fixtures/goldens/<doc>.<image>.png` made by `npm run photo:goldens` from `renderDocCPU` over the three fixture images. A test fails if a committed golden differs from a fresh render, so a formula change must regenerate them deliberately; the server's `photo_render.py --selftest` and the GPU parity spec compare against the same bytes.

**Grey except this**:
The HSL panel action that sets saturation to -100 on every hue range except the chosen one (`greyExcept` in `lib/photo/layerOps.ts`): "everything grey except red".

**Mask**:
A layer's selection (`layer.mask`): folded components (gradient, radial, brush, luminosity, colour range, subject; add / subtract / intersect left to right), then feather (Gaussian, sigma = feather/100 x 0.05 x long side), invert, opacity. Stored in **source space** from `PhotoDoc` version 2 (MM143): parametric coordinates and brush/subject rasters are normalised to the original image, and every renderer evaluates them at the geometry source point of each output pixel (`geometrySourcePoint`), so a mask stays on the picture through rotate, straighten, flip, perspective and crop; feather sigma uses the source long side. Version 1 documents (masks in the geometry-corrected frame) still render as before and are converted once when the editor opens them (`geometryOps.upgradePhotoDoc`). Computed once per distinct mask; a layer may carry the mask inline or reference a named one in `doc.masks` with `{ref}`. The math is in `lib/photo/colorMath.ts` (`renderMaskCPU`); the WebGL passes are `gl/shaders/maskGeoSource.ts`, cached by `gl/maskPlan.ts` keys.

**Geometry space**:
The image after `doc.geometry` (rotate -> flip -> perspective -> crop, canvas grown to the rotated box): the displayed frame. Tools draw and hit-test in it and store in source space (`maskOps.toolFrame`, `componentToSource` / `componentToDisplay`, heal strokes through `geometrySourcePoint`); a geometry change never touches masks (MM143). Before version 2, mask coordinates and brush PNGs were normalised to this frame and a crop re-mapped them.

**Heal base**:
The latest `doc.heals[].baseRef` (`bases/<hash>.png` on the server, `local:<id>` for a guest). Renderers start from it instead of the original; the editor swaps the preview source when the doc's current base changes, so undoing a heal reverts the pixels.

**Preset** (MM99):
A named set of adjustment layers (`lib/photo/presets/`): the 18 built-ins in `builtin/*.json` plus Auto (computed from the histogram, written as explicit params), and the user's own saved in this browser (IndexedDB `photo-presets`, columns `name, category, layers, createdAt`, JSON export/import; MM103 moves them to the account). Applying a preset APPENDS its layers, ids `preset-<id>-<n>`, all carrying `layer.group = "Preset: <name>"`, which the layers panel shows under one collapsible header. _Avoid_: "filter" (that is the Photo filter layer).

**Batch apply** (MM99):
"Apply to more photos" in the export dialog (`components/photo/batch-apply.tsx`, `lib/photo/batch.ts`): one project per file, ONE `POST /api/photo/batch`, a job per project tracked to completion, results zipped client-side. Capped by `capabilities.photoBatch`.

**Snapshot** (MM99):
A named, session-only bookmark of the document in the History panel (`useSnapshotStore`); going to one is itself an undoable step. Not part of the saved document.

**Browser-local project**:
Anonymous visitors get exactly one Aperture project, stored in the browser (original Blob + doc in IndexedDB, doc mirrored to `localStorage`); a second photo asks to replace it; export uses the stateless `POST /api/photo/export`; after sign-in the project is offered for upload as a server project.

### Aperture tool pages (MM100)

**Aperture landing** (`/tools/aperture`):
The static localized route `app/(localized)/[lang]/tools/aperture/page.tsx` (excluded from `[slug]` by `STATIC_ROUTE_SLUGS`, in `REVIEW_INDEXED_TOOL_SLUGS` and `CORE_ROUTES`, no `REVIEW_TOOL_AD_SLOTS` entry so it carries no ad). The H1 is `PHOTO_BRAND` plus a descriptor; the four-step guide and the plan table are server-rendered (`components/photo/landing/aperture-landing.tsx`, table from `lib/photo/planTable.ts` over the served `photo*` tier fields, hidden when the API predates them); the one client island is the launcher (drop zone + five most recent projects: `GET /api/photo/projects` signed in, the one browser-local project signed out).

**Aperture adjustment page**:
One of the 24 data-driven `[slug]` pages in `content/photo/` (`pages-a..d.ts`, English prose by Fable 5.1, wiring in `content/photo/index.ts`: `embed.preset = { kind: 'photo', panel, preset? }`). They are `PHOTO_PENDING_SLUGS` in `content/reviewAllowlist.ts`: in `REVIEW_CATALOG_SLUGS` (listed, linked, held to the MM84 copy bar by `scripts/check-photo-bodies.ts` and `content/toolCopy.test.ts`) but `noindex` until Mitch moves approved slugs into `REVIEW_INDEXED_TOOL_SLUGS`. Each shows the same drop zone with its panel (and look) in front. Non-English locales render the English body (`noindex`) until MM102-`<prefix>`.
_Avoid_: "SEO pages", "tool pages for the editor" (the editor is `/photo/*`).

**Medi knowledge export** (`npm run export:medi`, MM105):
`lib/assistant/knowledgeExport.ts` builds Medi's corpus from the registries (`PRIMARY_TOOL_PAGES`, `ROUTE_SEO_MAP`, the page copy shards, `effectRegistry.ts`, `STUDIO_V3_RANGES`, `animators.ts`, `LAYER_PARAMS`, built-in looks, shortcuts, the 18 locales' names) and `scripts/export-medi.ts` writes it into `../media_manipulator_api/internal/assistant/knowledge/`, deleting stale files. Never hand-edit the output; run the export after a tool page, editor parameter or locale change and commit it in the API repo. Plan numbers are never exported (sentences stating a price or per-plan limit become a pointer to the live block); `knowledgeExport.test.ts` checks shape, registry coverage, numbers, size and freshness against the sibling API checkout.
_Avoid_: "Medi's prompt" for the corpus (the API assembles the prompt per request).

**Tool options** (`lib/assistant/toolOptions/`, MM116a):
The option schema of every tool page, derived from the page's `embed` config by `optionsSpecFor` (Zod v4, one schema per tool family: image, video, audio, PDF, compressor, trimmer, crop/resize/rotate, extract-*, waveform, captions, summarize, transcribe, transcode; editors and multi-step flows are an explicit `none` with a reason). Used three ways from one place: `export:medi` writes `tools/<slug>.options.json` (and a `## Routing` section from `content/medi/tools/<slug>.md`), `codec.ts` validates the `?o=<base64url JSON>` deep link (strict: unknown field or out-of-range value refuses the whole link; 2 KB / 1.5 KB caps), and `prefill.ts` maps the friendly option names onto each form's real state (`mergeDefaults` over the form's own `defaultValues`, or the focused panel's initial `useState`). The embedded panel reads the link once (`useDeepLinkOptions`), passes it to the form presets and to `DeepLinkContext` for the focused panels that have no presets prop. `toolOptions.test.ts` proves every primary tool has options or an explicit `none`, every sidecar exists, and that both ends of every range pass the form's own Zod resolver. Ranges that a panel shares with the schema (the compressor's CRF 18-40 and level to CRF table, the extract-audio formats) live in `fields.ts` and the panel imports them, so there is one source of truth. A new tool family or a new panel field needs a line in `schemas.ts` and `prefill.ts`.
_Avoid_: adding a field to a form without the schema (Medi cannot set it) or to the schema without the panel reading it (the test only proves the form accepts the value, not that the panel reads it).

**Guide file attach** (`uploadAssistantFile` in `lib/assistant/api.ts`, `guide-sheet.tsx`, MM116a):
The paperclip in the guide composer uploads one image, video, audio or PDF file to `POST /assistant/files` and sends its id as `fileRef` with the next message; New chat forgets it. The API reads its metadata (`inspect_file`) and recommends a tool; the file is never converted here.

**Job confirmation card** (`components/assistant/job-card.tsx`, `lib/assistant/jobs/`, `lib/assistant/toolOptions/requests.ts`, MM116b):
Medi never starts a job. A `confirm_job` action (`schemas/assistant.ts` `ConfirmJobParamsSchema`: `tool`, `toolName`, `family`, `options`, server-computed `quota` and `queueEstimate`) renders as a card in the guide, lazily (`React.lazy` + tool shards). Labels, units and values come from the tool's option schema (`settingRows`, `x-uiLabel`, `unit`) and `assistant.jobCard.*` (fields, units and word values are translated in all 18 shards; a test walks the whole registry), never from model text. **Start** (only with a dropped `File` still held by the sheet, a buildable request and allowance left) calls the tool's own hook (`useConvertFile` / `useSpecializedMediaTool` / `useTranscribeFile`) with the request from `planJob`, polls with `useGetJobStatus` and opens the shared `ResultPanel` in a dialog. The request builders (`requests.ts`) are the same functions the compressor, transform, trimmer, extract-audio and remove-audio panels call, so card and page cannot disagree. Runnable families: `video:compress|resize|rotate|crop|trim|extract-audio|extract-video-only` and `transcribe`; every other family (image/audio/video converter forms, AI tools, summaries, captions, frames, waveform, stitch, HLS/DASH, PDF) falls back to **Open <tool> with these settings** (`?o=` link) because their request is built inside a react-hook-form. Events: `assistant_job_proposed` (once per card), `assistant_job_confirmed` (`mode` run | open); `attach_file` is a guide `assistant_action_clicked` kind.

**Medi trust UI** (`lib/assistant/copilot/{useCopilot,reveal,revealBridges,diff,lines}.ts`, `components/assistant/copilot-panel.tsx`, MM114):
Every `apply_edits` call carries a `reason` (4-140 chars; optional per op, `named('reason')` in the three Zod vocabularies in `lib/assistant/ops/`), shown under the change card's summary and per op in "what I changed". The ⓘ menu holds "Apply Medi's edits automatically" (`mm-medi-auto-apply-v1`, localStorage in try/catch, default on). Off: an adapter with `preview(ops)` (a per-op dry run against the live document; nothing is written) makes `useCopilot` stage the batch as a `StagedEdit` diff card with before → after values; Apply calls the normal `apply` (one undo entry), Discard answers `editResult {applied:false, errors:["user discarded"]}`. "Show me" is an optional adapter pair `canReveal(op)` / `reveal(op)`; each editor registers a `RevealBridge` (Aperture: `components/photo/editor.tsx`; Darkroom: `studio-copilot.tsx` plus `Section reveal=` in the clip inspector; Motion: `components/vector/timeline.tsx`) that selects, opens the panel and flashes the element marked `data-reveal="<surface>:<key>"`. A new op needs a line in the adapter's `describe*Op`, a `*RevealTarget` case (or none: no button), and a dry-run-able engine.

**Medi feedback and kept edits** (`components/assistant/message-feedback.tsx`, `lib/assistant/copilot/kept.ts`, MM113):
One thumbs control (TanStack `useMutation` over `sendAssistantFeedback`) shared by the guide and every copilot, signed-in only. `assistant_edit_kept {surface, outcome: exported | saved | session_end}` is the quiet counterpart of `assistant_edits_undone`: `useCopilot` records each applied edit in a module-level ledger and drops it on undo; the editors flush it at their export-success and project-save points, at unmount (`useKeptSessionEnd`) and on `pagehide`, once per edit. The copilot panel's ⓘ menu shows the API's `promptVersion` (from capabilities) for support to quote.

**Medi guide** (`components/assistant/medi-guide.tsx` + `guide-sheet.tsx`, MM107):
The site-wide assistant sheet on public localized pages, opened by a fixed button in the inline-end corner. It renders nothing until the browser is idle after the first interaction and `GET /api/assistant/capabilities` says the guide is on; hidden on `/dr`, `/embed`, translator routes, the editors and Darkroom (`lib/assistant/guideRoutes.ts`). Its strings are the lazy `interface/assistant.json` shard (`withAssistantShard`). The transport (`lib/assistant/stream.ts`), conversation hook (`useAssistantStream`), renderer (`components/assistant/markdown.tsx`, site links only, locale-prefixed) and analytics helpers (`lib/assistant/analytics.ts`) are shared with the editor copilots (MM108+). "Medi" is spelled only in `lib/assistant/brand.ts`.
_Avoid_: "chatbot", "Winny" (the WinApps assistant Medi was modelled on).

**Medi copilot** (`components/assistant/copilot-panel.tsx` + `lib/assistant/copilot/`, MM108):
The editing assistant inside an editor (Aperture MM108, Darkroom MM109, Motion MM110). Motion sends a frame only on the verify loop (`frameOnMessage: false`); its frame is the document rasterised at the playhead through the MM47 raster renderer (`lib/assistant/vectorFrame.ts`). Editor-agnostic: `useCopilot` runs the loop (send with the document digest and, when allowed, a preview frame → apply the `edits` event → answer `done {awaiting}` with an `editResult` carrying `frameAfter`, not charged), and each editor supplies a **copilot adapter** (`CopilotAdapter`: digest, frame, apply as ONE undo entry all or nothing, a guarded undo token, suggested-action handlers). Shown only when capabilities list the editor's surface in `copilot.surfaces`. Frames are memory-only; "Let Medi see the preview" and the one-time disclosure live in localStorage.
_Avoid_: "chat panel", "AI mode".

**Op / op vocabulary** (`lib/assistant/ops/<surface>.ts`, MM108):
The closed list of edits Medi may make in one editor, as a Zod v4 schema (`zod/v4`). It is the only way a model changes a document: an `apply_edits` call carries ops, the API validates them against the exported JSON Schema (`lib/assistant/ops/schema/<surface>.json`, byte-copied to the API by `npm run export:ops`) and the client validates again and applies them through the editor's own pure ops (`lib/assistant/ops/applyPhoto.ts`). Layer params are a strict copy of the document schema (unknown keys and out-of-range values are refused, not clamped). Add ops or optional fields freely; never remove or rename one without a schema version bump. Aperture: `add_layer`, `update_layer`, `remove_layer`, `move_layer`, `grey_except`, `set_mask`, `apply_preset`, `auto_tone`, `set_geometry`.
Darkroom (MM109, `lib/assistant/ops/studio.ts` + `applyStudio.ts`): `split`, `trim`, `move_clip`, `delete_clip`, `set_transition`, `grade`, `apply_look`, `set_transform`, `set_keyframes`, `add_title`, `set_speed`, `freeze_frame`, `audio_preset`, `set_ducking`, `set_volume`, `add_marker`, `set_caption_style`, `set_canvas`; clips by id, tracks by digest label (V1, A2…), times in timeline seconds, keyframe `t` clip-local. They land through the store's public `applyAssistantOps(summary, ops)`: one history entry labelled `Medi|<summary>` (shown in the undo tooltip), locked tracks refuse the whole batch, never `loadProject`/`restoreDraft`. The pure helpers both paths share live in `lib/studio/timelineOps.ts`.
Motion (MM110, `applyVector.ts`): `add_layer`, `add_text`, `import_svg` (through the sanitising SVG importer only), `update_layer`, `delete_layer`, `animate` (explicit keyframes, never folded at the playhead), `apply_animator`, `template`, `set_duration` (runs first in a call), `set_canvas`, `set_loop`. Patterns in the schemas stay RE2-compatible (no look-around) because the API compiles them with Go's regexp.
_Avoid_: "patch", "command" (a JSON patch would let the model write anything).

**Motion template** (`lib/vector/templates.ts`, MM110):
A ready-made animation as a pure `(doc, opts) → doc` function: lower third, logo reveal, title pop, bullet reveal, counter, badge bounce. Built only from existing layer types, `TRACK_PROPERTY_PATTERN` tracks and the MM45 animators; lengthens the composition when it needs more time; positions are fractions of the viewBox. The editor's **Templates** menu (every user, one undo step labelled `Template|<kind>`) and Medi's `template` op run the same functions. `lib/vector/fixtures/templates/*.json` are goldens the API's Go sanitizer must keep byte-identical (`internal/vector` `TestTemplateGoldens`).
_Avoid_: "preset" (Aperture's word for a look), "Lottie template".

**Photo hand-off** (`lib/photo/handoff.ts`):
How a tool page's drop zone passes the chosen photo to the unlocalized editor route: the bytes wait in IndexedDB `mm-photo-handoff` (one record, 10 minutes), the browser goes to `/photo/new?handoff=1&panel=<id>&preset=<id>`, and `components/photo/editor.tsx` takes it once, opens the photo and then opens the panel and applies the built-in look. When storage is unavailable the page falls back to the bare `/photo/new` link.

**Fine-tune in Aperture** (`content/photo/handoffs.ts`):
One English sentence plus one `related` link added to the eleven one-shot image tool pages by `withPhotoHandoff`, applied to the English rendering only (in `localizeTool`), so locale coverage still measures the canonical body.

### Motion domain

**VectorDoc**:
The Motion document, v1 (Zod in `lib/vector/vectorTypes.ts`, Go mirror `internal/vector/doc.go`): canvas, preview fps, duration, a layer tree, `defs` (gradients, masks, clip paths, filters, symbols) and animation tracks. **Additive-only**: new fields optional, never renamed, unknown `version` rejected, unknown keys kept. The shared fixture docs in `lib/vector/fixtures/` are the cross-side contract (`fixtures/README.md`).

**Layer**:
One node of the VectorDoc tree: `group` (has children) or a shape (`path`, `rect`, `ellipse`, `line`, `polyline`, `polygon`, `text`, `image`, `use`), or a raw layer. Every layer has a document-unique id matching `[A-Za-z_][\w-]*`.

**Raw layer**:
A `raw` layer holds imported SVG markup the model does not cover (patterns, filters beyond one blur, `foreignObject`, SMIL, multi-line text, un-inlinable styles…). It round-trips byte-stable and is not editable; scripts, event handlers and external references are stripped before it is stored.

**Track**:
One animated property of one layer (`{layerId, property, keyframes, extras}`), with preset, cubic-bezier or hold easing per keyframe. The shape is fixed in v1; tracks are created from MM44 on. The segment from one keyframe to the next uses the LEFT keyframe's easing; a **hold** keeps the value until the next keyframe, then jumps. `sampleTrack` (`lib/vector/sampleTrack.ts`) is the one definition of a track's value at time t: the preview renders from it and the CSS exporter is tested against it.

**Playhead edit / autokey** (MM44):
The canvas and inspector show and edit the document at the playhead. Changing an animated property there writes a keyframe at the playhead instead of changing the static layer. With **autokey** on (off by default), changing an un-animated property also starts a track. `mutateAt` / `foldAt` in `lib/vector/vectorStore.ts` (logic in `lib/vector/timeEdit.ts`). Scrubbing, play and the play range are view state and never undo steps.

**Animator** (MM45):
A one-click action in the animator panel (`components/vector/animator-panel.tsx`, pure ops in `lib/vector/animators.ts`) that creates the tracks for one effect on the selected layer, from the playhead to the end: **Draw on** (`stroke-dasharray` = outline length, `strokeDashoffset` L → 0), **Motion path** (`motionPath` 0 → 1 along a guide path, centre on the path), **Morph** (`d` keys normalised to one command sequence), **Gradient** (`gradientStop[i].color` per stop), **Mask/Clip** (a track on the mask or clip content layer itself) and **Blur** (`filter.blur` stdDeviation). Each is one undo step. `advanced.ts` defines what every advanced track targets.

**Morph normalisation** (MM45):
Rewriting the `d` keys of one morph track so all have the same command sequence (absolute cubics, same count per subpath, start point and winding aligned; `lib/vector/morph.ts`, in-house, no flubber). Morph keys are stored normalised, so exporters never recompute them; two keys whose sequences differ hold instead of morphing.

**Export runtime** (MM45):
How an animated SVG export plays: **CSS** (one `<style>`, no script) or **anime** (the tree-shaken MIT anime.js runtime + a small player in one inline `<script>`, licence notice first). `chooseRuntime` (`lib/vector/export/chooseRuntime.ts`) picks CSS only when every feature is CSS in Chromium, Firefox and Safari; `reasons` say why not (morph, stop position, blur, motion-path rotation edge case). Both count as the one server format `svg_animated`. Scripts do not run inside `<img>`.

**Lottie unsupported list** (MM46):
The single list of what Lottie cannot carry in either direction (`lib/vector/export/lottieSupport.ts`, `LOTTIE_EXPORT_UNSUPPORTED` + `LOTTIE_IMPORT_UNSUPPORTED`). The Lottie writer and reader never drop anything silently: each gap becomes a warning `{layerId, feature, reason}` with a feature code from this list, and the export dialog / import dialog show it (`vector.lottie.unsupported.<feature>`). Target: Lottie spec 1.0.1, LottieFiles "Basic" feature set.

**Code export** (MM46):
A counted export of the animation as source code: React component (`.tsx`, server format `react_tsx`), JS or TS module (`js_ts`), Flutter widget (`.dart`, `flutter`). Pure functions with byte-golden fixtures; strings from the document reach the source only through the language's string-literal escaper (`jsString`, `dartString`). The Flutter export is **native** (`flutter_svg` + `AnimationController`, when `canExportNativeFlutter`: transform / opacity / colour / stroke width only) or a **WebView player** (`webview_flutter`, every other document; opaque background).

**Format gate** (MM49):
The advisory, ladder-aware lock on a Motion export format (`lib/vector/gating.ts`). `resolveFormatGate(tier, format, tiers)` reads the served `/api/tiers` table: allowed, or locked with the lowest plan that has the format and one CTA (`signup` / `premium` / `pro` / `none`); `resolveLimitCta` routes a server 403/422/429 the same way. Never numbers in code; Pro and operator never see an upsell; the server's `CheckExport` stays the authority.
_Avoid_: "paywall" (nothing is enforced client-side).

**Stored-consent analytics** (MM49):
How the chromeless Motion editor sends `vector_*` events (`lib/vector/analytics.ts`): only when the visitor's stored analytics decision (`mm-consent-v2`) is `granted`. No banner, no region default, no pre-consent buffer, no consent record written, nothing on translator deployments; `X-MM-Visitor-ID` goes on the export count only with consent.

**Raster export / frame-baked SVG** (MM47):
A counted export rendered frame by frame in the browser: GIF (`gif`), PNG sequence zip (`png_sequence`), MP4 (`mp4`), WebM (`webm`). Each frame is a **frame-baked SVG**, `serializeSvg(sampleDoc(doc, t))` with every animated property resolved to a constant at `t = i / fps` (never the wall clock), drawn through a Blob-URL `<img>` onto one reused canvas (`lib/vector/raster/frames.ts`). The document is re-validated and the exact SVG text re-checked before any `<img>`, so external references never load and the canvas is never tainted. GIF uses the in-house encoder (`gifEncoder.ts`, one global palette, Worker); video uses WebCodecs + `mediabunny` (MPL-2.0, unmodified, lazy-loaded). Options are pre-clamped to the caller's tier caps (`clampRasterOptions`); the **capability probe** (`probeRaster`) asks `VideoEncoder.isConfigSupported` per codec.
_Avoid_: "render" alone (Darkroom renders on the server), "screen recording".

**Account project / browser-only project** (MM44):
A Motion project is either browser-only (a `local-…` id; it lives only in the IndexedDB draft, the only kind anonymous users have) or an account project (a server UUID in `vector_projects`, saved with `If-Match` revisions, 409 on a conflict). "Save to account" turns the first into the second and replaces the URL. The draft is kept until a save succeeds.

**Motion plan table** (MM48):
The format-and-allowance table on `/tools/motion`, a pure model over the public `GET /api/tiers` body (`lib/vector/planTable.ts`, rendered server-side by `components/vector/landing/motion-landing.tsx`). Columns are the public tiers the API returns (Pro only when it serves a `pro` row, with the "Best for Motion" chip); a format is ticked when the tier's `vectorFormats` lists it, and a format no tier lists is "coming soon" (the export dialog's "not available on any plan yet"). No numbers or locks are literals, so MM49's Pro formats appear with no UI change.
_Avoid_: hard-coding a Motion allowance anywhere outside `/api/tiers`.

### Editor domain

**Billing currency** (MM69):
USD or EUR, with the same numerals in both (Premium 8 / 80, Pro 15 / 150). `lib/billing/currency.ts` holds the page-wide value and its precedence, **lock > setting > cookie > geo**: a subscription's Stripe currency (`/api/billing/status` `currency` when `currencyLocked`), then the account setting (`/api/account/settings` `currency`), then the `mm-currency` cookie (with a localStorage mirror), then the browser's own `/api/tiers` `defaultCurrency`. `useCurrency()` reads it, and `CurrencyToggle` changes it. Every price string goes through `formatPrice` in `lib/billing/price.ts`, and Checkout is opened in the same currency. Until an `/api/tiers` answer carries `prices.eur` (for example from a pre-MM69 API), the page stays on USD and hides the toggle.
_Avoid_: converting amounts, or adding USD and EUR together.

**EDL** (Edit Decision List):
The persisted document describing an edit — tracks, clips, effects, captions, audio config. Zod schema in `lib/studioTypes.ts`, mirrored byte-for-byte (camelCase) by the Go backend. The wire contract between editor and render pipeline.

**Studio Project**:
One saved editor document (an EDL plus name/fps/canvas size), owned by a signed-in user or an anonymous session.

**Studio Asset**:
An ingested media source (video, audio, or LUT) belonging to a project, with server-generated proxy, filmstrip sprite, and waveform peaks.

**Embed protocol**:
The versioned, origin-validated postMessage contract between a host (CreaTV) and the `/embed/content-studio` iframe. A compatibility boundary — never break it, only extend it.

### Voices (MM78)

**Voices**:
The feature that clones, designs and changes voices on self-hosted models (API `/api/voices/*`, MM77; design `docs/design/VOICES.md`). Three tool pages (`/tools/voice-cloning`, `/tools/voice-designer`, `/tools/voice-changer`, tasks `voice_clone` / `voice_design` / `voice_convert`), the Account **Voices** tab and the `/voices` "Make your own" cards. Code: `components/voices/*`, `lib/voices/*`, `lib/useVoices.ts`.
_Avoid_: "ElevenLabs voices" for these (the `/voices` showcase of Mitch's two ElevenLabs clones is separate).
MM207: while the API reports `voices: true` in `GET /api/features` (`VOICES_ENABLED`), `/voices` leads with these three tools and puts the showcase last under "The maker's own voices" (`views/voices.tsx`, `toolsFirst`); off, it keeps the showcase first. The desktop header no longer links `/voices` (phone menu and footer do).

**Saved voice**:
A voice row in the caller's account (`mm_voices`): **cloned** from a 5 to 60 s reference recording, or **designed** from a description + seed. Needs sign-in. A **preset** voice is offered by the service to everyone and is never a row.

**Consent record**:
The time and `consentTextVersion` stored with a cloned voice when the visitor ticks the consent checkbox (`components/voices/consent-gate.tsx`). The version is `VOICE_CONSENT_TEXT_VERSION` (`lib/voices/consent.ts`), equal to the API's `VOICES_CONSENT_TEXT_VERSION` and the version Terms §8.11 names; change all three together.

**Shift / Convert**:
The voice changer's two modes. **Shift** is rubberband pitch + formant on the server (instant, `ops`, works for anonymous visitors and with the engine off, not watermarked); its presets mirror `services.VoiceShiftPresets` in `lib/voices/shift.ts`. **Convert** is AI voice conversion to a saved or preset voice (`ai_ops`, account + `voicesConvert` plan, watermarked).

**Warm**:
Capabilities `warm: true` means the voice engine is loaded; while a request runs against a cold engine the page shows "Warming up the voice engine…" (`components/voices/warming-up.tsx`).

**Darkroom voiceover** (MM79):
The media bin's **Generate voiceover** action (`components/content-studio/voiceover-generate-dialog.tsx`, client `lib/studio/voiceoverGenerate.ts`): a saved voice (signed in) or a preset renders text through `POST /api/studio/projects/:id/voiceover`, and the WAV becomes an ordinary audio **asset** of the project, placed at the playhead. Shown only when `StudioBackendCapabilities.voices` is true, which the MM backend learns from `GET /api/studio/capabilities`; the CreaTV embed always reports `voices: false`. Not to be confused with the **recorded voiceover** (the mic button, `voiceover-recorder.tsx`).
_Avoid_: "TTS clip", "AI narration" in code or copy.

### Video summary (MM75)

**Summary (result kind)**:
The `summary` ResultKind (`lib/results/describe.ts`) for the MM74 video summary job (`summarize_video`, `summarize_audio`, API tool `video_summary`, mode `summarize`). Rendered by `components/results/viewers/summary-viewer.tsx` from `summary.json` as a document whose chapters seek the original; "Copy as Markdown" is `lib/results/summary.ts` and must stay byte-equal to the API's `summary.md` (fixture test).
_Avoid_: calling it a transcript; the transcript is the `transcript` kind.

### Advertising (MM82, ADR-0016)

**Ad-eligible path**:
A page that may host an ad unit and therefore the only kind of page that loads Google's ad script: today one of the 19 frozen `/tools/<slug>` pages (`REVIEW_INDEXED_TOOL_SLUGS` read through `isAdEligibleToolSlug`, `content/reviewAllowlist.ts`); MM89 adds blog posts and tutorials. Since growth G1 this is a separate answer from "may be indexed": neither `NEXT_PUBLIC_SEO_FULL_INDEX` nor a page approved for search (`QUALITY_GATED_INDEXABLE_SLUGS`) can make a page ad-eligible. `isAdEligiblePath()` in `lib/adsenseConfig.ts` (after `toAdPathname()` folds the internal `/en` rewrite). With `NEXT_PUBLIC_ADSENSE_ENABLED=true` the loader (`components/ads/adsense-loader.tsx`, rendered by `LayoutBootstrap`) runs there under the Consent Mode defaults, all ad signals denied. Home, `/tools`, pricing, account, legal and every other page are never ad-eligible.
_Avoid_: "ad page", "monetised page".

**Ad unit**:
The one `<ins class="adsbygoogle">` an ad-eligible page may render (`components/ad-banner.tsx`). Its existence is gated on tier (anonymous and free only; nothing while auth loads or when a signed-in visitor's snapshot is missing), path, placement and a real slot id (`lib/adSlots.ts`), never on consent. Consent steers personalisation only: the first-party advertising switch outside the EEA, Google's consent message (Privacy & messaging) inside it (`ownsAdSignals()` in `lib/consent/index.ts`).

### Tool pages for review (MM84, ADR-0016 ¶4)

**Copy bar**:
The writing standard the 24 allowlisted + pending tool pages (`REVIEW_CATALOG_SLUGS` in `content/reviewAllowlist.ts`) meet: ≥ 900 words of English prose, ≥ 700 of them in sentences no other tool page has, a page-specific `privacyNote`, 6–8 FAQ with at most one question shared with another page, two `workedExamples` with numbers taken from the API code, a `whenNotToUse` paragraph, `advancedDetails` naming the real ffmpeg/exiftool/model behaviour, and 4–6 related links inside the 24. Enforced by `content/toolCopy.test.ts` (measurement in `content/toolCopyMetrics.ts`), which also holds the site-wide limits: no `privacyNote` on two pages, no FAQ answer on three, no sentence of six or more words on five (the retention promise and the bulk privacy templates in `content/toolPrivacy.ts` excepted).
_Avoid_: "SEO copy", "long-form pages".

**Alias page**:
A thin tool page for a duplicate-intent slug (`mp4-trimmer` → `video-trimmer` and 13 others, `TOOL_ALIAS_OF` in `content/toolAliases.ts`, stamped onto `ToolPageContent.aliasOf`). It keeps its URL, H1, a 120–200 word intro and its own panel (so `tool_viewed` fires with its own slug), links its primary instead of repeating the body, canonicalises to the primary, is `noindex, follow` with no hreflang or JSON-LD in every mode, and is never in `/tools`, the sitemap or llms.txt. Search on `/tools` finds the primary under the alias's name. Not a tool: counts of tools exclude aliases. `npm run audit:ads` fails a build that links one.
_Avoid_: "redirect" (it is not one), "duplicate page".

**Index mode (growth G1)**:
`INDEX_MODE` in `content/reviewAllowlist.ts`. `'strict'` indexes the 19 frozen tool pages, as before G1. `'quality-gated'` (the setting since 2026-12-11, when the owner approved `ai-image-upscaler`, MM195) also indexes `QUALITY_GATED_INDEXABLE_SLUGS`, pages the owner has read and approved, which are never ad-eligible. Every index reader (metadata, sitemap, `/tools`, home, llms.txt, prerendering) asks `isIndexableToolSlug` / `indexableToolSlugs`; the ad guard asks `isAdEligibleToolSlug`. A page moves from `PENDING_ALLOWLIST` to the quality-gated list, never both. Revert: set the mode back to `'strict'`.
_Avoid_: "the allowlist" for both questions.

**Review mode (`/tools`)**:
While `NEXT_PUBLIC_SEO_FULL_INDEX` is off, `/tools` shows the copy-bar tools as full cards and every other non-alias tool in a closed, server-rendered `<details>` per category whose links carry `rel="nofollow"` (`buildCatalogTools` in `components/tools/tool-catalog-data.ts`). A search opens the lists. With the flag on, everything is a full card.

### Fine-grained engagement (MM170)

**Section** (`data-section="<id>"`):
A block of a page whose reading time and clicks are measured. The id is a stable kebab-case slug chosen in code (`^[a-z0-9-]{1,48}$`), never translated text; a shared component carries the same ids on every page (the pathname separates them). Sections may nest; a click belongs to the nearest one. Editors use `editor` on their root and `editor-*` on their panels (that prefix is what samples editor clicks at 25%). `site-nav` and `site-footer` are on every page.
_Avoid_: ids built from data, more than 40 per page.

**Tracked element** (`data-track="<area>.<thing>[:<variant>]"`):
An element whose interactions become `ui_interaction` and whose name is the heatmap label (`^[a-z0-9_.:-]{1,64}$`). Optional `data-track-action` (closed verb, default `click`) and `data-track-value` (closed vocabulary, ≤ 32). **`data-track-via="<catalog event>"`** says a product event already records that click (for media: the play), so no `ui_interaction` duplicates it. `<details>` report `toggle`, audio/video `play`/`pause`.
_Avoid_: text, ids of user data, or a second event for an action the catalog already has.

**Section dwell / heatmap click / UI interaction**:
`section_dwell` (active, visible time per section, sent with `page_leave`), `heatmap_click` (section-relative x/y, label, rage) and `ui_interaction`. The code is one lazy chunk (`lib/analytics/fineEngagement.ts`, `sectionDwell.ts`, `engagementRules.ts`) that `fineEngagementLoader.ts` fetches after idle and only with analytics consent; the chromeless editors load it with their stored-consent rule. Never on `/embed` or `/dr`. The analytics service validates all three strictly and rejects an off-contract event.

### Site chrome and the ad-slot frame (MM88)

**Ad-slot frame**:
`components/ads/ad-slot-frame.tsx`, the box an in-content ad unit sits in. It reserves `min-h-[280px] md:min-h-[300px]` only when `ADSENSE_ENABLED` (or the dev-only MockAd) is on, and renders nothing otherwise, so the review build has no blank box. With ads on, the box stays reserved even when Google returns no fill (that is the CLS trade). It never decides whether an ad shows; `AdBanner` and the loader do.
_Avoid_: putting a `min-h-*` reservation around `AdBanner` directly; "ad container".

**Tool shell**:
`components/tools/tool-panel-shell.tsx`, the server-rendered stand-in for the embedded tool panel: `next/dynamic`'s loading state in `embedded-tool-panel-client.tsx`, so it is what the prerendered HTML contains. It is the panel's empty state (localized dropzone copy, the tool's `accept`, a disabled Select button), built from the same pieces as the live panel (`components/tools/panel-chrome.tsx`), with strings from `getToolPanelShellLabels` (server only). A test keeps it identical to the live empty state.
_Avoid_: "loading box", "skeleton" (it is the real UI, disabled).

**Nav control**:
One of the four icon buttons in the sticky header (menu, theme, language, account). Each uses `NAV_ICON_CONTROL` (`components/nav-control.ts`): a 36px box plus a 4px `::after` extension, a 44px hit area; the row is `gap-2` so hit areas touch but do not overlap.

### Localization

**Locale registry**:
`i18n/locales.ts`, the one place a locale is registered (code, URL prefix, native label, flag, direction, `translated`, `reviewed`). `npm run i18n:gen` (`scripts/gen-i18n-registry.mjs`) turns it into the checked-in `i18n/generated/*.generated.ts` files that every shard consumer imports. Adding a locale = one row + a copy of `i18n/locales/en-us/` (minus `interface/metadata.json`) + `npm run i18n:gen`; `i18n/generated/registry.test.ts` fails when the generated files are stale.
_Avoid_: hand-listing locales or locale directories anywhere else.

**Byte-copy locale**:
A registered locale whose shard files are still exact copies of en-US, with `translated: false`. It is routable and selectable, but noindex, absent from the sitemap, hreflang and `llms.txt`. A translation session overwrites its files and flips the flag.

**Reviewed locale** (MM86):
A locale with `translated: true` and `reviewed: true`: a human who reads the language signed off its UI, legal pages and indexed pages. Only reviewed locales are **public**: indexable, in the sitemap and hreflang (`reviewedLocales`, `isIndexableLocale`), named with their URL in `llms.txt` and under "Languages" in `humans.txt`. A translated, unreviewed locale routes and stays in the language menu but is `noindex, follow` everywhere with no hreflang. Today: en-US, uk-UA, ru-RU, de-DE.
_Avoid_: "translated" for "public"; `translated` only means the files hold text.

**Body coverage** (MM86):
`localeBodyCoverage(slug, locale)` in `i18n/toolPageContent.ts`: which rendered fields of a tool page a locale's override supplies (every prose field `ToolLandingPage` shows, arrays item for item). A tool page is indexable under a non-English URL only when its locale is reviewed and its coverage is complete (`isToolPageIndexable` / `buildToolMetadata` in `lib/metadata.ts`); otherwise it is `noindex, follow` with no hreflang, its title stays English, and it emits no structured data. A tool page's hreflang and sitemap alternates are English plus the reviewed, fully covered locales (`fullyCoveredLocaleCodes`). Checked by `i18n/toolPageCoverage.test.ts` and, over the built HTML, by `scripts/lib/audit-locales.mjs` (in `npm run audit:ads` and `npm test`).
_Avoid_: "English fallback" as a feature; it is what makes a page noindex.

**Client bundle (i18n)**:
Only English's eager shards ship in client JS. Every other locale's eager bundle is read on the server by the `[lang]` layout (`i18n/localeResources.ts`) and passed to `<Providers resources>`, so first-load JS does not grow with the locale count. `forms`/`panels` stay lazy (`lib/i18n/ensureShard.ts`); `pages`/`articles` are server-only.

**Translator locale**:
Any non-English locale (`translatorLocales` in `i18n/locales.ts`). Each has a translator deployment at branch `translate/<prefix>` and domain `<prefix>.translate.media-manipulator.com`. Scripts and workflows read the list from `node scripts/list-locales.mjs` (`--json`, `--codes`).

**Translator mode**:
A build with `NEXT_PUBLIC_DEPLOY_ROLE=translator` (a `translate/<prefix>` Vercel branch; production never sets it). It is hardened: `X-Robots-Tag: noindex, nofollow`, robots disallow-all, empty sitemap, no GA4/AdSense/consent/first-party analytics, `/dr` 404, and no Checkout, account deletion or Darkroom export (`isIrreversibleActionHidden()`). It opens in its locale: `proxy.ts` 307s unprefixed paths to `/<prefix>` and serves `/en/...` as the English view (MM56, `translatorHomeLocale()` in `i18n/locales.ts`). Its translators read `/<prefix>/translate-guide` (404 in production). Hiring, offboarding, env names, key rotation and troubleshooting: **[`docs/TRANSLATOR_ACCESS.md`](docs/TRANSLATOR_ACCESS.md)**. It is **armed** (markers, scanner, MM53 panel) only when `NEXT_PUBLIC_TRANSLATOR_LOCALE` is also a translator locale. Every flag lives in `lib/translator/mode.ts`, the only translator module app code may import statically. `npm run check:no-translator` proves a production build holds none of it.
_Avoid_: "staging", "preview mode" (a Vercel preview without the role is plain production behaviour).

**Key marker**:
An invisible run of U+200C/U+200D, 63 chars, appended to every translated string in translator mode (client `t()` through the `mmKeyMarker` i18next post-processor, server `getServerT`/`ServerTrans`). It encodes a key-registry index. `lib/translator/markerCodec.ts` owns the format. The DOM scanner (`lib/translator/domScanner.ts`) decodes markers and strips them from the page. Metadata uses `getServerMetadataT`, which never marks.

**Key registry**:
`lib/translator/keyRegistry.ts`, which maps a marker index to `{ ns, key, lng }`, where `key` is the *resolved* key (`foo_few`, `items.0.title`). The index is content-derived: locale slot × 2³² + FNV-1a of `ns:key`. Server and client therefore mint identical markers without shared state, which keeps hydration safe.

**Workbench panel**:
The translator-only side panel (`components/translator/workbench-panel.tsx`, MM53), mounted from `app/providers.tsx` through `loadTranslatorWorkbench()` behind the literal `NEXT_PUBLIC_DEPLOY_ROLE` guard, and only after `GET /api/translator/me` allows the signed-in user for this locale. Docks right for LTR, left for RTL. Tabs: This page, All keys, Changes. Its chrome is English (`lib/translator/chromeCopy.ts`), never a locale shard.
_Avoid_: "editor" (that is Darkroom or Motion), "translation panel" (the caption translator tool).

**Draft**:
A translator's pending value for one key, kept in IndexedDB `mm-translator-drafts` (`lib/translator/draftStore.ts`) keyed by locale + file + key, with the `baseValue` it was started from. It exists only while it differs from that base. Drafts are re-applied to the page after reloads, navigation and lazy shard merges (shard first, drafts last). They are never written to the shard files: MM54's submit turns them into a pull request.

**Base SHA**:
The `main` commit SHA plus per-file blob SHAs from `GET /api/translator/base`, stored per locale beside the drafts. It is fetched on the first panel open of a session that has no pending drafts, and on "Refresh base". MM54's conflict check compares it with `main` at submit.

**Mirror branch**:
A `translate/<prefix>` branch: an exact copy of `main` with no commits of its own, which Vercel builds as that locale's translator deployment. `.github/workflows/sync-translate-branches.yml` creates or fast-forwards all 17 on every push to `main` (never `--force`; a diverged mirror fails the job), then asks the Vercel REST API for a Preview deployment of each branch (Vercel does not build bot pushes, and Deploy Hooks are capped at 5 per project). Translator edits never land on a mirror branch; they arrive as pull requests.
_Avoid_: "translation branch" (that is the `i18n/<prefix>/…` PR branch).

**Translator submit**:
`POST /api/translator/submit` (MM54): turns a translator's drafts into one labelled pull request against `main`, on branch `i18n/<prefix>/<yyyymmdd-hhmm>-<slug>`, through the GitHub App. The steps run in order and nothing is written unless all pass: Firebase token + allowlist, a path allowlist (`i18n/locales/<locale dir>/**.json` only, never `metadata.json`), a per-user rate limit, a per-key upstream-conflict check, the stable JSON writer, and the shared validators. The submit modal runs it first as a `?dryRun=1` pre-flight. The PR names the translator by an 8-char uid prefix, never by email. `i18n-pr-guard.yml` re-checks the paths in CI.

**Stable JSON writer**:
`lib/translator/stableJson.ts`: parses a shard into an ordered tree and prints it exactly as the repo formats it (`JSON.stringify(v, null, 2)` + newline, keys in file order, including integer-like keys such as `"1080"` that `JSON.parse` would reorder). Every shard round-trips byte for byte (tested), so a translator PR changes only the edited lines.

**Contact** (MM85):
The `/contact` page (`views/contact.tsx`, client island `components/contact/contact-form.tsx`, helpers `lib/contact.ts`). It posts to the API's `POST /api/contact`, which mails the support inbox and answers `202 {reference}`; there is no ticket system and no stored message. On `503 contact_unavailable` (email off), 429 or any failure the form keeps the text and shows `support@media-manipulator.com`. Analytics: `contact_submitted {subject, ok}`, never the name, address or message.
_Avoid_: "support ticket", "ticket number" (it is a **reference**).

**Page dates** (MM85):
`content/pageDates.ts`: the real "last materially changed" date of each core page (`PAGE_DATES`) and each tutorial (`TUTORIAL_DATES`), read from `git log`. They feed the sitemap's `lastModified`, the tutorial bylines and the TechArticle JSON-LD; tool pages use their own `lastReviewed`, blog posts `dateModified`. Bump a page's date in the commit that changes what a visitor reads on it; never `new Date()`.

### Accounts and sign-in

**Sign in with Apple** (MA09):
Firebase's `signInWithPopup(new OAuthProvider('apple.com'))` with scopes `email` and `name` (`signInWithApple` in `lib/firebase.ts`). The button, the Apple re-auth option for account deletion and the linking option all sit behind `NEXT_PUBLIC_AUTH_APPLE_ENABLED=true` (`isAppleAuthEnabled()`, default off). Apple returns the name only on the first sign-in; it is stored with `updateProfile` and sent as `displayName` on `/account/sync` with `signupSource: 'apple'`. Analytics: `method: 'apple'`.
_Avoid_: "Apple login" in UI copy; the Apple Account is "your Apple Account".

**Account linking** (MA09):
Firebase allows one account per email. When Google or Apple sign-in fails with `auth/account-exists-with-different-credential`, the auth modal keeps the pending credential (`pendingCredentialFromError`), shows the link notice, and after the user signs in with the existing method calls `linkWithCredential` (`linkPendingCredential`, which never throws or signs anyone out).

**Password reset** (MA09):
The inline "Forgot password?" view inside the auth modal (no route). `sendPasswordReset` always ends in the neutral confirmation (no account enumeration; `auth/user-not-found` is swallowed); Firebase's hosted page handles the emailed link. Analytics: `password_reset_requested {surface: 'web'}`, registered in the analytics catalog by MA06.

**Look** (`lib/studio/looks.ts`, MM109):
A named Darkroom colour grade built only from Lumetri parameters (12: cinematic, teal-orange, bleach-bypass, warm-film, cool-night, vintage, high-key, noir, pastel, punchy-social, moody, golden-hour), applied as one Lumetri effect with id `look-<id>` that replaces any earlier look on the clip; `intensity` mixes it from neutral. Shown to everyone as the Looks row of the Effects panel and used by Medi's `apply_look`. No vignette or letterbox (Darkroom has no such primitive; ADR-0002 parity).
_Avoid_: "LUT" (a LUT is a .cube file; a look is Lumetri values), "filter".

### Tool feedback (MM166, ADR-0023)

**Tool feedback**:
A private answer about one result: 👍 / 👎 (`up` / `down`) on a fresh result or an editor export, with reason chips and a note on 👎, or a `failed` report from "Tell us what happened" under a failed job. One record per job per viewer, upserted through `PUT /api/feedback/jobs/:jobId` (`lib/feedback/api.ts`). Never public, never in analytics props. The line is `components/feedback/result-feedback-line.tsx`, mounted by `ResultPanel` (`feedback` prop, default on) and the Darkroom export dialog; it hides wherever the review strip never asks (`feedbackAllowed` = `stripAllowed`) and on the result the review strip opens for (the strip's `onShown`).
_Avoid_: "rating" or "review" (those are the public reviews of MM-M19).

**Reason family** (`lib/feedback/reasons.ts`):
Which 👎 chips a result offers: `standard`, `ai_image`, `audio_ai`, `transcription`, `editor_export` (the catalog's `tool_family`). Derived from the tool's /tools slug through `lib/reviews/toolSlugs.ts`; the API accepts every 👎 reason on any result.

**General feedback**:
The "Send feedback" sheet (Idea / Problem / Other, 10–1000 characters, guest reply email, "Sent from: {path}") behind the footer link next to Contact and the Account → Overview link. The links render only once the API says feedback is on (`FEEDBACK_ENABLED`), remembered per tab in `sessionStorage` `mm.feedback.enabled`. MM190: the answer comes from the public `GET /api/features` (`{reviews, feedback}`, `lib/features/api.ts`); an API without that route (404) gets the old probe, a request for the job `feedback-probe` where gin's plain-text 404 = off.
