/**
 * MM170: the pure rules behind `section_dwell`, `heatmap_click` and `ui_interaction`.
 *
 * Every value these produce is checked by the server against a closed contract
 * (media-manipulator-analytics internal/ingest/engagement.go); an off-contract event is
 * REJECTED, not repaired. So each helper returns either a valid value or a safe fallback
 * (`other`, `body`, nothing), never a raw string from the page.
 *
 * PRIVACY. Nothing here reads text content, `value`, `href` or any attribute other than
 * `data-section`, `data-track`, `data-track-*` and `role`. A label is a slug chosen in code
 * or a tag name; a position is a fraction of a box.
 */
import type { InteractionAction, ViewportBucket } from './events';

export const SECTION_ID_RE = /^[a-z0-9-]{1,48}$/;
export const LABEL_RE = /^[a-z0-9_.:-]{1,64}$/;
export const VALUE_RE = /^[a-z0-9_.:-]{1,32}$/;

export const MAX_SECTIONS = 40;
export const MAX_SECTION_MS = 3_600_000;
export const MAX_PAGE_HEIGHT_PX = 1_000_000;

/** Reading is quiet: a visitor counts as active for 30 s after their last input. */
export const ACTIVE_WINDOW_MS = 30_000;
/** A pointer that moved further than this between down and up was a drag, not a click. */
export const DRAG_PX = 8;
/** Rage: the third (or later) click within this window … */
export const RAGE_WINDOW_MS = 600;
/** … inside this radius of the current one. */
export const RAGE_RADIUS_PX = 24;
export const RAGE_CLICKS = 3;
/** Heatmap sampling inside the editors (Darkroom, Aperture, Motion); 1 elsewhere. */
export const EDITOR_SAMPLE_RATE = 0.25;

const ACTIONS: ReadonlySet<InteractionAction> = new Set([
  'click',
  'play',
  'pause',
  'toggle',
  'switch',
  'open',
  'close',
  'submit',
  'hover',
]);

export function viewportBucket(width: number): ViewportBucket {
  if (width < 640) return 'sm';
  if (width < 1024) return 'md';
  return 'lg';
}

/** `/embed/*` (the CreaTV iframe) and `/dr/*` (the partner portal) are never tracked. */
export function isUntrackedPath(pathname: string): boolean {
  return /^\/(embed|dr)(\/|$)/.test(pathname);
}

/** The chromeless editors, where every click is an editor click. */
export function isEditorPath(pathname: string): boolean {
  return /^\/(motion|photo)(\/|$)/.test(pathname);
}

/** A whole number of ms rounded to 100, inside the contract's range. */
export function roundMs(ms: number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.min(MAX_SECTION_MS, Math.round(ms / 100) * 100);
}

export function clamp01(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 0;
  if (v >= 1) return 1;
  return Math.round(v * 1000) / 1000;
}

/** The element's own valid section id, or null. */
export function sectionIdOf(el: Element): string | null {
  const id = el.getAttribute('data-section');
  return id && SECTION_ID_RE.test(id) ? id : null;
}

/** The nearest ancestor-or-self with a valid `data-section`, or null (= `body`). */
export function nearestSection(el: Element | null): Element | null {
  let node: Element | null = el;
  while (node) {
    if (sectionIdOf(node)) return node;
    node = node.parentElement;
  }
  return null;
}

/** Whether a click on `el` is an editor click (sampled at 25%). */
export function inEditor(el: Element | null, pathname: string): boolean {
  if (isEditorPath(pathname)) return true;
  return !!el?.closest('[data-section^="editor"]');
}

/** The nearest `[data-track]` with a valid name, or null. */
export function nearestTracked(el: Element | null): HTMLElement | null {
  let node = el?.closest<HTMLElement>('[data-track]') ?? null;
  while (node) {
    if (LABEL_RE.test(node.getAttribute('data-track') ?? '')) return node;
    node = node.parentElement?.closest<HTMLElement>('[data-track]') ?? null;
  }
  return null;
}

const INTERACTIVE = 'a,button,input,select,textarea,summary,label,[role],[contenteditable]';

/**
 * The stable label of a click: the nearest `data-track`, else `tag:role` of the nearest
 * interactive element (`button:tab`, `a`, `input`), else the target's own tag, else
 * `other`. NEVER text content, never a URL or query, never an input value.
 */
export function heatmapLabel(target: Element | null): string {
  if (!target) return 'other';
  const tracked = nearestTracked(target);
  if (tracked) return tracked.getAttribute('data-track') as string;
  const el = target.closest(INTERACTIVE) ?? target;
  const tag = el.tagName.toLowerCase();
  const role = (el.getAttribute('role') ?? '').trim().toLowerCase();
  const label = role ? `${tag}:${role}` : tag;
  if (LABEL_RE.test(label)) return label;
  return LABEL_RE.test(tag) ? tag : 'other';
}

/** `data-track-value`, when it is a valid closed-vocabulary value. */
export function trackValue(el: Element): string | undefined {
  const v = el.getAttribute('data-track-value');
  return v && VALUE_RE.test(v) ? v : undefined;
}

/** `data-track-action` for a click (default `click`). */
export function clickAction(el: Element): InteractionAction {
  const a = el.getAttribute('data-track-action') as InteractionAction | null;
  return a && ACTIONS.has(a) ? a : 'click';
}

/**
 * Whether a catalog product event already records `action` on this element
 * (`data-track-via="<event>"`): then `ui_interaction` stays silent for it, and the name
 * is still the heatmap label. For a media element `via` covers `play` only (its pause is
 * new information); for everything else it covers the click.
 */
export function coveredByProductEvent(el: Element, action: InteractionAction): boolean {
  if (!el.hasAttribute('data-track-via')) return false;
  const media = el.tagName === 'AUDIO' || el.tagName === 'VIDEO';
  return media ? action === 'play' : action !== 'toggle';
}

/** Rage clicks: three within 600 ms inside a 24 px radius. */
export class RageDetector {
  private recent: Array<{ t: number; x: number; y: number }> = [];

  /** Record a click; true when it is the third (or later) of a rage burst. */
  hit(t: number, x: number, y: number): boolean {
    this.recent = this.recent.filter((c) => t - c.t <= RAGE_WINDOW_MS);
    const near = this.recent.filter((c) => Math.hypot(c.x - x, c.y - y) <= RAGE_RADIUS_PX).length;
    this.recent.push({ t, x, y });
    if (this.recent.length > 16) this.recent.shift();
    return near + 1 >= RAGE_CLICKS;
  }

  reset(): void {
    this.recent = [];
  }
}
