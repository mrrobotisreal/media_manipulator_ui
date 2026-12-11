'use client';

/**
 * MM208/MM209: keep this Darkroom tab linked to the AI app connector while `on` (the API has the
 * connector for this account, an app is connected, a project is open, not the CreaTV embed, and
 * the user has not pressed Stop). The link reads and writes the real Darkroom store at call time,
 * never during render. Each answered tool call goes to the banner's activity list and to
 * `connector_call` (tool, group and outcome only).
 */
import * as React from 'react';

import { analytics, EVENTS } from '@/lib/analytics';
import { useStudioStore } from '@/lib/studioStore';
import { useConnectorActivity } from './activity';
import { runConnectorLink, type ConnectorLinkState } from './link';

/**
 * `epoch` restarts the link ("Link this tab", or letting apps work here again after Stop). The
 * state also goes to the activity store, where the banner and Stop read it.
 */
export function useConnectorLink(projectId: string, on: boolean, captionWordEdit: boolean, epoch = 0): ConnectorLinkState | null {
  const [state, setLocal] = React.useState<ConnectorLinkState | null>(null);
  const setState = React.useCallback((s: ConnectorLinkState | null) => {
    setLocal(s);
    useConnectorActivity.getState().setLink(s);
  }, []);
  const wordEdit = React.useRef(captionWordEdit);
  React.useEffect(() => {
    wordEdit.current = captionWordEdit;
  }, [captionWordEdit]);

  React.useEffect(() => {
    if (!on) return;
    const ac = new AbortController();
    const activity = useConnectorActivity.getState();
    void runConnectorLink({
      projectId,
      store: useStudioStore,
      signal: ac.signal,
      captionWordEdit: () => wordEdit.current,
      stopped: () => useConnectorActivity.getState().stopState !== 'none',
      projectName: () => useStudioStore.getState().project?.name ?? '',
      onState: setState,
      onPlan: ({ title, steps, app }) => activity.setPlan({ title, steps }, app),
      onCall: ({ tool, group, app, outcome, label, touched, after }) => {
        analytics.track(EVENTS.CONNECTOR_CALL, { tool, group, outcome });
        useConnectorActivity.getState().record({ tool, group, outcome, label, after: outcome === 'ok' ? after : undefined }, app);
        if (touched?.length) useConnectorActivity.getState().highlight(touched);
      },
    });
    return () => {
      ac.abort();
      setState(null);
    };
  }, [projectId, on, epoch, setState]);

  return on ? state : null;
}
