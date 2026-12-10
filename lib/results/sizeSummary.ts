/**
 * MM182: the result header's size line, "48.2 MB to 12.1 MB, 75% smaller".
 *
 * Pure: which message to show for an original size (known only while the page still holds
 * the uploaded file) and a result size (the job's `resultSizeBytes`, else the bytes of the
 * result blob the page already loaded). The panel formats the numbers with the locale's size
 * and number formatters and looks the key up under `resultPanel.sizeSummary`.
 *
 * Rules (ticket MM182, decisions 2 and 3):
 *   - no result size: nothing at all;
 *   - no original size (history, shared results): the result size only;
 *   - a compress task leads with the saving ("75% smaller", emphasised); every other task
 *     shows the two sizes plainly;
 *   - a larger result says so on every task, and a compress task adds the lower-quality hint;
 *   - a saving is never negative or zero: under 1% saved is the plain two sizes, plus the
 *     lower-quality hint on a compress task.
 */

export type SizeSummaryKey = 'sizes' | 'smaller' | 'larger';

export type SizeSummary =
  | { key: 'resultOnly'; after: number }
  | {
      key: SizeSummaryKey;
      before: number;
      after: number;
      /** Whole percent saved; only on `smaller`, always 1 or more. */
      savedPercent?: number;
      /** Accent the line: a compress task that saved something. */
      emphasis: boolean;
      /** Add "Try a lower quality setting": a compress task that saved nothing. */
      lowerQualityHint: boolean;
    };

const usable = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/**
 * MM185: the target line beside the size line, "Target 10 MB, result 9.6 MB". Only when the job
 * was asked to fit a size and the result size is known. `met` is false only if a result somehow
 * came back over the target (the API fails those jobs, so it should never be seen).
 */
export function summarizeTarget(input: { target?: number; after?: number }): { target: number; after: number; met: boolean } | null {
  const { target, after } = input;
  if (!usable(target) || !usable(after)) return null;
  return { target, after, met: after <= target };
}

export function summarizeSize(input: {
  before?: number;
  after?: number;
  /** The job's purpose is a smaller file (compress video / image). */
  compression?: boolean;
}): SizeSummary | null {
  const { before, after } = input;
  const compression = input.compression === true;
  if (!usable(after)) return null;
  if (!usable(before)) return { key: 'resultOnly', after };
  if (after > before) {
    return { key: 'larger', before, after, emphasis: false, lowerQualityHint: compression };
  }
  const savedPercent = Math.round(((before - after) / before) * 100);
  if (savedPercent >= 1) {
    return compression
      ? { key: 'smaller', before, after, savedPercent, emphasis: true, lowerQualityHint: false }
      : { key: 'sizes', before, after, emphasis: false, lowerQualityHint: false };
  }
  return { key: 'sizes', before, after, emphasis: false, lowerQualityHint: compression };
}
