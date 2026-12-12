import { getBrowserI18n } from '@/i18n';

/**
 * MM237: a job the API was running when it restarted (a deploy, a crash). The API
 * fails it with `errorCode: "interrupted_by_restart"` and gives back every AI job
 * or everyday job it spent. Its `error` is an English sentence for clients that
 * predate the code; this module swaps it for the visitor's language wherever a
 * job snapshot is read, so every tool panel that prints `job.error` shows it.
 */
export const INTERRUPTED_BY_RESTART = 'interrupted_by_restart';

/** i18n key (namespace `error`) of the restart message. */
export const INTERRUPTED_BY_RESTART_KEY = 'error:conversion.interruptedByRestart';

type Translate = (key: string) => string;

const browserT: Translate = (key) => getBrowserI18n().t(key);

/** The message to show for a failed job: translated for a known code, else the API's text. */
export function jobFailureMessage(
  job: { errorCode?: unknown; error?: unknown },
  t: Translate = browserT,
): string | undefined {
  if (job.errorCode === INTERRUPTED_BY_RESTART) {
    const msg = t(INTERRUPTED_BY_RESTART_KEY);
    if (msg && msg !== INTERRUPTED_BY_RESTART_KEY && msg !== 'conversion.interruptedByRestart') return msg;
  }
  return typeof job.error === 'string' ? job.error : undefined;
}
