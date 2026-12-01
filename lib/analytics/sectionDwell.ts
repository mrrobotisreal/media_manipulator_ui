/**
 * MM170: `section_dwell` — active, visible time per `[data-section]`.
 *
 * Part of the lazy engagement chunk (./fineEngagement.ts): never imported statically by
 * anything in a first load.
 *
 * THE RULE (design FINE_GRAINED_ANALYTICS.md §4, the same "active" rule as
 * EngagementTracker with a 30 s window, because reading is quiet). Each one-second tick
 * adds the elapsed time to every section that is
 *   - in a visible, focused tab,
 *   - ≥ 50% on screen, or filling ≥ 50% of the viewport (a section taller than two
 *     screens can never be half visible, but it is what the visitor is reading),
 *   - while the visitor's last input (pointer, key, wheel, touch, scroll) is ≤ 30 s old.
 * A section id counts once per tick even when two elements carry it.
 *
 * One IntersectionObserver keeps the set of sections that touch the viewport; only those
 * are measured on a tick. A MutationObserver (coalesced to one rescan per 500 ms) and an
 * explicit rescan on every route change pick up sections that mount later.
 */
import type { SectionDwellProps } from './events';
import {
  ACTIVE_WINDOW_MS,
  MAX_PAGE_HEIGHT_PX,
  MAX_SECTIONS,
  roundMs,
  sectionIdOf,
  viewportBucket,
} from './engagementRules';

/** Whether a section box (viewport coordinates) counts as read right now. */
export function countsAsVisible(top: number, bottom: number, viewportHeight: number): boolean {
  const height = bottom - top;
  if (!(height > 0) || !(viewportHeight > 0)) return false;
  const visible = Math.min(bottom, viewportHeight) - Math.max(top, 0);
  if (visible <= 0) return false;
  return visible >= 0.5 * height || visible >= 0.5 * viewportHeight;
}

/** The accounting, DOM-free: what the tracker adds up between two page leaves. */
export class DwellAccumulator {
  private ms = new Map<string, number>();
  private order: string[] = [];
  private deepestTop = -Infinity;
  private deepest: string | null = null;

  /**
   * One tick. `visible` are the sections that count as visible now, with their top in
   * document coordinates; `deltaMs` is the time since the previous tick; `active` is the
   * visible + focused + recent-input rule.
   */
  add(visible: ReadonlyArray<{ id: string; docTop: number }>, deltaMs: number, active: boolean): void {
    const seen = new Set<string>();
    for (const { id, docTop } of visible) {
      if (!this.order.includes(id)) this.order.push(id);
      if (docTop > this.deepestTop) {
        this.deepestTop = docTop;
        this.deepest = id;
      }
      if (!active || seen.has(id) || !(deltaMs > 0)) continue;
      seen.add(id);
      this.ms.set(id, (this.ms.get(id) ?? 0) + deltaMs);
    }
  }

  /**
   * The event props, or null when no section accumulated time (the catalog: skip it).
   * Over 40 sections, the 40 with the most time are kept.
   */
  snapshot(pageHeight: number, viewportWidth: number): SectionDwellProps | null {
    let entries = [...this.ms.entries()]
      .map(([id, ms]) => [id, roundMs(ms)] as const)
      .filter(([, ms]) => ms > 0);
    if (entries.length === 0 || !this.deepest) return null;
    if (entries.length > MAX_SECTIONS) {
      entries = [...entries].sort((a, b) => b[1] - a[1]).slice(0, MAX_SECTIONS);
    }
    const sections: Record<string, number> = {};
    for (const [id, ms] of entries) sections[id] = ms;
    return {
      sections,
      order: this.order.filter((id) => id in sections),
      deepest: this.deepest,
      page_height_px: Math.max(0, Math.min(MAX_PAGE_HEIGHT_PX, Math.round(pageHeight) || 0)),
      viewport_bucket: viewportBucket(viewportWidth),
    };
  }

  reset(): void {
    this.ms.clear();
    this.order = [];
    this.deepestTop = -Infinity;
    this.deepest = null;
  }
}

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;

