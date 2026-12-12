import {
  studioProjectSchema,
  studioAssetSchema,
  studioAssetPresignResponseSchema,
  studioAssetCompleteResponseSchema,
  studioProjectVersionSchema,
  type StudioProject,
  type StudioAsset,
  type StudioCreateProjectRequest,
  type StudioSaveProjectRequest,
  type StudioAssetCompleteResponse,
  type StudioExportRequest,
  type StudioCreateVersionRequest,
  type StudioProjectVersion,
  type StudioExportRecord,
  studioExportRecordSchema,
} from '@/lib/studioTypes';
import { authedFetch } from '@/lib/auth/authedFetch';
import { visitorHeader } from '@/lib/auth/visitorHeader';
import { getBaseURL } from '@/lib/utils';
import { jobEventsUrl } from '@/lib/results/inline';
import { jobFailureMessage } from '@/lib/jobFailure';
import { getSessionId } from '@/lib/analytics';

/**
 * StudioBackend — the pluggable transport the Content Studio editor talks to.
 *
 * The standalone Media-Manipulator site uses `createMmBackend()` (the default):
 * `getBaseURL()` + the `X-MM-Session-ID` header, exactly as the hooks did before
 * this abstraction existed. When the editor is embedded inside CreaTV's Darkroom
 * (the iframe at /embed/content-studio) it uses `createCreatvBackend()` instead,
 * which targets CreaTV's `/darkroom/studio/*` API with a Supabase bearer token
 * and maps the snake_case `video_drafts` envelope onto the shared EDL contract.
 *
 * The EDL itself (lib/studioTypes.ts) is identical across ecosystems — only the
 * request/response envelope differs, and every one of those differences is
 * absorbed by the per-ecosystem adapters below so the hooks stay generic.
 */

// --- Live job progress (normalized across ecosystems) ----------------------
export interface StudioJobProgress {
  status: 'pending' | 'processing' | 'completed' | 'failed';
  progress: number;
  resultUrl?: string;
  error?: string;
  /**
   * MM119: true while the export waits for a server CPU encode slot (VP9; the API's job
   * currentStage "queued"). Accepted and charged, just not rendering yet. MM only.
   */
  queued?: boolean;
}

// --- Adapter input shapes (ecosystem-neutral; hooks pass these) -------------
export interface PresignInput {
  projectId: string;
  fileName: string;
  contentType: string;
  fileSizeBytes: number;
}
export interface CompleteInput {
  projectId: string;
  s3Key: string;
  fileName: string;
  contentType: string;
  fileSizeBytes: number;
  /** CreaTV presign returns an assetId that must be echoed back on complete. */
  assetId?: string;
}
export interface StudioPresignResult {
  uploadUrl: string;
  s3Key: string;
  bucket: string;
  expiresAt: string;
  /** CreaTV-only: the asset UUID the backend minted at presign time. */
  assetId?: string;
}

