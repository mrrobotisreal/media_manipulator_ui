/**
 * MM170: the only first-load piece of the fine-grained engagement SDK — a few hundred
 * bytes that decide WHEN to fetch the real chunk (./fineEngagement.ts):
 *
 *   after the browser is idle AND while analytics consent is `granted`.
 *
 * A visitor who has not answered, or declined, never downloads it; one who accepts later
 * gets it after the next idle. A withdrawal stops its listeners at once (the client
 * would drop the events anyway). Translator deployments never load it.
 */
import { getConsentDetails, onConsentDetailsChange } from '@/lib/consent';

import type { AnalyticsClient } from './client';
import type { FineEngagement, FineEngagementOptions } from './fineEngagement';
import { onIdle } from './idle';

export interface FineEngagementHandle extends FineEngagement {
  /** Whether the chunk is loaded and running (for tests and the dev inspector). */
  active(): boolean;
}

export interface LoadFineEngagementOptions extends FineEngagementOptions {
  /** The consent rule; the site's default is the live analytics decision. */
  allowed?: () => boolean;
  /**
   * The chromeless editors have no AnalyticsProvider: the handle then sends the dwell
   * itself at pagehide / tab hide and flushes, exactly like the provider's page_leave.
   */
  leaveOnHide?: boolean;
}

const granted = () => {
  try {
    return getConsentDetails().analytics === 'granted';
  } catch {
    return false;
  }
};

export function loadFineEngagement(
  client: Pick<AnalyticsClient, 'track' | 'flushSync'>,
  options: LoadFineEngagementOptions = {},
): FineEngagementHandle {
  const allowed = options.allowed ?? granted;
  let instance: FineEngagement | null = null;
  let loading = false;
  let stopped = false;
  let cancelIdle: (() => void) | null = null;
  const detach: Array<() => void> = [];

  const load = () => {
    if (instance || loading || stopped || process.env.NEXT_PUBLIC_DEPLOY_ROLE === 'translator') return;
    cancelIdle?.();
    cancelIdle = onIdle(() => {
      cancelIdle = null;
      if (!allowed() || stopped) return;
      loading = true;
      import('./fineEngagement')
        .then((mod) => {
          loading = false;
          if (stopped || !allowed()) return;
          instance = mod.startFineEngagement(client, options);
        })
        .catch(() => {
          // A blocked chunk leaves fine engagement off; nothing else is affected.
          loading = false;
        });
    });
  };

  detach.push(
    onConsentDetailsChange((details) => {
      if (details.analytics === 'granted') load();
      else if (instance) {
        instance.stop();
        instance = null;
      }
    }),
  );
  if (allowed()) load();

  const handle: FineEngagementHandle = {
    leave: (pathname) => instance?.leave(pathname),
    newPage: () => instance?.newPage(),
    active: () => instance !== null,
    stop: () => {
      stopped = true;
      cancelIdle?.();
      instance?.stop();
      instance = null;
      detach.forEach((d) => d());
      detach.length = 0;
    },
  };

  if (options.leaveOnHide && typeof window !== 'undefined') {
    const flush = () => {
      if (!instance) return;
      instance.leave();
      client.flushSync();
    };
    const onHidden = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHidden);
    detach.push(() => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHidden);
    });
  }
  return handle;
}
