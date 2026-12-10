/**
 * MM201: the `stems` count (2 | 4 | 6) of a vocal remover "Split into stems" job, so
 * `job_started`, `job_completed` and `job_failed` all carry it (catalog: EVENT_CATALOG.md, the
 * three job rows). Kept beside jobTimings rather than inside it: one job id, one number,
 * consumed with the terminal event. Only the count is ever sent, never a stem file name.
 */

export type StemsProp = 2 | 4 | 6;

const stemsByJob = new Map<string, StemsProp>();

/** The `stems` prop of a job's options, or undefined when the job is not a stem split. */
export function stemsPropOf(options: unknown): { stems: StemsProp } | Record<string, never> {
  const ai = (options as { ai?: { operation?: unknown; stems?: unknown } } | null | undefined)?.ai;
  if (ai?.operation !== 'split_stems') return {};
  const n = ai.stems;
  return n === 2 || n === 4 || n === 6 ? { stems: n } : {};
}

/** Remember a started job's count for its terminal event. */
export function noteJobStems(jobId: string, options: unknown): void {
  const prop = stemsPropOf(options);
  if (jobId && 'stems' in prop) stemsByJob.set(jobId, prop.stems);
}

/** Read and forget a job's count (the terminal event). */
export function takeJobStems(jobId: string): { stems: StemsProp } | Record<string, never> {
  const n = stemsByJob.get(jobId);
  stemsByJob.delete(jobId);
  return n ? { stems: n } : {};
}

/** For tests. */
export function resetJobStemsForTests(): void {
  stemsByJob.clear();
}