export interface StudioBackendCapabilities {
  /** 'download' = render → file download (MM). 'draft' = render attaches to a video_draft (CreaTV). */
  exportTarget: 'download' | 'draft';
  /** Job progress via SSE (/job/:id/events). CreaTV polls only. */
  supportsSSE: boolean;
  /** CreaTV-only: show the Publish button (hands off via cs:publish-request). */
  publish: boolean;
  /** Backend exposes captions/generate (hide the generate button if false). */
  captions: boolean;
  /** Backend serves /peaks (hide/skip waveforms if false). */
  peaks: boolean;
  /** Backend serves the LUT /file route (hide LUT effect picker if false). */
  lut: boolean;
  /**
   * Part 21: PATCH/DELETE /assets/:id (folders, labels, rename, delete). CreaTV's
   * Darkroom API has no such routes, so the bin hides those controls there and
   * keeps search/sort/layout, batch upload and voiceover (which only need the
   * existing presign/complete flow).
   */
  binManagement: boolean;
  /**
   * Part 17: POST /assets/:id/reverse-proxy + GET /assets/:id/proxy-reversed.
   * CreaTV's Darkroom API has neither, so the Reverse toggle is disabled there
   * (speed and freeze work everywhere — they need no server help in preview).
   */
  reverseProxy: boolean;
  /**
   * MM71: POST /assets/:id/rebuild-proxy (rebuild an old preview proxy with
   * 1 s keyframes). CreaTV's Darkroom API has no such route, so the media-bin
   * "Rebuild preview" actions are hidden there. Effective only together with
   * `rebuildProxyUrl` (proxyRebuildAvailable), so a host that sets the flag
   * without the route still sees nothing. Even on MM the action shows only
   * for assets whose `proxyGeneration` the API reports, so an API older than
   * MM71 hides it too.
   */
  proxyRebuild: boolean;
  /**
   * Part 20: format/resolution/captions-mode on export, the persistent exports
   * history (GET /projects/:id/exports, render-again) and the frame-PNG route.
   * CreaTV's Darkroom API has none of them, so the export dialog collapses to
   * the legacy MP4 options there and the Exports panel / frame export hide.
   */
  exportDepth: boolean;
  /**
   * MM79: Darkroom "Generate voiceover" (POST /projects/:id/voiceover). The MM
   * backend starts false and learns the truth from GET /api/studio/capabilities
   * (`voices` = voices enabled and healthy); an API without that route stays
   * false, so the action is simply hidden. CreaTV's Darkroom API has no voices:
   * always false there, whatever the host's cs:init says.
   */
  voices: boolean;
  /**
   * MM122: saved caption looks on the MM account (/api/studio/caption-looks). CreaTV's
   * Darkroom API has no such routes and its users have no MM plan, so the Save look button
   * and the saved-looks row hide there. Optional: absent = false.
   */
  captionLooks?: boolean;
}

export interface StudioBackendScope {
  userId?: number;
  channelId?: number;
  draftId?: number;
}

export interface StudioBackend {
  ecosystem: 'mm' | 'creatv';
  /** Base API origin (MM: getBaseURL(); CreaTV: VITE_TRANSCODING_API_URL). */
  baseUrl: string;
  /** Extra identity some endpoints require (CreaTV needs user_id/channel_id/draftId). */
  scope?: StudioBackendScope;
  capabilities: StudioBackendCapabilities;

  /** Build headers for a JSON studio request (auth only — callers add Content-Type). */
  authHeaders: () => Record<string, string>;
  /** Build the full URL for a studio path suffix (e.g. '/projects', '/assets/presign'). */
  path: (suffix: string) => string;
  /** Query string (incl. leading '?') some GET routes need; '' for MM. */
  scopeQuery: () => string;

  /** fetch wrapper. CreaTV attaches the bearer + does a one-shot 401→refresh retry. */
  fetch: (url: string, init?: RequestInit) => Promise<Response>;

  // Asset passthrough URLs (origin differs per ecosystem).
  proxyUrl: (assetId: string) => string;
  /** Reversed preview proxy passthrough (MM only today; part 17). */
  proxyReversedUrl?: (assetId: string) => string;
  /** MM71 proxy rebuild route (MM only today). Absent = no rebuild. */
  rebuildProxyUrl?: (assetId: string) => string;
  spriteUrl: (assetId: string) => string;
  peaksUrl?: (assetId: string) => string;
  /** Raw original-file passthrough used to load .cube LUT assets (MM only today). */
  assetFileUrl?: (assetId: string) => string;
  /** MM79: GET /studio/capabilities (MM only). Absent = no extra capabilities. */
  capabilitiesUrl?: () => string;
  /** MM79: POST /studio/projects/:id/voiceover (MM only). Absent = no voiceover. */
  voiceoverUrl?: (projectId: string) => string;

  // Job watch + result download.
  jobUrl: (jobId: string) => string;
  /** SSE endpoint; undefined ⇒ poll only. */
  jobEventsUrl?: (jobId: string) => string;
  downloadUrl: (jobId: string) => string;

