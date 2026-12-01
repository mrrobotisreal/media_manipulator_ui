/**
 * MM170: the fine-grained engagement chunk — section dwell, heatmap clicks and
 * `data-track` interactions (design FINE_GRAINED_ANALYTICS.md §4, ticket MM170).
 *
 * LAZY BY CONSTRUCTION. Nothing in a first load imports this module statically: the
 * site's AnalyticsProvider and the chromeless editors reach it through `import()` after
 * the browser is idle AND analytics consent is `granted` (./fineEngagementLoader.ts). So a
 * visitor who has not consented never downloads it, and nobody's first load pays for it.
 *
 * What it listens to (all passive, all delegated on `document`, capture phase so an
 * element's `data-track-*` attributes are read BEFORE its own handler re-renders them):
 *   - pointerdown/pointerup → `heatmap_click` (primary button, drags > 8 px ignored,
 *     rage = 3 clicks in 600 ms inside 24 px; sampled per page view: 100% outside the
 *     editors, 25% inside them);
 *   - click → `ui_interaction` for `[data-track]` (unless `data-track-via` says a catalog
 *     product event already records it);
 *   - toggle (details), play/pause (audio/video) → `ui_interaction`;
 *   - a SectionDwellTracker, whose snapshot the caller takes at every page leave.
 *
 * Never on `/embed/*` or `/dr/*`, never text content, never an input value.
 */
import { stripLocalePrefix } from '@/i18n/locales';

import type { AnalyticsClient } from './client';
import { EVENTS, type InteractionAction, type TrackOptions } from './events';
import {
  DRAG_PX,
  EDITOR_SAMPLE_RATE,
  LABEL_RE,
  RageDetector,
  clamp01,
  clickAction,
  coveredByProductEvent,
  heatmapLabel,
  inEditor,
  isUntrackedPath,
  nearestSection,
  nearestTracked,
  sectionIdOf,
  trackValue,
  viewportBucket,
} from './engagementRules';
import { SectionDwellTracker } from './sectionDwell';

type Sink = Pick<AnalyticsClient, 'track'>;

export interface FineEngagement {
  /** Send the page being left's `section_dwell` (if any time accrued) under `pathname`. */
  leave(pathname?: string): void;
  /** A new page view: fresh dwell, a fresh sampling draw, a rescan for sections. */
  newPage(): void;
  stop(): void;
}

export interface FineEngagementOptions {
  /** Per-call context for every event (the editors pass their tool_slug / feature). */
  trackOptions?: () => TrackOptions | undefined;
  /** For tests: the random draw for the per-page-view editor sampling. */
  random?: () => number;
  now?: () => number;
}

function currentPath(): string {
  try {
    return stripLocalePrefix(window.location.pathname || '/');
  } catch {
    return '/';
  }
}

export function startFineEngagement(client: Sink, options: FineEngagementOptions = {}): FineEngagement {
  const random = options.random ?? Math.random;
  const now = options.now ?? (() => Date.now());
  const opts = () => options.trackOptions?.();
  const dwell = new SectionDwellTracker(now);
  const rage = new RageDetector();
  let editorDraw = random();
  let down: { x: number; y: number; id: number } | null = null;
  const detach: Array<() => void> = [];

  const untracked = () => isUntrackedPath(currentPath());

  const interaction = (el: Element, action: InteractionAction, value?: string) => {
    if (untracked() || coveredByProductEvent(el, action)) return;
    const name = el.getAttribute('data-track');
    if (!name || !LABEL_RE.test(name)) return;
    client.track(EVENTS.UI_INTERACTION, value ? { name, action, value } : { name, action }, opts());
  };

  const onPointerDown = (e: PointerEvent) => {
    down = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null;
  };

  const onPointerUp = (e: PointerEvent) => {
    try {
      const start = down;
      down = null;
      if (!start || start.id !== e.pointerId || e.button !== 0 || !e.isPrimary) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > DRAG_PX) return;
      if (untracked()) return;
      const target = e.target instanceof Element ? e.target : null;
      const isRage = rage.hit(now(), e.clientX, e.clientY);
      // Per page view: every click outside the editors, 25% of page views inside them.
      if (inEditor(target, currentPath()) && editorDraw >= EDITOR_SAMPLE_RATE) return;
      const sectionEl = nearestSection(target);
      let section = 'body';
      let x = 0;
      let y = 0;
      const box = sectionEl ?? document.documentElement;
      const r = box.getBoundingClientRect();
      if (sectionEl) {
        section = sectionIdOf(sectionEl) as string;
        x = r.width > 0 ? (e.clientX - r.left) / r.width : 0;
        y = r.height > 0 ? (e.clientY - r.top) / r.height : 0;
      } else {
        // `body`: the position on the whole document, so it survives scrolling too.
        const w = Math.max(document.documentElement.scrollWidth, 1);
        const h = Math.max(document.documentElement.scrollHeight, 1);
        x = (e.clientX + window.scrollX) / w;
        y = (e.clientY + window.scrollY) / h;
      }
      client.track(
        EVENTS.HEATMAP_CLICK,
        {
          section,
          x: clamp01(x),
          y: clamp01(y),
          viewport_bucket: viewportBucket(window.innerWidth),
          label: heatmapLabel(target),
          ...(isRage ? { rage: true } : {}),
        },
        opts(),
      );
    } catch {
      // Analytics never throws into the page.
    }
  };

  const onClick = (e: MouseEvent) => {
    try {
      const target = e.target instanceof Element ? e.target : null;
      const tracked = nearestTracked(target);
      if (!tracked) return;
      // <details> report through `toggle`, media through play/pause.
      if (tracked.tagName === 'DETAILS' || tracked.tagName === 'AUDIO' || tracked.tagName === 'VIDEO') return;
      const action = clickAction(tracked);
      interaction(tracked, action, trackValue(tracked));
    } catch {
      // ignore
    }
  };

  const onToggle = (e: Event) => {
    try {
      const el = e.target;
      if (!(el instanceof HTMLDetailsElement) || !el.hasAttribute('data-track')) return;
      interaction(el, 'toggle', el.open ? 'open' : 'closed');
    } catch {
      // ignore
    }
  };

  const onMedia = (e: Event) => {
    try {
      const el = e.target;
      if (!(el instanceof HTMLMediaElement) || !el.hasAttribute('data-track')) return;
      interaction(el, e.type === 'play' ? 'play' : 'pause', trackValue(el));
    } catch {
      // ignore
    }
  };

  const on = <K extends keyof DocumentEventMap>(name: K, fn: (e: DocumentEventMap[K]) => void) => {
    document.addEventListener(name, fn as EventListener, { capture: true, passive: true });
    detach.push(() => document.removeEventListener(name, fn as EventListener, { capture: true }));
  };
  on('pointerdown', onPointerDown);
  on('pointerup', onPointerUp);
  on('click', onClick);
  on('toggle', onToggle);
  on('play', onMedia);
  on('pause', onMedia);
  dwell.start();

  return {
    leave(pathname) {
      try {
        const props = dwell.takeSnapshot();
        if (!props) return;
        const page = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : undefined);
        if (page && isUntrackedPath(stripLocalePrefix(page))) return;
        client.track(EVENTS.SECTION_DWELL, props, { ...opts(), ...(page ? { pathname: page } : {}) });
      } catch {
        // ignore
      }
    },
    newPage() {
      editorDraw = random();
      rage.reset();
      dwell.newPage();
    },
    stop() {
      dwell.stop();
      detach.forEach((d) => d());
      detach.length = 0;
    },
  };
}
