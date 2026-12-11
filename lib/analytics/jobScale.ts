/**
 * MM195: the `scale` (2 | 4 | 8) of an AI image upscale job, so `job_started`, `job_completed`
 * and `job_failed` all carry it (catalog: EVENT_CATALOG.md, the three job rows). The same shape
 * as jobStems: one job id, one number, consumed with the terminal event.
 */

export type ScaleProp = 2 | 4 | 8;

const scaleByJob = new Map<string, ScaleProp>();

/**
 * The `scale` prop of a job's options, or nothing when the job is not an AI upscale. An upscale
 * that sends no size runs at the API's default, 4.
 */
export function scalePropOf(options: unknown): { scale: ScaleProp } | Record<string, never> {
  const ai = (options as { ai?: { operation?: unknown; upscaleScale?: unknown } } | null | undefined)?.ai;
  if (ai?.operation !== 'ai_upscale') return {};
  const n = ai.upscaleScale ?? 4;
  return n === 2 || n === 4 || n === 8 ? { scale: n } : {};
}

/** Remember a started job's size for its terminal event. */
export function noteJobScale(jobId: string, options: unknown): void {
  const prop = scalePropOf(options);
  if (jobId && 'scale' in prop) scaleByJob.set(jobId, prop.scale);
}

/** Read and forget a job's size (the terminal event). */
export function takeJobScale(jobId: string): { scale: ScaleProp } | Record<string, never> {
  const n = scaleByJob.get(jobId);
  scaleByJob.delete(jobId);
  return n ? { scale: n } : {};
}

/** For tests. */
export function resetJobScaleForTests(): void {
  scaleByJob.clear();
}
