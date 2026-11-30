'use client';

import * as React from 'react';

/**
 * The tool a result came from, for the review composer's "Used: …" chip and the review's
 * `tool` field. `tool` is the page slug from content/toolPages.ts (the registry MM153's card
 * resolves names from); `name` is the page's localized display name, passed down from the
 * server-rendered tool page so the 600 KB registry never reaches a client chunk.
 */
export interface ReviewTool {
  tool: string | null;
  name: string | null;
}

export const NO_REVIEW_TOOL: ReviewTool = { tool: null, name: null };

export const ReviewToolContext = React.createContext<ReviewTool>(NO_REVIEW_TOOL);

export function useReviewTool(): ReviewTool {
  return React.useContext(ReviewToolContext);
}

/**
 * Puts a tool page's slug and localized name around its panel. A client component so the
 * server-rendered tool landing page can render it (it cannot render a context directly).
 */
export function ReviewToolProvider({ tool, name, children }: { tool: string; name: string; children: React.ReactNode }) {
  const value = React.useMemo(() => ({ tool, name }), [tool, name]);
  return <ReviewToolContext.Provider value={value}>{children}</ReviewToolContext.Provider>;
}
