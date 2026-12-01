/**
 * MM172: the `?heatmap=1` helper — the measuring half, loaded only inside the admin's framed
 * preview (components/heatmap-helper.tsx imports it on demand, so no visitor ever downloads
 * it). It tells the parent where every `[data-section]` box is, in DOCUMENT coordinates, so
 * the admin can lay each section's click cells over the live layout:
 *
 *   {type: 'mm-heatmap-sections', rects: [{id, x, y, w, h}], docHeight, viewportWidth}
 *
 * Posted with the parent's exact origin as targetOrigin, and only to an allowed origin
 * (lib/heatmapPreview.ts): on start, on load, on resize, after a debounced scroll or DOM
 * mutation, and whenever the parent pings (`{type: 'mm-heatmap-ping'}`, checked against
 * `event.origin` and `event.source`). Ids follow the SDK's own rule (engagementRules
 * SECTION_ID_RE), so the boxes are exactly the sections clicks are recorded against.
 */
import { SECTION_ID_RE } from '@/lib/analytics/engagementRules';

import { isAllowedParentOrigin } from './heatmapPreview';

export const SECTIONS_MESSAGE = 'mm-heatmap-sections';
export const PING_MESSAGE = 'mm-heatmap-ping';
const MAX_RECTS = 200;
const DEBOUNCE_MS = 250;

export interface SectionRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const round = (n: number) => Math.round(n * 10) / 10;

/** Every valid `[data-section]` box in document coordinates, document order, capped. */
export function measureSections(doc: Document = document, win: Window = window): SectionRect[] {
  const out: SectionRect[] = [];
  for (const el of Array.from(doc.querySelectorAll('[data-section]'))) {
    const id = el.getAttribute('data-section') ?? '';
    if (!SECTION_ID_RE.test(id)) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    out.push({ id, x: round(r.left + win.scrollX), y: round(r.top + win.scrollY), w: round(r.width), h: round(r.height) });
    if (out.length >= MAX_RECTS) break;
  }
  return out;
}

/** The parent's origin, or '' when it cannot be known. */
function parentOrigin(): string {
  try {
    const ancestors = window.location.ancestorOrigins;
    if (ancestors && ancestors.length > 0) return ancestors[0];
  } catch {
    // Not supported (Firefox): fall back to the referrer below.
  }
  try {
    return document.referrer ? new URL(document.referrer).origin : '';
  } catch {
    return '';
  }
}

/** Start answering the parent. Returns a stop function. */
export function startHeatmapHelper(): () => void {
  const target = parentOrigin();
  if (!isAllowedParentOrigin(target)) return () => undefined;

  const post = () => {
    try {
      const root = document.documentElement;
      window.parent.postMessage(
        {
          type: SECTIONS_MESSAGE,
          rects: measureSections(),
          docHeight: Math.max(root.scrollHeight, document.body?.scrollHeight ?? 0),
          viewportWidth: window.innerWidth,
        },
        target,
      );
    } catch {
      // The parent went away; nothing to do.
    }
  };

  let timer: ReturnType<typeof setTimeout> | null = null;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(post, DEBOUNCE_MS);
  };

  const onMessage = (e: MessageEvent) => {
    if (e.source !== window.parent || !isAllowedParentOrigin(e.origin)) return;
    const data = e.data as { type?: unknown } | null;
    if (data && data.type === PING_MESSAGE) post();
  };

  const observer = new MutationObserver(schedule);
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-section', 'class', 'style'] });
  window.addEventListener('message', onMessage);
  window.addEventListener('resize', schedule);
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('load', post);
  post();

  return () => {
    if (timer) clearTimeout(timer);
    observer.disconnect();
    window.removeEventListener('message', onMessage);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('load', post);
  };
}
