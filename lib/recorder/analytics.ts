/** recorder_started / recorder_completed properties (MM203 decision 10). Buckets only. */
import { fileSizeBucket, recorderLengthBucket } from '@/lib/analytics/buckets';
import type { RecorderCompletedProps, RecorderStartedProps } from '@/lib/analytics/events';
import type { Recording, RecorderAudio, RecorderMode, RecorderSurface } from './types';

/** The tool funnel slug each surface reports under. */
export function recorderToolSlug(surface: RecorderSurface): string {
  return surface === 'darkroom' ? 'content-studio' : 'recorder';
}

export function startedProps(mode: RecorderMode, surface: RecorderSurface, audio: RecorderAudio): RecorderStartedProps {
  return { mode, surface, audio };
}

export function completedProps(r: Recording, surface: RecorderSurface): RecorderCompletedProps {
  return {
    mode: r.mode,
    surface,
    length_bucket: recorderLengthBucket(r.durationSec),
    size_bucket: fileSizeBucket(r.file.size),
    container: r.container,
    stopped_by: r.stoppedBy,
    finalize: r.finalize,
  };
}
