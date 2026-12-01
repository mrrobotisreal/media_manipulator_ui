import type { Metadata } from 'next';

import { ToolFeedbackPreview } from './preview';

/**
 * LOCAL PREVIEW ONLY (MM166). `.dev.tsx` is a page extension only under `next dev`
 * (next.config.ts `PAGE_EXTENSIONS`), so this route does not exist in a production build.
 *
 * Renders the tool feedback surfaces for screenshots: a real ResultPanel (AI image family) with
 * the thumbs line, a failed job's "Tell us what happened", and the "Send feedback" sheet. The
 * API answers come from the screenshot script's route mocks (`/api/feedback/*`, `/api/download/*`).
 */
export const metadata: Metadata = { title: 'Tool feedback preview', robots: { index: false, follow: false } };

export default function ToolFeedbackPreviewPage() {
  return (
    <div className="container mx-auto max-w-[900px] px-4 py-10">
      <p className="mb-6 text-sm text-muted-foreground">Local preview of MM166 tool feedback. Not a production route.</p>
      <ToolFeedbackPreview />
    </div>
  );
}
