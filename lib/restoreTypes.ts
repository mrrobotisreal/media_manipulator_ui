// TS mirrors of the AI Video Restoration API contract:
// GET /video-restore/capabilities + POST /video-restore/start. Job progress
// flows through the shared /job/:jobId machinery (see useTranscodeJobStatus).

export type RestoreModelId =
  | 'realesrgan'
  | 'swinir'
  | 'hat'
  | 'basicvsrpp'
  | 'rvrt'
  | 'vrt';

/**
 * Group A ('frame') enhancers process every extracted frame — their results
 * include both the enhanced frames (optional) and the stitched MP4. Group B
 * ('video') models operate on the sequence natively and produce MP4 only.
 */
export type RestoreModelGroup = 'frame' | 'video';

export interface RestoreModelInfo {
  id: RestoreModelId;
  group: RestoreModelGroup;
  displayName: string;
  scales: number[];
  available: boolean;
  /** User-safe reason when available is false. */
  reason?: string;
  estSecondsPerFrame: number;
}

/**
 * MM236: the long-video mode (one model over a longer stretch, on plans that include it).
 * `offered` is false when no public plan has it (the switch is hidden); `allowed` is whether
 * THIS caller's plan has it (otherwise the switch is shown locked with its upgrade line).
 * When not allowed, `maxSeconds` is the best public plan's limit, for that line.
 */
export interface RestoreLongCapabilities {
  offered: boolean;
  allowed: boolean;
  maxSeconds: number;
  maxFrames: number;
  models: RestoreModelId[];
  maxSourceWidth: number;
  maxSourceHeight: number;
}

export type RestoreMode = 'compare' | 'long';

export interface RestoreCapabilities {
  enabled: boolean;
  /** The comparison clip limit for the caller's plan (MM236; one deployment value before). */
  maxClipSeconds: number;
  recommendedClipSeconds: number;
  maxFrames: number;
  maxSourceWidth: number;
  maxSourceHeight: number;
  maxUploadSizeBytes: number;
  resultLinkTtlSeconds: number;
  models: RestoreModelInfo[];
  /** MM236: one AI job per started stretch of this many seconds. Absent on older APIs (= one job a run). */
  aiJobSeconds?: number;
  /** MM236: frames per part; enhanced frames are only kept for a one-part run. Absent on older APIs. */
  chunkFrames?: number;
  /** MM236: absent on older APIs (no long mode). */
  long?: RestoreLongCapabilities;
}

export interface RestoreStartRequest {
  s3Key: string;
  fileName: string;
  fileSizeBytes: number;
  clipStartSeconds: number;
  clipEndSeconds: number;
  models: RestoreModelId[];
  /** 0 = auto (≤540p source → 4x, else 2x), or explicit 2 / 4. */
  scale: number;
  includeFrames: boolean;
  sessionId?: string;
  /** MM236: absent = compare. */
  mode?: RestoreMode;
}

export interface RestoreStartResponse {
  jobId: string;
}

export type RestoreUploadPhase =
  | 'idle'
  | 'requesting-url'
  | 'uploading-to-s3'
  | 'starting'
  | 'processing';

// GET /video-restore/:jobId/results (MM05, internal/models/restore.go RestoreResultsResponse).
// Failed models carry `error` and omit the file fields; width/height/fileName/sizeBytes/mime
// are present only on completed models.
export interface RestoreResultOriginal {
  /** Always "original". */
  id: string;
  label: string;
  width: number;
  height: number;
  fileName: string;
  sizeBytes: number;
  mime: string;
}

export interface RestoreResultModel {
  id: string;
  group: RestoreModelGroup;
  status: 'completed' | 'failed';
  durationSeconds: number;
  width?: number;
  height?: number;
  fileName?: string;
  sizeBytes?: number;
  mime?: string;
  note?: string;
  error?: string;
}

export interface RestoreResultsResponse {
  jobId: string;
  original: RestoreResultOriginal;
  models: RestoreResultModel[];
}
