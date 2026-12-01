'use client';

import * as React from 'react';

import { FailedJobFeedback } from '@/components/feedback/failed-job-feedback';
import { SendFeedbackSheet } from '@/components/feedback/send-feedback-sheet';
import { ResultPanel } from '@/components/results/result-panel';
import { describe as describeResult } from '@/lib/results/describe';
import { ReviewToolContext } from '@/lib/reviews/toolContext';

/** MM166 local preview (see page.dev.tsx). Imported only by the dev-only page. */
export function ToolFeedbackPreview() {
  const [sheet, setSheet] = React.useState(false);
  const descriptor = React.useMemo(
    () => describeResult({ job: { id: 'preview-job-ok', resultFileName: 'portrait-cutout.png', resultSizeBytes: 482_113 }, mode: 'convert' }),
    [],
  );
  return (
    <ReviewToolContext.Provider value={{ tool: 'remove-background-from-image', name: 'Remove background' }}>
      <div className="grid gap-10">
        <section data-testid="preview-result">
          <ResultPanel descriptor={descriptor} surface="tool_page" recordHistory={false} metadataStrip={false} onRunAnother={() => undefined} />
        </section>
        <section data-testid="preview-failed" className="space-y-2">
          <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive">
            Conversion failed. Try again, or open the full converter for more options.
          </div>
          <FailedJobFeedback jobId="preview-job-failed" tool="remove-background-from-image" />
        </section>
        <button type="button" data-testid="preview-open-sheet" onClick={() => setSheet(true)} className="w-fit text-sm underline">
          Open the Send feedback sheet
        </button>
        <SendFeedbackSheet open={sheet} onOpenChange={setSheet} entry="footer" />
      </div>
    </ReviewToolContext.Provider>
  );
}