  // Request adapters (ecosystem-neutral input → wire body). Identity on MM.
  adaptCreateProject: (req: StudioCreateProjectRequest) => unknown;
  adaptSaveProject: (req: StudioSaveProjectRequest) => unknown;
  adaptPresign: (input: PresignInput) => unknown;
  adaptComplete: (input: CompleteInput) => unknown;
  adaptExport: (req: StudioExportRequest) => unknown;
  adaptCaptionsGenerate: (language?: string) => unknown;
  // Version history (part 09). Additive: a CreaTV backend that hasn't shipped
  // the endpoints yet just 404s and the hooks surface "not available".
  adaptCreateVersion: (req: StudioCreateVersionRequest) => unknown;
  adaptRestoreVersion: () => unknown;

  // Response parsers (wire JSON → shared EDL types). Validate with the zod schemas.
  parseProject: (json: unknown) => StudioProject;
  parseProjects: (json: unknown) => StudioProject[];
  parseAssets: (json: unknown) => StudioAsset[];
  parsePresign: (json: unknown) => StudioPresignResult;
  parseComplete: (json: unknown) => StudioAssetCompleteResponse;
  parseExport: (json: unknown) => { jobId: string };
  parseJob: (json: unknown) => StudioJobProgress;
  parseVersion: (json: unknown) => StudioProjectVersion;
  parseVersions: (json: unknown) => StudioProjectVersion[];
  /** Export history rows (part 20). CreaTV has no history route: always []. */
  parseExports: (json: unknown) => StudioExportRecord[];
}

// ---------------------------------------------------------------------------
// MM backend — the default. Byte-identical to the pre-abstraction behavior:
// getBaseURL() + X-MM-Session-ID, /studio/* paths, /job/:id(+/events),
// /download/:id, zod-validated responses, identity request adapters.
// ---------------------------------------------------------------------------
export function createMmBackend(): StudioBackend {
  const base = () => getBaseURL();
  return {
    ecosystem: 'mm',
    get baseUrl() {
      return base();
    },
    capabilities: {
      exportTarget: 'download',
      supportsSSE: true,
      publish: false,
      captions: true,
      peaks: true,
      lut: true,
      binManagement: true,
      reverseProxy: true,
      proxyRebuild: true,
      exportDepth: true,
      // Learned at runtime from GET /studio/capabilities (useStudioCapabilities).
      voices: false,
      captionLooks: true,
    },
    // Sync, so it can only carry the session id (and, with analytics consent,
    // the visitor id); the Firebase token needs an await. Everything that
    // actually goes over the wire uses fetch() below (authedFetch), which
    // attaches all three — this is the best-effort parity shim.
    authHeaders: () => ({ 'X-MM-Session-ID': getSessionId(), ...visitorHeader() }),
    path: (suffix) => `${base()}/studio${suffix}`,
    scopeQuery: () => '',
    // authedFetch adds the Firebase token when signed in, so Studio projects
    // are scoped to the account rather than to a guessable session id.
    fetch: (url, init) => authedFetch(url, init),

    proxyUrl: (assetId) => `${base()}/studio/assets/${assetId}/proxy`,
    proxyReversedUrl: (assetId) => `${base()}/studio/assets/${assetId}/proxy-reversed`,
    rebuildProxyUrl: (assetId) => `${base()}/studio/assets/${assetId}/rebuild-proxy`,
    spriteUrl: (assetId) => `${base()}/studio/assets/${assetId}/sprite`,
    peaksUrl: (assetId) => `${base()}/studio/assets/${assetId}/peaks`,
    assetFileUrl: (assetId) => `${base()}/studio/assets/${assetId}/file`,
    capabilitiesUrl: () => `${base()}/studio/capabilities`,
    voiceoverUrl: (projectId) => `${base()}/studio/projects/${encodeURIComponent(projectId)}/voiceover`,

    jobUrl: (jobId) => `${base()}/job/${jobId}`,
    jobEventsUrl: (jobId) => jobEventsUrl(jobId),
    downloadUrl: (jobId) => `${base()}/download/${jobId}`,

    adaptCreateProject: (req) => req,
    adaptSaveProject: (req) => req,
    adaptPresign: (input) => ({
      projectId: input.projectId,
      fileName: input.fileName,
      contentType: input.contentType,
      fileSizeBytes: input.fileSizeBytes,
      sessionId: getSessionId(),
    }),
    adaptComplete: (input) => ({
      projectId: input.projectId,
      s3Key: input.s3Key,
      fileName: input.fileName,
      contentType: input.contentType,
      fileSizeBytes: input.fileSizeBytes,
    }),
    adaptExport: (req) => req,
    adaptCaptionsGenerate: (language) => ({ language: language || undefined }),
    adaptCreateVersion: (req) => req,
    adaptRestoreVersion: () => ({}),

    parseProject: (json) => studioProjectSchema.parse(json),
    parseProjects: (json) => {
      const parsed = (json ?? {}) as { projects?: unknown };
      const arr = Array.isArray(parsed.projects) ? parsed.projects : [];
      return arr.map((p) => studioProjectSchema.parse(p));
    },
    parseAssets: (json) => {
      const parsed = (json ?? {}) as { assets?: unknown };
      const arr = Array.isArray(parsed.assets) ? parsed.assets : [];
      return arr.map((a) => studioAssetSchema.parse(a));
    },
    parsePresign: (json) => studioAssetPresignResponseSchema.parse(json),
    parseComplete: (json) => studioAssetCompleteResponseSchema.parse(json),
    parseExport: (json) => {
      const j = (json ?? {}) as { jobId?: string };
      if (!j.jobId) throw new Error('export response missing jobId');
      return { jobId: j.jobId };
    },
    parseJob: (json) => {
      const d = (json ?? {}) as Partial<StudioJobProgress> & { status?: string; currentStage?: unknown; errorCode?: unknown };
      const status = (d.status as StudioJobProgress['status']) || 'processing';
      return {
        status,
        progress: typeof d.progress === 'number' ? d.progress : 0,
        resultUrl: d.resultUrl,
        error: jobFailureMessage(d), // MM237: interrupted_by_restart is translated
        // MM119: the API's CPU encode gate parks a VP9 export with currentStage "queued".
        ...(d.currentStage === 'queued' && status !== 'completed' && status !== 'failed' ? { queued: true } : {}),
      };
    },
    parseVersion: (json) => studioProjectVersionSchema.parse(json),
    parseVersions: (json) => {
      const parsed = (json ?? {}) as { versions?: unknown };
      const arr = Array.isArray(parsed.versions) ? parsed.versions : [];
      return arr.map((v) => studioProjectVersionSchema.parse(v));
    },
    parseExports: (json) => {
      const parsed = (json ?? {}) as { exports?: unknown };
      const arr = Array.isArray(parsed.exports) ? parsed.exports : [];
      return arr.map((e) => studioExportRecordSchema.parse(e));
    },
  };
}

