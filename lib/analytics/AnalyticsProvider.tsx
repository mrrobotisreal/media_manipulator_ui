'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';

import { useAuth } from '@/lib/auth/AuthProvider';
import { initConsent } from '@/lib/consent';

import { setActivationIdentity } from './activationEvents';
import { recordLandingTouch } from './attribution';
import { analytics } from './client';
import { EngagementTracker } from './engagement';
import { initGlobalErrorHandlers } from './errors';
import { EVENTS, pageTypeFromPathname } from './events';
import { loadFineEngagement, type FineEngagementHandle } from './fineEngagementLoader';
import { initGA4Bridge } from './ga4';
import { onIdle } from './idle';
import { initWebVitals } from './webVitals';

/**
 * The single mount point for the analytics SDK.
 *
 * Mounted INSIDE AuthProvider and ONLY in the non-chromeless branch of
 * `app/providers.tsx`. Both constraints matter: inside AuthProvider so it can read the
 * tier and the sign-in state, and non-chromeless because `/embed/*` (the CreaTV iframe)
 * and `/dr/*` (the Double Raven portal) must remain 100% analytics-free — no SDK, no
 * consent UI, no GA4.
 *
 * Responsibilities:
 *   - start the client (outbox recovery, heartbeat, flush triggers)
 *   - resolve consent
 *   - page_view / page_leave on every route change
 *   - the engagement tracker that produces `active_ms`
 *   - identify on sign-in, reset on sign-out, tier into context
 *   - wire web vitals, global error handlers, and the GA4 bridge
 *   - MM170: section dwell, heatmap clicks and data-track interactions — a lazy chunk
 *     fetched after idle and only with analytics consent (./fineEngagementLoader.ts);
 *     its `section_dwell` rides the same page-leave path as `page_leave`
 */

/**
 * Dev QA harness (Phase 7E): the event inspector panel, lazy-loaded.
 *
 * The literal NODE_ENV check is the ENTIRE production story: bundlers evaluate
 * it at build time, the ternary collapses to `null`, and the `import()` —
 * along with devTools, devValidation, and zod's runtime — is dead-code
 * -eliminated. If the inspector chunk ever appears in `next build` output,
 * this guard is what broke.
 *
 * A conditionally-rendered lazy component next to {children} rather than a
 * portal: same visual result (the panel is position:fixed anyway), no portal
 * container management, and nothing for the React Compiler lint to object to.
 * AnalyticsProvider only mounts in the non-chromeless branch of
 * app/providers.tsx, so /embed/* and /dr/* never load any of this — the same
 * structural guarantee the rest of the SDK relies on.
 */
const DevEventInspector =
  process.env.NODE_ENV !== 'production'
    ? React.lazy(() => import('@/components/analytics/dev-event-inspector'))
    : null;

// MODULE scope, not refs: this provider lives inside the `[lang]` root layout, and a
// language switch REMOUNTS that layout (the param value is in the router tree key).
// Per-mount refs made every locale switch look like a fresh session entry — a second
// `page_view` with `is_initial: true` and a repeat `identify` — when it is an ordinary
// in-session navigation. "Initial" means first view of this PAGELOAD, so the flags
// must survive a remount and reset only on a real document load.
let initialViewSent = false;
let identifiedUid: string | null = null;


/**
 * Send one `page_leave` for the page a tracker measures: only the slice since that page's
 * previous leave (see EngagementTracker.takeLeave), nothing when the slice is empty. Every
 * leave path (route change, tab hidden / pagehide, provider unmount on a locale switch) goes
 * through here so none of them can report overlapping totals.
 */
function trackLeave(tracker: EngagementTracker, pathname: string | null): void {
  const reading = tracker.takeLeave();
  if (!reading) return;
  analytics.track(EVENTS.PAGE_LEAVE, reading, { pathname: pathname ?? undefined });
}