export class SectionDwellTracker {
  private acc = new DwellAccumulator();
  private observed = new Set<Element>();
  private intersecting = new Set<Element>();
  private io: IntersectionObserver | null = null;
  private mo: MutationObserver | null = null;
  private rescanTimer: ReturnType<typeof setTimeout> | null = null;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private lastTick = 0;
  private lastInput = 0;
  private detach: Array<() => void> = [];

  constructor(private readonly now: () => number = () => Date.now()) {}

  start(): void {
    if (typeof window === 'undefined' || this.ticker) return;
    this.lastInput = this.now();
    this.lastTick = this.now();
    const mark = () => {
      this.lastInput = this.now();
    };
    for (const name of ACTIVITY_EVENTS) {
      window.addEventListener(name, mark, { passive: true, capture: true });
      this.detach.push(() => window.removeEventListener(name, mark, { capture: true }));
    }
    if (typeof IntersectionObserver === 'function') {
      this.io = new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (e.isIntersecting) this.intersecting.add(e.target);
          else this.intersecting.delete(e.target);
        }
      });
    }
    if (typeof MutationObserver === 'function' && document.body) {
      this.mo = new MutationObserver((records) => {
        if (this.rescanTimer || !records.some((r) => r.addedNodes.length > 0 || r.removedNodes.length > 0)) return;
        this.rescanTimer = setTimeout(() => {
          this.rescanTimer = null;
          this.rescan();
        }, 500);
      });
      this.mo.observe(document.body, { childList: true, subtree: true });
    }
    this.rescan();
    this.ticker = setInterval(() => this.tick(), 1000);
  }

  /** Observe every current `[data-section]`; forget the ones that left the DOM. */
  rescan(): void {
    if (typeof document === 'undefined') return;
    for (const el of [...this.observed]) {
      if (!el.isConnected) {
        this.io?.unobserve(el);
        this.observed.delete(el);
        this.intersecting.delete(el);
      }
    }
    document.querySelectorAll('[data-section]').forEach((el) => {
      if (this.observed.has(el) || !sectionIdOf(el)) return;
      this.observed.add(el);
      if (this.io) this.io.observe(el);
      else this.intersecting.add(el); // no IntersectionObserver: measure every section
    });
  }

  /** One accounting step. Public for tests. */
  tick(): void {
    const now = this.now();
    // Capped: a throttled timer (background tab, a long task) must not credit a gap.
    const delta = Math.min(now - this.lastTick, 2000);
    this.lastTick = now;
    if (document.visibilityState !== 'visible') return;
    const active = document.hasFocus() && now - this.lastInput <= ACTIVE_WINDOW_MS;
    const vh = window.innerHeight;
    const scrollY = window.scrollY;
    const visible: Array<{ id: string; docTop: number }> = [];
    for (const el of this.intersecting) {
      const id = sectionIdOf(el);
      if (!id || !el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (countsAsVisible(r.top, r.bottom, vh)) visible.push({ id, docTop: r.top + scrollY });
    }
    this.acc.add(visible, delta, active);
  }

  /** The props for the page being left (null = nothing to send), and a fresh start. */
  takeSnapshot(): SectionDwellProps | null {
    let height = 0;
    try {
      height = document.documentElement.scrollHeight;
    } catch {
      // teardown
    }
    const props = this.acc.snapshot(height, window.innerWidth);
    this.acc.reset();
    return props;
  }

  /** A new page: drop what the previous one accumulated and look for its sections. */
  newPage(): void {
    this.acc.reset();
    this.lastTick = this.now();
    this.lastInput = this.now();
    this.rescan();
  }

  stop(): void {
    if (this.ticker) clearInterval(this.ticker);
    if (this.rescanTimer) clearTimeout(this.rescanTimer);
    this.ticker = null;
    this.rescanTimer = null;
    this.io?.disconnect();
    this.mo?.disconnect();
    this.io = null;
    this.mo = null;
    this.observed.clear();
    this.intersecting.clear();
    this.detach.forEach((d) => d());
    this.detach = [];
  }
}