// ---------------------------------------------------------------------------
// CreaTV backend — targets the existing /darkroom/studio/* API in the
// `transcoding` service. Maps the snake_case `video_drafts` envelope onto the
// shared EDL types. Auth is a Supabase bearer forwarded by the embed host via
// postMessage (Phase 3); the token is ONLY ever attached to requests to this
// backend's own baseUrl.
// ---------------------------------------------------------------------------
export interface CreatvBackendOptions {
  apiBaseUrl: string;
  scope: { userId: number; channelId: number; draftId: number };
  /** Returns the current Supabase access token (live ref — read per request). */
  getToken: () => string | null;
  /** Called on a 401: ask the host for a fresh token, resolve with it (or null). */
  requestToken?: () => Promise<string | null>;
  capabilities?: Partial<StudioBackendCapabilities>;
}

export function createCreatvBackend(opts: CreatvBackendOptions): StudioBackend {
  const { apiBaseUrl, scope, getToken, requestToken } = opts;
  const trimmedBase = apiBaseUrl.replace(/\/$/, '');
  const ownsUrl = (url: string) => url.startsWith(trimmedBase);
  const scopeQ = `?user_id=${scope.userId}&channel_id=${scope.channelId}`;

  const capabilities: StudioBackendCapabilities = {
    exportTarget: 'draft',
    supportsSSE: false,
    publish: true,
    // Full EDL v2 parity: the Darkroom backend now serves peaks + LUT /file and
    // exposes whisper caption generation.
    captions: true,
    peaks: true,
    lut: true,
    binManagement: false,
    reverseProxy: false,
    proxyRebuild: false,
    exportDepth: false,
    ...opts.capabilities,
    // MM79: the CreaTV embed never shows Generate voiceover (no route there).
    voices: false,
    // MM122: no saved caption looks in the embed (no route, no MM plan).
    captionLooks: false,
  };

  const withAuth = (init: RequestInit | undefined, token: string | null): RequestInit => {
    const headers = new Headers(init?.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return { ...init, headers };
  };

  return {
    ecosystem: 'creatv',
    baseUrl: trimmedBase,
    scope,
    capabilities,

    // Auth header is applied inside fetch() (so the 401-retry can replace it and
    // so it never leaks to non-baseUrl requests). authHeaders() is kept for
    // parity but returns the current token best-effort.
    authHeaders: (): Record<string, string> => {
      const t = getToken();
      return t ? { Authorization: `Bearer ${t}` } : {};
    },
    path: (suffix) => `${trimmedBase}/darkroom/studio${suffix}`,
    scopeQuery: () => scopeQ,

    fetch: async (url, init) => {
      // Security: only attach the CreaTV bearer to CreaTV's own API.
      if (!ownsUrl(url)) return fetch(url, init);
      const res = await fetch(url, withAuth(init, getToken()));
      if (res.status !== 401 || !requestToken) return res;
      const fresh = await requestToken();
      if (!fresh) return res;
      return fetch(url, withAuth(init, fresh));
    },

    proxyUrl: (assetId) => `${trimmedBase}/darkroom/studio/assets/${assetId}/proxy`,
    spriteUrl: (assetId) => `${trimmedBase}/darkroom/studio/assets/${assetId}/sprite`,
    peaksUrl: (assetId) => `${trimmedBase}/darkroom/studio/assets/${assetId}/peaks`,
    assetFileUrl: (assetId) => `${trimmedBase}/darkroom/studio/assets/${assetId}/file`,

    jobUrl: (jobId) => `${trimmedBase}/darkroom/studio/jobs/${jobId}${scopeQ}`,
    // jobEventsUrl undefined ⇒ poll only.
    downloadUrl: () => '', // CreaTV download is host-driven via useExportDraft.

    adaptCreateProject: (req) => ({
      user_id: scope.userId,
      channel_id: scope.channelId,
      name: req.name,
      fps: req.fps,
      width: req.width,
      height: req.height,
    }),
    adaptSaveProject: (req) => ({
      user_id: scope.userId,
      channel_id: scope.channelId,
      name: req.name,
      fps: req.fps,
      width: req.width,
      height: req.height,
      tracks: req.tracks,
      schemaVersion: req.schemaVersion,
      captions: req.captions,
      captionStyle: req.captionStyle,
      captionsEnabled: req.captionsEnabled,
      audio: req.audio,
      markers: req.markers,
      // Part 07 (additive): the CreaTV backend may ignore this today; when it
      // learns to CAS it can start honoring it without a client change.
      expectedRevision: req.expectedRevision,
    }),
    adaptPresign: (input) => ({
      draftId: scope.draftId,
      user_id: scope.userId,
      channel_id: scope.channelId,
      fileName: input.fileName,
      contentType: input.contentType,
      fileSizeBytes: input.fileSizeBytes,
    }),
    adaptComplete: (input) => ({
      assetId: input.assetId,
      draftId: scope.draftId,
      user_id: scope.userId,
      channel_id: scope.channelId,
      s3Key: input.s3Key,
      fileName: input.fileName,
      contentType: input.contentType,
      fileSizeBytes: input.fileSizeBytes,
    }),
    adaptExport: (req) => ({
      user_id: scope.userId,
      channel_id: scope.channelId,
      fileName: req.fileName,
      preset: req.preset,
      loudness: req.loudness,
    }),
    adaptCaptionsGenerate: (language) => ({
      user_id: scope.userId,
      channel_id: scope.channelId,
      language: language || undefined,
    }),
    // Part 09 (additive): the CreaTV backend may not serve these routes yet —
    // the hooks map its 404 to a graceful "not available" panel state.
    adaptCreateVersion: (req) => ({
      user_id: scope.userId,
      channel_id: scope.channelId,
      kind: req.kind,
      name: req.name,
    }),
    adaptRestoreVersion: () => ({
      user_id: scope.userId,
      channel_id: scope.channelId,
    }),

    parseProject: (json) => parseCreatvProject(json),
    parseProjects: (json) => {
      const arr = ((json ?? {}) as { projects?: unknown[] }).projects ?? [];
      return arr.map(parseCreatvProject);
    },
    parseAssets: (json) => {
      const arr = ((json ?? {}) as { assets?: unknown[] }).assets ?? [];
      return arr.map(parseCreatvAsset);
    },
    parsePresign: (json) => {
      const j = (json ?? {}) as Record<string, unknown>;
      return {
        uploadUrl: String(j.uploadUrl ?? ''),
        s3Key: String(j.s3Key ?? ''),
        bucket: String(j.bucket ?? ''),
        expiresAt: String(j.expiresAt ?? ''),
        assetId: j.assetId != null ? String(j.assetId) : undefined,
      };
    },
    parseComplete: (json) => {
      const j = (json ?? {}) as { asset?: unknown; jobId?: string };
      return {
        asset: parseCreatvAsset(j.asset),
        jobId: String(j.jobId ?? ''),
      };
    },
    parseExport: (json) => {
      const j = (json ?? {}) as { jobId?: string; job_id?: string };
      const jobId = j.jobId || j.job_id;
      if (!jobId) throw new Error('export response missing jobId');
      return { jobId };
    },
    parseJob: (json) => parseCreatvJob(json),
    parseExports: () => [],
    parseVersion: (json) => parseCreatvVersion(json),
    parseVersions: (json) => {
      const arr = ((json ?? {}) as { versions?: unknown[] }).versions ?? [];
      return arr.map(parseCreatvVersion);
    },
  };
}

// --- CreaTV envelope → shared EDL mappers ----------------------------------
function parseCreatvProject(json: unknown): StudioProject {
  const j = (json ?? {}) as Record<string, unknown>;
  const draftId = j.draftId ?? j.id;
  const mapped = {
    id: String(draftId ?? ''),
    name: typeof j.name === 'string' ? j.name : 'Untitled project',
    schemaVersion: typeof j.schemaVersion === 'number' && j.schemaVersion > 0 ? j.schemaVersion : 2,
    fps: typeof j.fps === 'number' ? j.fps : 30,
    width: typeof j.width === 'number' ? j.width : 1920,
    height: typeof j.height === 'number' ? j.height : 1080,
    durationSeconds: typeof j.durationSeconds === 'number' ? j.durationSeconds : 0,
    tracks: Array.isArray(j.tracks) ? j.tracks : [],
    // EDL v2 project-level fields round-trip identically across ecosystems.
    captions: Array.isArray(j.captions) ? j.captions : [],
    captionStyle: j.captionStyle != null ? j.captionStyle : undefined,
    captionsEnabled: typeof j.captionsEnabled === 'boolean' ? j.captionsEnabled : true,
    audio: j.audio != null ? j.audio : undefined,
    markers: Array.isArray(j.markers) ? j.markers : undefined,
    // Part 07: a backend that doesn't echo a revision yields undefined and the
    // client falls back to legacy last-write-wins saves (never break embed).
    revision: typeof j.revision === 'number' && j.revision > 0 ? j.revision : undefined,
    createdAt: typeof j.createdAt === 'string' ? j.createdAt : new Date(0).toISOString(),
    updatedAt: typeof j.updatedAt === 'string' ? j.updatedAt : new Date(0).toISOString(),
  };
  return studioProjectSchema.parse(mapped);
}

function parseCreatvAsset(json: unknown): StudioAsset {
  const j = (json ?? {}) as Record<string, unknown>;
  const draftId = j.draftId ?? j.projectId;
  const mapped = {
    id: String(j.id ?? ''),
    projectId: String(draftId ?? ''),
    originalFileName: String(j.originalFileName ?? ''),
    s3KeyOriginal: String(j.s3KeyOriginal ?? ''),
    s3KeyProxy: j.s3KeyProxy != null ? String(j.s3KeyProxy) : undefined,
    thumbnailSpriteUrl: j.thumbnailSpriteUrl != null ? String(j.thumbnailSpriteUrl) : undefined,
    mediaKind:
      j.mediaKind === 'audio' ? 'audio' : j.mediaKind === 'lut' ? 'lut' : j.mediaKind === 'image' ? 'image' : 'video',
    durationSeconds: typeof j.durationSeconds === 'number' ? j.durationSeconds : 0,
    width: typeof j.width === 'number' ? j.width : undefined,
    height: typeof j.height === 'number' ? j.height : undefined,
    fps: typeof j.fps === 'number' ? j.fps : undefined,
    videoCodec: j.videoCodec != null ? String(j.videoCodec) : undefined,
    audioCodec: j.audioCodec != null ? String(j.audioCodec) : undefined,
    hasAudio: Boolean(j.hasAudio),
    sampleRate: typeof j.sampleRate === 'number' ? j.sampleRate : undefined,
    channels: typeof j.channels === 'number' ? j.channels : undefined,
    probeJson: j.probeJson ?? null,
    createdAt: typeof j.createdAt === 'string' ? j.createdAt : new Date(0).toISOString(),
    displayName: typeof j.displayName === 'string' && j.displayName ? j.displayName : undefined,
    folder: typeof j.folder === 'string' && j.folder ? j.folder : undefined,
    label: typeof j.label === 'string' && j.label ? j.label : undefined,
  };
  return studioAssetSchema.parse(mapped);
}

function parseCreatvVersion(json: unknown): StudioProjectVersion {
  const j = (json ?? {}) as Record<string, unknown>;
  const mapped = {
    id: String(j.id ?? ''),
    projectId: j.projectId != null ? String(j.projectId) : j.draftId != null ? String(j.draftId) : undefined,
    kind: j.kind === 'manual' ? ('manual' as const) : ('auto' as const),
    name: typeof j.name === 'string' && j.name ? j.name : undefined,
    revision: typeof j.revision === 'number' && j.revision > 0 ? j.revision : undefined,
    createdAt: typeof j.createdAt === 'string' ? j.createdAt : new Date(0).toISOString(),
  };
  return studioProjectVersionSchema.parse(mapped);
}

function parseCreatvJob(json: unknown): StudioJobProgress {
  const j = (json ?? {}) as Record<string, unknown>;
  const rawStatus = String(j.status ?? 'processing');
  const status: StudioJobProgress['status'] =
    rawStatus === 'completed'
      ? 'completed'
      : rawStatus === 'failed' || rawStatus === 'cancelled'
        ? 'failed'
        : rawStatus === 'pending'
          ? 'pending'
          : 'processing';
  const progress =
    typeof j.progress === 'number'
      ? j.progress
      : typeof j.progress_percent === 'number'
        ? (j.progress_percent as number)
        : 0;
  return {
    status,
    progress,
    resultUrl: typeof j.resultUrl === 'string' && j.resultUrl ? j.resultUrl : undefined,
    error: typeof j.error === 'string' && j.error ? j.error : undefined,
  };
}

// ---------------------------------------------------------------------------
// Module-level active backend — read by the pure (non-React) URL builders in
// previewEngine.ts. The provider keeps this in sync so the WebGL decoder pool,
// waveforms, and LUT loads hit the correct origin. Defaults to MM so the
// standalone site (and any code path that runs before a provider mounts) is
// unchanged.
// ---------------------------------------------------------------------------
let activeBackend: StudioBackend | null = null;
export function setActiveStudioBackend(backend: StudioBackend): void {
  activeBackend = backend;
}
export function getActiveStudioBackend(): StudioBackend {
  // Lazy default so the pure URL builders (previewEngine) work before any
  // provider mounts and on the standalone MM site.
  if (!activeBackend) activeBackend = createMmBackend();
  return activeBackend;
}