export function AnalyticsProvider({ children }: { children: React.ReactNode }) {
  // MM52: translator deployments mount no tracker of any kind (no client start,
  // no consent resolution, no GA4 bridge, no engagement tracker, no vitals).
  // The literal folds at build time, so production keeps exactly the tracker below.
  if (process.env.NEXT_PUBLIC_DEPLOY_ROLE === 'translator') return <>{children}</>;
  return <AnalyticsTracker>{children}</AnalyticsTracker>;
}

function AnalyticsTracker({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Tolerates null: this provider is only mounted inside AuthProvider today, but a
  // component that throws when its optional parent is absent is a trap for whoever moves
  // it next.
  const auth = useAuth();

  const trackerRef = React.useRef<EngagementTracker | null>(null);
  // The raw pathname the current tracker belongs to: page_leave is tracked after the
  // router has moved on, so it must name the page being left explicitly (MM145).
  const trackerPathRef = React.useRef<string | null>(null);
  // MM170: the fine-grained engagement handle (a no-op until its chunk has loaded).
  const fineRef = React.useRef<FineEngagementHandle | null>(null);
  // Gates the lazy inspector so its chunk loads on IDLE rather than at
  // hydration — the harness must never compete with the page for first paint,
  // even in dev.
  const [devToolsReady, setDevToolsReady] = React.useState(false);

  /* --- Start the client + resolve consent ------------------------------- */
  React.useEffect(() => {
    const stop = analytics.start();
    // Resolve consent immediately, not on idle: until it resolves nothing is captured, so
    // deferring it would deliberately discard the first seconds of every visit.
    void initConsent();

    const detachErrors = initGlobalErrorHandlers(analytics);
    const detachGA4 = initGA4Bridge(analytics);
    // Vitals are the one genuinely deferrable piece: their observers do real work and
    // nothing depends on them being attached in the first frame.
    const cancelIdle = onIdle(() => initWebVitals(analytics));
    const fine = loadFineEngagement(analytics);
    fineRef.current = fine;

    // Dev-only + idle + dynamic import: the QA harness (validation warner +
    // inspector controller). The literal guard is what dead-code-eliminates
    // all of it — including zod — from the production bundle.
    let detachDevTools: (() => void) | undefined;
    let cancelDevIdle: (() => void) | undefined;
    if (process.env.NODE_ENV !== 'production') {
      cancelDevIdle = onIdle(() => {
        import('./devTools')
          .then((mod) => {
            detachDevTools = mod.initDevTools(analytics);
            setDevToolsReady(true);
          })
          .catch(() => {
            // House rule: analytics (and its tooling) never throws.
          });
      });
    }

    return () => {
      cancelDevIdle?.();
      detachDevTools?.();
      cancelIdle();
      // Cleanups run in declaration order, so this one precedes the unmount page_leave
      // below: send the outgoing page's dwell here (a locale switch remounts the provider).
      fine.leave(trackerPathRef.current ?? undefined);
      fine.stop();
      if (fineRef.current === fine) fineRef.current = null;
      detachGA4();
      detachErrors();
      stop();
    };
  }, []);

  /* --- Tier into context ------------------------------------------------ */
  React.useEffect(() => {
    if (!auth) return;
    // Every event snapshots the tier, so this must be current BEFORE the page_view below
    // fires. Effect order within a component is declaration order, which is why this sits
    // above the route effect.
    analytics.setContext({ tier: auth.tier });
  }, [auth, auth?.tier]);

  /* --- identify / reset on auth state ---------------------------------- */
  React.useEffect(() => {
    if (!auth) return;
    const uid = auth.user?.uid ?? null;
    const created = Date.parse(auth.user?.metadata?.creationTime ?? '');
    setActivationIdentity({ uid, createdAtMs: Number.isFinite(created) ? created : null });

    if (uid && uid !== identifiedUid) {
      identifiedUid = uid;
      analytics.identify(uid, { tier: auth.tier });
      return;
    }
    if (!uid && identifiedUid) {
      identifiedUid = null;
      analytics.reset();
    }
  }, [auth, auth?.user?.uid, auth?.tier]);

  /* --- Route tracking: page_view + page_leave --------------------------- */
  React.useEffect(() => {
    if (!pathname) return;

    // Close out the previous page first. On the initial mount there is no previous page,
    // so this is a no-op.
    const previous = trackerRef.current;
    if (previous) {
      trackLeave(previous, trackerPathRef.current);
      fineRef.current?.leave(trackerPathRef.current ?? undefined);
      previous.stop();
      fineRef.current?.newPage();
    }

    // MM145: an attributed landing (utm_* or the merch QR `m=`) becomes the stored touch
    // that keeps attributing later pages for 30 days. A no-op without attribution.
    recordLandingTouch();

    const tracker = new EngagementTracker((pct) => analytics.track(EVENTS.SCROLL_DEPTH, { pct }));
    trackerRef.current = tracker;
    trackerPathRef.current = typeof window !== 'undefined' ? window.location.pathname : pathname;
    tracker.start();

    const sendPageView = () => {
      analytics.setContext({ page_type: pageTypeFromPathname(pathname) });
      analytics.track(EVENTS.PAGE_VIEW, {
        // The title is owned by the Next.js Metadata API, so it is only correct after the
        // route commits — which is why the non-initial fire waits a frame.
        page_title: typeof document !== 'undefined' ? document.title : undefined,
        is_initial: !initialViewSent,
      });
    };

    // Preserved from the previous implementation, and the reasoning still holds: the
    // FIRST page view fires synchronously so it is not lost if the visitor leaves
    // immediately, while subsequent ones wait a frame for the new document.title to be in
    // place. Firing the first one a frame late loses the bounce visits entirely.
    if (!initialViewSent) {
      initialViewSent = true;
      sendPageView();
      return () => undefined;
    }

    const raf = requestAnimationFrame(sendPageView);
    return () => cancelAnimationFrame(raf);
  }, [pathname]);

  /* --- page_leave on teardown ------------------------------------------ */
  React.useEffect(() => {
    if (typeof window === 'undefined') return;

    const flushLeave = () => {
      const tracker = trackerRef.current;
      if (!tracker) return;
      // A delta since the previous leave (EngagementTracker.takeLeave): N tab switches are N
      // non-overlapping slices, and the pagehide right after a hidden leave sends nothing.
      trackLeave(tracker, trackerPathRef.current);
      // MM170: the dwell since the last leave (it restarts, so a tab that is hidden and
      // shown again reports only the new time next).
      fineRef.current?.leave(trackerPathRef.current ?? undefined);
      // The client's own pagehide handler does the synchronous flush; this only has to
      // make sure the event is in the queue before it runs. Listener order within the same
      // event type is registration order, and the client registers first (its effect runs
      // above this one), so belt-and-braces: ask for a flush explicitly.
      analytics.flushSync();
    };

    const onPageHide = () => flushLeave();
    const onHidden = () => {
      if (document.visibilityState === 'hidden') flushLeave();
    };

    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, []);

  /* --- Close out the page on unmount ------------------------------------ */
  // A locale switch remounts this provider (see the module-scope note above), and in
  // that teardown neither the route effect (new instance, fresh refs) nor the pagehide
  // handler (no document unload) runs — so without this, every language switch silently
  // dropped the outgoing page's page_leave and its engagement numbers.
  React.useEffect(
    () => () => {
      const tracker = trackerRef.current;
      if (tracker) {
        trackLeave(tracker, trackerPathRef.current);
        tracker.stop();
      }
      trackerRef.current = null;
    },
    [],
  );

  return (
    <>
      {children}
      {DevEventInspector && devToolsReady ? (
        <React.Suspense fallback={null}>
          <DevEventInspector />
        </React.Suspense>
      ) : null}
    </>
  );
}

export default AnalyticsProvider;
