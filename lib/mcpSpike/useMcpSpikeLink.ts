'use client';

/**
 * MM184: keep this Darkroom tab linked to the agent spike while `on` (an operator, the API has the
 * spike, a project is open, not the CreaTV embed). The link reads and writes the real Darkroom
 * store at call time, never during render.
 */
import * as React from 'react';

import { useStudioStore } from '@/lib/studioStore';
import { runMcpSpikeLink, type McpSpikeLinkState } from './link';

/** `epoch` restarts the link ("Link this tab" after another tab took the project over). */
export function useMcpSpikeLink(projectId: string, on: boolean, captionWordEdit: boolean, epoch = 0): McpSpikeLinkState | null {
  const [state, setState] = React.useState<McpSpikeLinkState | null>(null);
  const wordEdit = React.useRef(captionWordEdit);
  React.useEffect(() => {
    wordEdit.current = captionWordEdit;
  }, [captionWordEdit]);

  React.useEffect(() => {
    if (!on) return;
    const ac = new AbortController();
    void runMcpSpikeLink({
      projectId,
      store: useStudioStore,
      signal: ac.signal,
      captionWordEdit: () => wordEdit.current,
      onState: setState,
    });
    return () => {
      ac.abort();
      setState(null);
    };
  }, [projectId, on, epoch]);

  return on ? state : null;
}
