/**
 * MM209 decision 3: Stop on Darkroom's AI app banner (or in the AI app popover) ends every
 * connected app's access to this tab at once.
 *
 * The order matters. The tab refuses every command from the moment of the press ('stopping'),
 * then asks the API to end the link while the link is still open, so the API marks it stopped and
 * later calls tell the app that the user pressed Stop. Only then is the link closed for good
 * ('stopped'): closing it first would make the API forget it, and the app would hear "open the
 * project in Darkroom" instead. If the request fails, the link is closed anyway; the app then
 * finds no tab, which also ends its access.
 */
import { analytics, EVENTS } from '@/lib/analytics';
import { callsBucket, useConnectorActivity } from './activity';
import { stopConnectorLink } from './api';

export async function stopConnectorAccess(): Promise<void> {
  const a = useConnectorActivity.getState();
  if (a.stopState !== 'none') return;
  a.setStopState('stopping');
  analytics.track(EVENTS.CONNECTOR_STOPPED, { app: a.app ?? 'other', calls_bucket: callsBucket(a.calls) });
  if (a.linkId) await stopConnectorLink(a.linkId).catch(() => false);
  useConnectorActivity.getState().setStopState('stopped');
}
