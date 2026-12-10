'use client';

/**
 * MM208: keep this Darkroom tab linked to the AI app connector while `on` (the API has the
 * connector for this account, an app is connected, a project is open, not the CreaTV embed). The
 * link reads and writes the real Darkroom store at call time, never during render, and reports
 * each answered tool call as `connector_call` (tool and outcome only).
 */
import * as React from 'react';

import { analytics, EVENTS } from '@/lib/analytics';
import { useStudioStore } from '@/lib/studioStore';
import { runConnectorLink, type ConnectorLinkState } from './link';

/** `epoch` restarts the link ("Link this tab" after another tab took the project over). */
export function useConnectorLink(projectId: string, on: boolean, captionWordEdit: boolean, epoch = 0): ConnectorLinkState | null {
  const [state, setState] = React.useState<ConnectorLinkState | null>(null);
  const wordEdit = React.useRef(captionWordEdit);
  React.useEffect(() => {
    wordEdit.current = captionWordEdit;
  }, [captionWordEdit]);

  React.useEffect(() => {
    if (!on) return;
    const ac = new AbortController();
    void runConnectorLink({
      projectId,
      store: useStudioStore,
      signal: ac.signal,
      captionWordEdit: () => wordEdit.current,
      onState: setState,
      onCall: ({ tool, outcome }) => analytics.track(EVENTS.CONNECTOR_CALL, { tool, outcome }),
    });
    return () => {
      ac.abort();
      setState(null);
    };
  }, [projectId, on, epoch]);

  return on ? state : null;
}
